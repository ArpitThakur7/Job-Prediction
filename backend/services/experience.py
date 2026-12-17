"""Years of work experience in a resume, counted from work-section dates only.

Age, date of birth, school and degree years never count. Shared by the resume
parser, the ATS (resume quality) scorer and the fit scorer.
"""
from __future__ import annotations

import re
from datetime import date
from decimal import ROUND_HALF_UP, Decimal

MAX_YEARS = 45.0

WORK_HEADINGS = {
    "experience", "work experience", "professional experience", "employment",
    "employment history", "internships", "internship", "work history",
    "relevant experience", "experience & internships", "experience and internships",
}
OTHER_HEADINGS = {
    "education", "academic", "academics", "qualifications", "educational qualifications",
    "academic qualifications", "academic background", "skills", "technical skills",
    "key skills", "projects", "academic projects", "personal projects", "certifications",
    "certificates", "achievements", "awards", "personal details", "personal information",
    "summary", "profile", "professional summary", "objective", "career objective",
    "hobbies", "interests", "languages", "references", "contact", "publications",
    "extracurricular activities", "extra-curricular activities", "volunteering",
    "volunteer experience", "courses", "coursework", "declaration",
}

_AGE_RE = re.compile(r"(?i)\b(?:age|aged|dob|d\.o\.b|date\s+of\s+birth|born)\b[^\n]*")
_YEARS_OLD_RE = re.compile(r"(?i)\b\d+\s*(?:years?|yrs?)\s*(?:old|of\s+age)\b")
_EXPLICIT_RES = [
    re.compile(r"(?i)\b(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\s+(?:of\s+)?(?:work\s+|professional\s+|relevant\s+|industry\s+|hands-on\s+)?experience\b"),
    re.compile(r"(?i)\bexperience\s*[:=\-]\s*(\d+(?:\.\d+)?)\s*\+?\s*(?:years?|yrs?)\b"),
]
_MONTHS = {m: i for i, m in enumerate(
    ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"], start=1)}
_MON = r"jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?"
_DATE = r"(?:(?P<{p}mon>" + _MON + r")\.?\s+(?P<{p}y1>\d{{4}})|(?P<{p}mm>\d{{1,2}})/(?P<{p}y2>\d{{4}})|(?P<{p}y3>\d{{4}}))"
_RANGE_RE = re.compile(
    r"(?i)\b" + _DATE.format(p="s") + r"\s*(?:-|–|—|to)\s*(?:(?P<present>present|current|now|till\s+date|to\s+date)|"
    + _DATE.format(p="e") + r")\b"
)


def _heading(line: str) -> str | None:
    """Normalised heading text if the line is a known section heading, else None."""
    h = re.sub(r"^[#*\s]+|[*:\s]+$", "", line).strip().lower()
    return h if h in WORK_HEADINGS or h in OTHER_HEADINGS else None


def _month_index(m: re.Match, p: str, is_end: bool) -> int | None:
    """Months since year 0 for one side of a range; None if not a plausible date."""
    year = m.group(f"{p}y1") or m.group(f"{p}y2") or m.group(f"{p}y3")
    if not year or not 1950 <= int(year) <= 2100:
        return None
    if m.group(f"{p}mon"):
        month = _MONTHS[m.group(f"{p}mon")[:3].lower()]
    elif m.group(f"{p}mm"):
        month = int(m.group(f"{p}mm"))
        if not 1 <= month <= 12:
            return None
    else:
        month = 12 if is_end else 1  # year only: start = January, end = December
    return int(year) * 12 + month - 1


def extract_experience_years(text: str, today: date | None = None) -> float:
    """Years of work experience: explicit statements win, else merged work-section date ranges."""
    if not text or not isinstance(text, str):
        return 0.0
    today = today or date.today()
    now = today.year * 12 + today.month - 1
    clean = _YEARS_OLD_RE.sub(" ", _AGE_RE.sub(" ", text))

    explicit = [float(v) for rx in _EXPLICIT_RES for v in rx.findall(clean) if 0 <= float(v) <= MAX_YEARS]
    if explicit:
        return round(max(explicit), 1)

    intervals = []
    in_work = False
    for line in clean.splitlines():
        heading = _heading(line)
        if heading is not None:
            in_work = heading in WORK_HEADINGS
            continue
        if not in_work:
            continue
        for m in _RANGE_RE.finditer(line):
            start = _month_index(m, "s", False)
            end = now if m.group("present") else _month_index(m, "e", True)
            if start is None or end is None:
                continue
            end = min(end, now)
            if end >= start:
                intervals.append((start, end))

    months = 0
    cur_s = cur_e = None
    for s, e in sorted(intervals):
        if cur_e is not None and s <= cur_e + 1:
            cur_e = max(cur_e, e)
            continue
        if cur_e is not None:
            months += cur_e - cur_s + 1
        cur_s, cur_e = s, e
    if cur_e is not None:
        months += cur_e - cur_s + 1

    years = (Decimal(months) / Decimal(12)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    return float(min(max(years, Decimal(0)), Decimal(MAX_YEARS)))
