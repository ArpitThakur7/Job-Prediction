from __future__ import annotations

import logging
import os
import sys
from typing import Any, Dict, List, Optional

# Ensure project root is in sys.path when running standalone
sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")))

from backend.database import get_database

logger = logging.getLogger("backend.matcher")

def _resume_text(resume_data: Dict[str, Any]) -> str:
    """Full resume text if stored, else a best-effort composition of its fields."""
    raw = resume_data.get("raw_text")
    if isinstance(raw, str) and raw.strip():
        return raw
    skills = resume_data.get("skills") or []
    if isinstance(skills, list):
        skills = ", ".join(str(s) for s in skills)
    parts = [resume_data.get("title"), resume_data.get("summary"), resume_data.get("education"), skills]
    return " ".join(str(p) for p in parts if p)


def _load_fletch_live_jobs() -> List[Dict[str, Any]]:
    """
    Load live scraped jobs strictly from Fletch pipeline files (pipeline.json & pipeline-india.json).
    Never loads offline training datasets or CSV files.
    """
    import json
    from backend.config import engine_data_dir
    all_jobs: List[Dict[str, Any]] = []
    seen_urls = set()

    for fname in ["pipeline.json", "pipeline-india.json"]:
        fpath = engine_data_dir() / fname
        if not fpath.exists():
            continue
        try:
            with open(fpath, encoding="utf-8") as f:
                data = json.load(f)
                for j in data.get("jobs", []):
                    url = str(j.get("url") or "")
                    if url and url in seen_urls:
                        continue
                    if url:
                        seen_urls.add(url)

                    title = str(j.get("title") or "Software Engineer")
                    desc = str(j.get("description") or "")
                    reasons = j.get("reasons") or []

                    # Extract technical skills from reasons or description
                    skills = [r.replace("+", "").replace("stack:", "").strip() for r in reasons if r.startswith("+") or r.startswith("stack:")]
                    if not skills and desc:
                        from backend.services.nlp_extractor import extract_skills_from_text
                        skills = extract_skills_from_text(desc)

                    from ml.feature_engineering import estimate_min_experience_from_title
                    min_exp = estimate_min_experience_from_title(title)

                    all_jobs.append({
                        "job_id": url or f"fletch_{len(all_jobs)}",
                        "title": title,
                        "company": str(j.get("company") or "Technology Enterprise"),
                        "location": str(j.get("location") or "Remote"),
                        "description": desc,
                        "required_skills": skills,
                        "min_experience": min_exp,
                        "experience_years": min_exp,
                        "salary_min": 85000 if min_exp >= 2.0 else 35000,
                        "salary_max": 165000 if min_exp >= 2.0 else 65000,
                        "category": "Engineering",
                        "url": url,
                        "source": str(j.get("source") or "Fletch Live Pipeline"),
                    })
        except Exception as e:
            logger.warning("Failed loading fletch pipeline %s: %s", fname, e)

    return all_jobs


def _load_fallback_jobs_from_csv() -> List[Dict[str, Any]]:
    """Legacy alias: redirected to live Fletch pipeline to avoid CSV pollution."""
    return _load_fletch_live_jobs()


def _load_fallback_resumes_from_csv() -> List[Dict[str, Any]]:
    import pandas as pd
    csv_path = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..", "data", "processed", "resumes_clean.csv"))
    if os.path.exists(csv_path):
        try:
            df = pd.read_csv(csv_path).head(20)
            resumes = []
            for _, row in df.iterrows():
                skills = [s.strip() for s in str(row.get("skills", "")).split(",") if s.strip()]
                resumes.append({
                    "resume_id": str(row.get("resume_id", "")),
                    "candidate_name": str(row.get("name", "Candidate")),
                    "email": str(row.get("email", "")),
                    "skills": skills,
                    "experience_years": float(row["experience_years"]) if not pd.isna(row.get("experience_years")) else 0.0,
                    "education": str(row.get("education", "Bachelors")),
                    "category": str(row.get("category", "General")),
                })
            return resumes
        except Exception as e:
            logger.warning("Failed to load fallback resumes CSV: %s", e)
    return []


def match_resume_to_jobs(resume_id: str, top_k: int = 10) -> List[Dict[str, Any]]:
    """
    Score every live Fletch job with the fit score. Single user: the master resume is
    used when it exists (same number as the jobs feed); otherwise the stored resume's text.
    """
    text = _master_resume()
    if text is None:
        doc = _find_resume_doc(resume_id)
        text = _resume_text(doc) if doc else ""
    if not text.strip():
        return []

    from backend.services.fit_scorer import load_location_prefs, score_fit
    prefs = load_location_prefs()
    scored_jobs = []
    for job in _load_fletch_live_jobs():
        # Same fields the engine sends to /match/score-jobs, so the feed and this page agree.
        fit = score_fit(text, {k: job.get(k) for k in ("title", "description", "company", "location")}, prefs)
        scored_jobs.append({
            "job_id": str(job.get("job_id") or ""),
            **_fit_row(fit),
            "title": job.get("title", ""),
            "company": job.get("company", ""),
            "location": job.get("location", ""),
            "required_skills": job.get("required_skills") or [],
            "url": job.get("url"),
        })
    scored_jobs.sort(key=lambda x: x["fit_score"], reverse=True)
    return scored_jobs[:top_k]


def _find_resume_doc(resume_id: str) -> Optional[Dict[str, Any]]:
    db = get_database()
    if db is not None:
        try:
            doc = db["resumes"].find_one({"resume_id": resume_id})
            if doc:
                return doc
        except Exception as e:
            logger.warning("MongoDB find_one failed for resume_id %s: %s", resume_id, e)
    return next((r for r in _load_fallback_resumes_from_csv() if r.get("resume_id") == resume_id), None)


def _fit_row(fit: Dict[str, Any]) -> Dict[str, Any]:
    """Fit-score fields for a match row; match_score/raw_score kept for older readers."""
    return {
        "fit_score": fit["score"],
        "band": fit["band"],
        "verdict": fit["band"],
        "parts": fit["parts"],
        "matched_skills": fit["matched_skills"],
        "missing_skills": fit["missing_skills"],
        "match_score": f"{fit['score']}%",
        "raw_score": fit["score"] / 100,
        "engine": "fit",
    }


def match_job_to_resumes(job_id: str, top_k: int = 10) -> List[Dict[str, Any]]:
    """
    Given a job ID, score all candidate resumes with the fit score
    (Recruiter Candidate Sourcing view).
    """
    db = get_database()
    job_doc = None

    if db is not None:
        try:
            job_doc = db["jobs"].find_one({"job_id": job_id})
        except Exception as e:
            logger.warning("MongoDB find_one failed for job_id %s: %s", job_id, e)

    if not job_doc:
        csv_jobs = _load_fallback_jobs_from_csv()
        for j in csv_jobs:
            if j.get("job_id") == job_id:
                job_doc = j
                break

    if not job_doc:
        job_doc = {"job_id": job_id, "title": "Software Engineer", "required_skills": []}

    full_res_map: Dict[str, Dict[str, Any]] = {}
    db_resumes = []
    if db is not None:
        try:
            db_resumes = list(db["resumes"].find().limit(top_k * 2))
        except Exception:
            db_resumes = []
    if not db_resumes:
        db_resumes = _load_fallback_resumes_from_csv()
    for r in db_resumes:
        rid = str(r.get("resume_id") or r.get("_id") or "")
        if rid and rid not in full_res_map:
            full_res_map[rid] = r

    from backend.services.fit_scorer import load_location_prefs, score_fit
    prefs = load_location_prefs()
    scored_candidates = []
    for rid, rdoc in full_res_map.items():
        fit = score_fit(_resume_text(rdoc), job_doc, prefs)
        scored_candidates.append({
            "candidate_id": rid,
            "resume_id": rid,
            "candidate_name": rdoc.get("candidate_name") or rdoc.get("name") or "Candidate",
            "email": rdoc.get("email") or "",
            **_fit_row(fit),
            "skills": rdoc.get("skills") or [],
            "experience_years": rdoc.get("experience_years", 0),
            "education": rdoc.get("education", ""),
            "category": rdoc.get("category", "General"),
        })

    scored_candidates.sort(key=lambda x: x["fit_score"], reverse=True)
    return scored_candidates[:top_k]


# ---------------------------------------------------------------------------
# Live scoring for the Fletch feed: one posting vs the user's master resume
# ---------------------------------------------------------------------------

def _master_resume() -> Optional[str]:
    """Text of engine/data/resume/resume.md (the file tailoring uses), or None.

    Read without newline translation so resume_hash matches the engine's hash of the same file.
    """
    from backend.config import master_resume_path
    path = master_resume_path()
    return path.read_bytes().decode("utf-8") if path.exists() else None


class ResumeMissing(Exception):
    """No master resume uploaded yet."""


def score_jobs_for_master_resume(jobs: List[Dict[str, Any]]) -> tuple:
    """(resume_hash, [score_fit result per job, in order]) against the master resume."""
    from backend.services.fit_scorer import load_location_prefs, resume_hash, score_fit
    text = _master_resume()
    if text is None:
        raise ResumeMissing()
    prefs = load_location_prefs()
    return resume_hash(text), [score_fit(text, job, prefs) for job in jobs]


def score_job_for_master_resume(job: Dict[str, Any]) -> Dict[str, Any]:
    """score_fit of one posting against the master resume, plus the resume_hash it used."""
    h, (fit,) = score_jobs_for_master_resume([job])
    return {**fit, "resume_hash": h}
