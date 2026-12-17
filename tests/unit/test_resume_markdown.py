from fastapi.testclient import TestClient

import backend.routes.resume as resume_routes
from backend.main import create_app
from backend.routes.auth import get_optional_user
from backend.services.resume_markdown import structured_to_markdown
from backend.services.structured_extractor import (
    ContactInfo,
    EducationEntry,
    ExperienceEntry,
    SkillsCategorized,
    StructuredResumeSchema,
)

FIXTURE = StructuredResumeSchema(
    contact=ContactInfo(name="Priya Sharma", email="priya@example.com", phone="+91 90000 00000", location="Pune"),
    summary="Data analyst who builds dashboards.",
    skills=SkillsCategorized(technical=["SQL", "Python"], tools=["Power BI"]),
    experience=[
        ExperienceEntry(title="Data Analyst", company="Acme", start_date="Jan 2022", end_date="Present", bullets=["Built SQL reporting"]),
        ExperienceEntry(title="Data Intern", company="Beta", start_date="Jun 2021", end_date="Dec 2021"),
    ],
    education=[EducationEntry(degree="B.Tech CSE", institution="JUIT", graduation_date="2021")],
)


def test_markdown_sections_in_order_and_complete():
    md = structured_to_markdown(FIXTURE)
    lines = md.splitlines()
    assert lines[0] == "# Priya Sharma"
    assert "priya@example.com" in lines[1] and "Pune" in lines[1]
    headings = [l for l in lines if l.startswith("## ")]
    assert headings == ["## Summary", "## Experience", "## Education", "## Skills"]  # empty Projects/Certifications omitted
    for e in FIXTURE.experience:
        assert e.title in md and e.start_date in md and e.end_date in md
    assert "Power BI" in md and "B.Tech CSE" in md


def test_markdown_experience_is_read_back_as_work_years():
    from datetime import date
    from backend.services.experience import extract_experience_years

    # Jun 2021..Dec 2021 (7) + Jan 2022..Dec 2026 (60) = 67 months
    assert extract_experience_years(structured_to_markdown(FIXTURE), today=date(2026, 12, 17)) == 5.6


class _FakeResumes:
    def __init__(self, doc):
        self.doc = doc

    def find_one(self, query):
        return self.doc if self.doc and self.doc["resume_id"] == query.get("resume_id") else None


def _client(monkeypatch, doc, user):
    monkeypatch.setattr(resume_routes, "get_collection", lambda name: _FakeResumes(doc))
    app = create_app()
    app.dependency_overrides[get_optional_user] = lambda: user
    return TestClient(app)


def test_markdown_route_owner_gets_markdown(monkeypatch):
    doc = {"resume_id": "r1", "user_id": "u1", "structured": FIXTURE.model_dump()}
    r = _client(monkeypatch, doc, {"id": "u1"}).get("/api/resume/r1/markdown")
    assert r.status_code == 200
    assert r.json()["markdown"].startswith("# Priya Sharma")


def test_markdown_route_guest_resume_forbidden(monkeypatch):
    doc = {"resume_id": "r1", "user_id": "guest", "structured": FIXTURE.model_dump()}
    assert _client(monkeypatch, doc, {"id": "u1"}).get("/api/resume/r1/markdown").status_code == 403


def test_markdown_route_other_user_forbidden_and_anonymous_401(monkeypatch):
    doc = {"resume_id": "r1", "user_id": "u2", "structured": FIXTURE.model_dump()}
    assert _client(monkeypatch, doc, {"id": "u1"}).get("/api/resume/r1/markdown").status_code == 403
    assert _client(monkeypatch, doc, None).get("/api/resume/r1/markdown").status_code == 401
