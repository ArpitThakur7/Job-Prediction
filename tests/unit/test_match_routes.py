import pytest
from fastapi.testclient import TestClient

import ml.semantic
from backend.main import create_app

RESUME = "# Priya\n## Experience\nData Analyst, Acme, Jan 2022 - Present\n## Skills\nSQL, Python, Power BI\n"
JOB = {"title": "Data Analyst", "description": "SQL and Python required", "company": "Z", "location": "Remote"}


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("ENGINE_DIR", str(tmp_path))
    monkeypatch.setattr(ml.semantic, "minilm_similarity", lambda a, b: 0.5)
    (tmp_path / "data" / "resume").mkdir(parents=True)
    return TestClient(create_app())


def _write_resume(tmp_path):
    (tmp_path / "data" / "resume" / "resume.md").write_text(RESUME, encoding="utf-8")


def test_score_job_returns_fit_score(client, tmp_path):
    _write_resume(tmp_path)
    r = client.post("/match/score-job", json=JOB)
    assert r.status_code == 200
    data = r.json()["data"]
    assert isinstance(data["score"], int) and len(data["resume_hash"]) == 16
    assert set(data["parts"]) == {"skills", "experience", "role", "meaning", "location", "education"}


def test_score_jobs_batch_in_order(client, tmp_path):
    _write_resume(tmp_path)
    jobs = [{**JOB, "url": "u1"}, {"title": "Shift Manager", "description": "cashier", "url": "u2"}]
    r = client.post("/match/score-jobs", json={"jobs": jobs})
    assert r.status_code == 200
    body = r.json()
    assert [d["url"] for d in body["data"]] == ["u1", "u2"]
    assert len(body["resume_hash"]) == 16 and body["data"][0]["score"] > body["data"][1]["score"]


def test_no_resume_409(client):
    for path, payload in (("/match/score-job", JOB), ("/match/score-jobs", {"jobs": [{**JOB, "url": "u"}]})):
        r = client.post(path, json=payload)
        assert r.status_code == 409
        assert r.json()["detail"]["code"] == "RESUME_MISSING"


def test_batch_limit_422(client, tmp_path):
    _write_resume(tmp_path)
    r = client.post("/match/score-jobs", json={"jobs": [{**JOB, "url": f"u{i}"} for i in range(501)]})
    assert r.status_code == 422


def test_resume_to_jobs_uses_fit_score(client, tmp_path):
    _write_resume(tmp_path)
    (tmp_path / "data" / "pipeline.json").write_text('{"jobs":[{"url":"u1","title":"Data Analyst","description":"SQL, Python"}]}', encoding="utf-8")
    r = client.post("/match/resume-to-jobs", json={"resume_id": "anything", "top_k": 5})
    assert r.status_code == 200
    m = r.json()["data"]["matches"][0]
    assert isinstance(m["fit_score"], int) and "skills" in m["parts"]
    assert m["raw_score"] == m["fit_score"] / 100
