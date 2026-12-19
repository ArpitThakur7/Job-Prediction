"""
Persistent resume storage - Fletch
Stores structured resumes in MongoDB and keeps version history per user.
"""

from __future__ import annotations

import json
import logging
import uuid
from datetime import datetime
from typing import Any, Dict, List

from backend.database import get_collection
from backend.services.ats_scorer import ATSScoreResult
from backend.services.structured_extractor import StructuredResumeSchema

logger = logging.getLogger("backend.services.resume_storage")


def store_resume_document(
    user_id: str,
    raw_text: str,
    content_hash: str,
    structured: StructuredResumeSchema,
    ats_score: ATSScoreResult,
    filename: str = "resume.pdf",
) -> Dict[str, Any]:
    """
    Store structured resume + ATS score in MongoDB with version history.
    """
    resumes_col = get_collection("resumes")
    now = datetime.utcnow()

    # 1. Check for duplicate content hash for caching / re-upload detection
    existing_by_hash = resumes_col.find_one({"user_id": user_id, "content_hash": content_hash})
    if existing_by_hash:
        logger.info("Found exact duplicate content hash (%s) for user %s. Returning cached resume document.", content_hash, user_id)
        existing_by_hash["is_cached"] = True
        return existing_by_hash

    # 2. Version history tracking
    user_resumes = list(resumes_col.find({"user_id": user_id}).sort("version", -1).limit(1))
    next_version = 1
    parent_id = None
    if user_resumes:
        next_version = user_resumes[0].get("version", 1) + 1
        parent_id = user_resumes[0].get("resume_id")

    resume_id = str(uuid.uuid4())

    # 3. Prepare MongoDB Document
    doc: Dict[str, Any] = {
        "resume_id": resume_id,
        "user_id": user_id or "anonymous",
        "version": next_version,
        "parent_resume_id": parent_id,
        "filename": filename,
        "content_hash": content_hash,
        "raw_text": raw_text,
        "structured": structured.dict(),
        "ats_score": ats_score.dict(),
        "created_at": now,
        "is_cached": False,
    }

    resumes_col.insert_one(doc)

    return doc


def get_resume_history_by_user(user_id: str) -> List[Dict[str, Any]]:
    """Retrieve version history of resumes for a given user sorted by version."""
    resumes_col = get_collection("resumes")
    docs = list(resumes_col.find({"user_id": user_id}).sort("version", -1).limit(50))
    history = []
    for d in docs:
        ats = d.get("ats_score") or {}
        history.append({
            "resume_id": d.get("resume_id"),
            "version": d.get("version", 1),
            "filename": d.get("filename", "resume.pdf"),
            "overall_score": ats.get("overall_score", 0),
            "created_at": d.get("created_at"),
            "breakdown": ats.get("breakdown", {}),
        })
    return history
