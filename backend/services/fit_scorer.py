"""Explainable 0-100 fit score of the master resume against one job.

Parts (max points): skills 40, experience 20, role 15, meaning 15, location 5,
education 5. If MiniLM is unavailable the meaning part is skipped and the total
is rescaled from 85 to 100. Zero matched skills and zero role relevance caps
the score at 15 (out-of-domain gate).
"""
from __future__ import annotations

import hashlib
import re
from functools import lru_cache
from typing import Any, Dict, List, Optional

import yaml

import ml.semantic as semantic
from backend.config import engine_profile_path
from backend.services.experience import extract_experience_years
from ml.feature_engineering import EDUCATION_SCORE, estimate_min_experience_from_title, extract_education
from ml.skills import canonicalize_skill, extract_skills
from ml.text_utils import strip_html

MAX = {"skills": 40, "experience": 20, "role": 15, "meaning": 15, "location": 5, "education": 5}
GATE_CAP = 15

_NICE_RE = re.compile(
    r"(?im)\b(?:nice[- ]to[- ]have|preferred|bonus|good[- ]to[- ]have|plus)\b(?:\s+\w+)?\s*:"
    r"|^[\s#*\-]*(?:nice[- ]to[- ]have|preferred|bonus|good[- ]to[- ]have|plus)\b[^\n]{0,40}$"
)
_REQ_YEARS_RE = re.compile(r"(?i)\b(\d{1,2}(?:\.\d)?)\s*\+?\s*(?:(?:-|–|to)\s*\d{1,2}\s*)?(?:years?|yrs?)\b")
_SENIOR_RE = re.compile(r"(?i)\b(?:senior|lead|principal|staff|architect|head|director|manager)\b")
_TITLE_STOP = {
    "senior", "sr", "junior", "jr", "lead", "principal", "staff", "i", "ii", "iii", "iv", "the", "and",
    "of", "for", "to", "in", "at", "a", "an", "with", "remote", "hybrid", "onsite", "intern", "internship",
    "trainee", "associate", "fresher", "entry", "level", "full", "time", "part", "contract", "new", "grad",
}


def band_for(score: int) -> str:
    if score >= 75:
        return "strong"
    if score >= 60:
        return "good"
    if score >= 50:
        return "fair"
    return "below"


def resume_hash(text: str) -> str:
    return hashlib.sha256(text.encode("utf-8")).hexdigest()[:16]


def load_location_prefs() -> List[str]:
    """`location.allow` from the engine's profile.yaml, lower-cased; missing file -> []."""
    path = engine_profile_path()
    if not path.exists():
        return []
    data = yaml.safe_load(path.read_text(encoding="utf-8")) or {}
    allow = ((data.get("location") or {}).get("allow")) or []
    return [str(a).strip().lower() for a in allow if str(a).strip()]


def _skill_map(names) -> Dict[str, str]:
    """lower-case canonical name -> display name."""
    out: Dict[str, str] = {}
    for n in names or []:
        c = canonicalize_skill(n)
        if c:
            out.setdefault(c.lower(), c)
    return out


@lru_cache(maxsize=16)
def _resume_facts(resume_text: str):
    """Parsed once per resume text: (skills, years, education score, lower-cased text)."""
    return (
        _skill_map(extract_skills(resume_text)),
        extract_experience_years(resume_text),
        EDUCATION_SCORE.get(extract_education(resume_text), 0),
        resume_text.lower(),
    )


def _required_years(title: str, description: str) -> float:
    # shortcut: values over 15 are ignored ("25 years of history"); upgrade to sentence context if it misfires
    found = [float(v) for v in _REQ_YEARS_RE.findall(description) if float(v) <= 15]
    return max(found) if found else float(estimate_min_experience_from_title(title))


def score_fit(resume_text: str, job: Dict[str, Any], location_prefs: Optional[List[str]] = None) -> Dict[str, Any]:
    r_skills, r_years, r_edu, r_low = _resume_facts(resume_text or "")
    title = str(job.get("title") or "")
    desc = strip_html(job.get("description") or "")
    prefs = load_location_prefs() if location_prefs is None else [p.lower() for p in location_prefs]
    pts: Dict[str, float] = {}

    # skills: must-have weight 2, nice-to-have (after a "nice to have" heading) weight 1
    nice_at = _NICE_RE.search(desc)
    must_text, nice_text = (desc[:nice_at.start()], desc[nice_at.start():]) if nice_at else (desc, "")
    must = {**_skill_map(job.get("required_skills")), **_skill_map(extract_skills(must_text))}
    nice = {k: v for k, v in _skill_map(extract_skills(nice_text)).items() if k not in must}
    weights = {**{k: 1 for k in nice}, **{k: 2 for k in must}}
    display = {**nice, **must}
    matched = [k for k in weights if k in r_skills]
    if weights:
        pts["skills"] = MAX["skills"] * sum(weights[k] for k in matched) / sum(weights.values())
    else:
        pts["skills"] = MAX["skills"] / 2
    missing = sorted((k for k in weights if k not in r_skills), key=lambda k: -weights[k])

    # experience: 4+ years short scores 0
    required = _required_years(title, desc)
    gap = required - r_years
    pts["experience"] = MAX["experience"] if gap <= 0 else MAX["experience"] * max(0.0, 1 - gap / 4)

    # role: share of meaningful title words present in the resume
    words = [w for w in re.findall(r"[a-z][a-z+#.]*", title.lower()) if w not in _TITLE_STOP and len(w) > 1]
    if words:
        pts["role"] = MAX["role"] * sum(1 for w in words if re.search(rf"\b{re.escape(w)}\b", r_low)) / len(words)
    else:
        pts["role"] = MAX["role"] / 2
    if r_years < 1.5 and _SENIOR_RE.search(title):
        pts["role"] = min(pts["role"], 4)

    # meaning: MiniLM similarity of the whole texts
    sim = semantic.minilm_similarity(resume_text, f"{title}\n{desc}")
    skipped = sim is None
    pts["meaning"] = 0.0 if skipped else MAX["meaning"] * min(max((sim - 0.2) / 0.5, 0.0), 1.0)

    # location
    loc = str(job.get("location") or "").lower()
    if "remote" in loc or (loc and any(p in loc for p in prefs)):
        pts["location"] = MAX["location"]
    elif not prefs or not loc:
        pts["location"] = MAX["location"] / 2
    else:
        pts["location"] = 0.0

    # education
    needed = EDUCATION_SCORE.get(extract_education(desc), 0)
    if needed == 0 or r_edu >= needed:
        pts["education"] = MAX["education"]
    elif r_edu == needed - 1:
        pts["education"] = MAX["education"] / 2
    else:
        pts["education"] = 0.0

    total = sum(pts.values())
    if skipped:
        total = total * 100 / (100 - MAX["meaning"])
    score = int(round(min(max(total, 0), 100)))
    if not matched and pts["role"] == 0:
        score = min(score, GATE_CAP)

    return {
        "score": score,
        "band": band_for(score),
        "parts": {k: {"points": round(pts[k], 1), "max": MAX[k]} for k in MAX},
        "matched_skills": [display[k] for k in matched],
        "missing_skills": [display[k] for k in missing],
        "resume_years": r_years,
        "required_years": required,
        "meaning_skipped": skipped,
    }
