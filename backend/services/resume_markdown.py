"""Parsed resume -> Markdown master resume (engine/data/resume/resume.md).

Section headings match the experience reader's work headings, so the years
counted from the Markdown equal the years in the parsed resume.
"""
from __future__ import annotations

from typing import List

from backend.services.structured_extractor import StructuredResumeSchema


def _join(parts, sep: str) -> str:
    return sep.join(p.strip() for p in parts if p and p.strip())


def structured_to_markdown(structured: StructuredResumeSchema) -> str:
    c = structured.contact
    lines: List[str] = [f"# {c.name.strip() or 'Your Name'}"]
    contact = _join([c.email, c.phone, c.location, c.linkedin], " | ")
    if contact:
        lines.append(contact)

    def section(title: str, body: List[str]) -> None:
        if body:
            lines.extend(["", f"## {title}", *body])

    section("Summary", [structured.summary.strip()] if structured.summary.strip() else [])

    exp: List[str] = []
    for e in structured.experience:
        exp.append(f"### {_join([e.title, e.company], ', ') or 'Role'}")
        meta = _join([_join([e.start_date, e.end_date], " - "), e.location], " | ")
        if meta:
            exp.append(meta)
        exp.extend(f"- {b.strip()}" for b in e.bullets if b.strip())
    section("Experience", exp)

    # The parsed schema has no projects list yet, so this section is omitted until it does.
    section("Projects", [])
    section("Education", [f"- {_join([e.degree, e.institution, e.graduation_date, f'GPA {e.gpa}' if e.gpa else ''], ', ')}"
                          for e in structured.education if _join([e.degree, e.institution], "")])
    s = structured.skills
    section("Skills", [f"- {label}: {', '.join(items)}" for label, items in
                       (("Technical", s.technical), ("Tools", s.tools), ("Soft", s.soft)) if items])
    section("Certifications", [f"- {x.strip()}" for x in structured.certifications if x.strip()])
    return "\n".join(lines) + "\n"
