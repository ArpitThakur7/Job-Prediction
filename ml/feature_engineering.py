"""Rule-based helpers the fit score uses: education level and expected years from a job title."""

from __future__ import annotations

from typing import Dict


EDUCATION_MAP: Dict[str, str] = {
    "phd": "PhD", "doctorate": "PhD",
    "master": "Masters", "mba": "Masters", "m.tech": "Masters",
    "m.s.": "Masters", "msc": "Masters",
    "bachelor": "Bachelors", "b.tech": "Bachelors", "b.s.": "Bachelors",
    "b.e.": "Bachelors", "bsc": "Bachelors", "b.com": "Bachelors",
    "associate": "Associate", "diploma": "Associate",
    "high school": "High School", "secondary": "High School",
}

EDUCATION_SCORE: Dict[str, int] = {
    "PhD": 5, "Masters": 4, "Bachelors": 3,
    "Associate": 2, "High School": 1, "Not Specified": 0,
}


def extract_education(text: str) -> str:
    """Highest-priority education level keyword found in text (EDUCATION_MAP order)."""
    if not isinstance(text, str):
        return "Not Specified"
    text_lower = text.lower()
    for keyword, level in EDUCATION_MAP.items():
        if keyword in text_lower:
            return level
    return "Not Specified"


def estimate_min_experience_from_title(title: str) -> float:
    """Seniority heuristic used for live (Fletch) jobs that state no years explicitly."""
    t = str(title or "").lower()
    if "intern" in t or "trainee" in t:
        return 0.0
    if "junior" in t or "entry" in t or "associate" in t:
        return 1.0
    if "lead" in t or "principal" in t or "director" in t:
        return 7.0
    if "senior" in t or "sr." in t or "architect" in t:
        return 5.0
    return 2.0
