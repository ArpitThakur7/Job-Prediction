from __future__ import annotations

import logging
from typing import Any, Dict, List
from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel, Field

from backend.services.matcher import (
    ResumeMissing,
    match_job_to_resumes,
    match_resume_to_jobs,
    score_job_for_master_resume,
    score_jobs_for_master_resume,
)

logger = logging.getLogger("backend.routes.match")

router = APIRouter()


class ResumeMatchRequest(BaseModel):
    resume_id: str
    top_k: int = 10


@router.post("/match/resume-to-jobs", response_model=Dict[str, Any])
async def post_match_resume_to_jobs(payload: ResumeMatchRequest) -> Dict[str, Any]:
    """
    POST /match/resume-to-jobs  — JSON body alias for resume-to-job matching.
    Accepts: {resume_id: str, top_k: int}
    """
    try:
        if not payload.resume_id:
            raise HTTPException(status_code=400, detail="resume_id is required")

        matches = match_resume_to_jobs(
            resume_id=payload.resume_id,
            top_k=payload.top_k,
        )

        # Stream match event to Apache Kafka
        if matches:
            try:
                from backend.services.kafka_producer import publish_match_event
                top_m = matches[0]
                publish_match_event(
                    candidate_id=payload.resume_id,
                    job_id=top_m.get("job_id", ""),
                    score=top_m.get("raw_score", 0.0),
                    metadata={"title": top_m.get("title", ""), "engine": "fit"},
                )
            except Exception as k_err:
                logger.debug("Kafka match event publish skipped: %s", k_err)

        return {
            "success": True,
            "data": {
                "resume_id": payload.resume_id,
                "matches": matches,
                "total_matches": len(matches),
            },
            "message": f"Successfully retrieved top {len(matches)} job matches",
        }
    except Exception as exc:
        logger.exception("post_match_resume_to_jobs failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to calculate job matches") from exc


class ScoreJobRequest(BaseModel):
    title: str
    description: str = ""
    company: str = ""
    location: str = ""
    required_skills: List[str] = []


def _resume_missing() -> HTTPException:
    return HTTPException(status_code=409, detail={"code": "RESUME_MISSING", "message": "Upload your resume first"})


@router.post("/match/score-job", response_model=Dict[str, Any])
async def post_score_job(payload: ScoreJobRequest) -> Dict[str, Any]:
    """
    POST /match/score-job — fit score of one posting against the master resume
    (engine/data/resume/resume.md).
    """
    if len(payload.description) > 100_000:
        raise HTTPException(status_code=413, detail="description too long")
    try:
        result = score_job_for_master_resume(payload.model_dump())
    except ResumeMissing:
        raise _resume_missing() from None
    except Exception as exc:
        logger.exception("post_score_job failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to score job") from exc
    return {"success": True, "data": result}


class ScoreJobsItem(ScoreJobRequest):
    url: str
    description: str = Field("", max_length=100_000)


class ScoreJobsRequest(BaseModel):
    jobs: List[ScoreJobsItem] = Field(..., max_length=500)


@router.post("/match/score-jobs", response_model=Dict[str, Any])
def post_score_jobs(payload: ScoreJobsRequest) -> Dict[str, Any]:
    """POST /match/score-jobs — batch fit scores (max 500), results in request order.

    Plain def: FastAPI runs it in a worker thread, so CPU-bound scoring never blocks /health.
    """
    try:
        h, fits = score_jobs_for_master_resume([j.model_dump() for j in payload.jobs])
    except ResumeMissing:
        raise _resume_missing() from None
    except Exception as exc:
        logger.exception("post_score_jobs failed: %s", exc)
        raise HTTPException(status_code=500, detail="Failed to score jobs") from exc
    return {"success": True, "resume_hash": h, "data": [{"url": j.url, **f} for j, f in zip(payload.jobs, fits)]}


@router.get("/match/resume/{resume_id}", response_model=Dict[str, Any])
@router.get("/api/match/resume/{resume_id}", response_model=Dict[str, Any])
async def get_jobs_for_resume(
    resume_id: str,
    top_k: int = Query(10, ge=1, le=50),
) -> Dict[str, Any]:
    """
    Match candidate resume against jobs database.
    GET /api/match/resume/:id
    """
    try:
        if not resume_id:
            raise HTTPException(status_code=400, detail="resume_id is required")

        matches = match_resume_to_jobs(resume_id=resume_id, top_k=top_k)
        return {
            "success": True,
            "data": {
                "resume_id": resume_id,
                "matches": matches,
                "total_matches": len(matches),
            },
            "message": f"Successfully retrieved top {len(matches)} job matches for resume {resume_id}",
        }
    except Exception as exc:
        logger.exception("match_resume failed for id %s: %s", resume_id, exc)
        raise HTTPException(status_code=500, detail="Failed to calculate job matches") from exc


@router.get("/match/job/{job_id}", response_model=Dict[str, Any])
async def get_resumes_for_job(
    job_id: str,
    top_k: int = Query(10, ge=1, le=50),
) -> Dict[str, Any]:
    """
    Match job posting against candidate resumes database (Candidate Sourcing view).
    GET /api/match/job/:id
    """
    try:
        if not job_id:
            raise HTTPException(status_code=400, detail="job_id is required")

        matches = match_job_to_resumes(job_id=job_id, top_k=top_k)
        return {
            "success": True,
            "data": {
                "job_id": job_id,
                "candidates": matches,
                "total_candidates": len(matches),
            },
            "message": f"Successfully retrieved top {len(matches)} candidate matches for job {job_id}",
        }
    except Exception as exc:
        logger.exception("match_job failed for id %s: %s", job_id, exc)
        raise HTTPException(status_code=500, detail="Failed to calculate candidate matches") from exc

