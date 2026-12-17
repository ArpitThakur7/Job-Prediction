import pytest

import ml.semantic
from backend.services.fit_scorer import band_for, load_location_prefs, resume_hash, score_fit

RESUME_DA = """# Priya Sharma
Data Analyst
## Summary
Data analyst who builds dashboards in Power BI and Tableau and writes SQL and Python.
## Experience
Data Analyst, Acme Analytics, Jan 2022 - Present
- Built Power BI dashboards, SQL reporting, Python automation and Excel models
## Education
B.Tech Computer Science 2017 - 2021
## Skills
SQL, Python, Power BI, Excel, Tableau, Statistics
"""
JOB_DA = {
    "title": "Data Analyst",
    "description": "Requirements: 2+ years of experience. SQL, Python, Power BI, Excel. Bachelor's degree.\n"
                   "Nice to have: Tableau, Airflow",
    "company": "Z",
    "location": "Bengaluru, India",
}
RESUME_FRESHER = "# Rahul\nAge: 22\n## Education\nB.Tech CSE 2019 - 2023\n## Skills\nPython, SQL\n## Projects\nData pipeline in Python"
RES_SQL_PY = "# A\n## Skills\nSQL, Python"
RES_TABLEAU = "# B\n## Skills\nTableau"
JOB_REQ_NICE = {"title": "Analyst", "description": "Requirements: SQL, Python. Nice to have: Tableau"}


@pytest.fixture(autouse=True)
def fixed_similarity(monkeypatch):
    monkeypatch.setattr(ml.semantic, "minilm_similarity", lambda a, b: 0.6)


def test_parts_and_weights_sum_to_100():
    r = score_fit(RESUME_DA, JOB_DA, ["india", "remote"])
    assert {k: v["max"] for k, v in r["parts"].items()} == {"skills": 40, "experience": 20, "role": 15, "meaning": 15, "location": 5, "education": 5}
    assert 0 <= r["score"] <= 100 and r["band"] == band_for(r["score"])
    assert r["score"] >= 75 and r["meaning_skipped"] is False
    assert "Airflow" in r["missing_skills"] and "SQL" in r["matched_skills"]
    assert r["required_years"] == 2.0 and r["resume_years"] > 4


def test_must_have_skills_weigh_double():
    # JD: "Requirements: SQL, Python. Nice to have: Tableau". Resume has SQL+Python only vs Tableau only.
    assert score_fit(RES_SQL_PY, JOB_REQ_NICE)["parts"]["skills"]["points"] > score_fit(RES_TABLEAU, JOB_REQ_NICE)["parts"]["skills"]["points"]


def test_out_of_domain_capped():
    assert score_fit(RESUME_DA, {"title": "Shift Manager", "description": "Run the store, cashier duties"})["score"] <= 15


def test_fresher_vs_senior_role_penalised():
    r = score_fit(RESUME_FRESHER, {"title": "Senior Data Engineer", "description": "6+ years"})
    assert r["parts"]["experience"]["points"] <= 4
    assert r["parts"]["role"]["points"] <= 4


def test_meaning_skipped_rescales(monkeypatch):  # minilm returns None
    monkeypatch.setattr(ml.semantic, "minilm_similarity", lambda a, b: None)
    r = score_fit(RESUME_DA, JOB_DA)
    assert r["meaning_skipped"] is True and r["parts"]["meaning"]["points"] == 0
    others = sum(v["points"] for k, v in r["parts"].items() if k != "meaning")
    assert r["score"] == round(others * 100 / 85)


def test_title_only_job_works():
    r = score_fit(RESUME_DA, {"title": "Data Analyst"})
    assert r["missing_skills"] == [] and r["score"] > 0


def test_no_profile_location_neutral(tmp_path, monkeypatch):  # ENGINE_DIR without config/profile.yaml
    monkeypatch.setenv("ENGINE_DIR", str(tmp_path))
    assert load_location_prefs() == []
    assert score_fit(RESUME_DA, JOB_DA, [])["parts"]["location"]["points"] == 2.5


def test_location_prefs_from_profile(tmp_path, monkeypatch):
    (tmp_path / "config").mkdir()
    (tmp_path / "config" / "profile.yaml").write_text("location:\n  allow:\n    - Remote\n    - India\n", encoding="utf-8")
    monkeypatch.setenv("ENGINE_DIR", str(tmp_path))
    assert load_location_prefs() == ["remote", "india"]
    assert score_fit(RESUME_DA, JOB_DA)["parts"]["location"]["points"] == 5
    assert score_fit(RESUME_DA, {**JOB_DA, "location": "Berlin"})["parts"]["location"]["points"] == 0


def test_bands():
    assert [band_for(s) for s in (75, 74, 60, 59, 50, 49)] == ["strong", "good", "good", "fair", "fair", "below"]


def test_resume_hash():
    assert len(resume_hash("x")) == 16 and resume_hash("x") != resume_hash("y")
