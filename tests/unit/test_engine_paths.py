import json

import pytest


@pytest.fixture
def engine_dir(tmp_path, monkeypatch):
    (tmp_path / "data" / "resume").mkdir(parents=True)
    (tmp_path / "data" / "pipeline.json").write_text(
        json.dumps({"jobs": [{"url": "u1", "title": "Data Analyst", "company": "Z"}]}), encoding="utf-8"
    )
    (tmp_path / "data" / "resume" / "resume.md").write_text("# Rahul\n## Skills\nSQL, Python\n", encoding="utf-8")
    monkeypatch.setenv("ENGINE_DIR", str(tmp_path))
    return tmp_path


def test_paths_follow_engine_dir(engine_dir):
    from backend.config import engine_data_dir, engine_profile_path, master_resume_path

    assert engine_data_dir() == engine_dir / "data"
    assert master_resume_path() == engine_dir / "data" / "resume" / "resume.md"
    assert engine_profile_path() == engine_dir / "config" / "profile.yaml"


def test_matcher_reads_engine_data(engine_dir):
    from backend.services.matcher import _load_fletch_live_jobs, _master_resume

    jobs = _load_fletch_live_jobs()
    assert [j["job_id"] for j in jobs] == ["u1"]
    assert _master_resume() is not None
