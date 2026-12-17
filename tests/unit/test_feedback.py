"""Tests for the /feedback route: feedback keeps being recorded (it no longer trains a model)."""

from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient


@pytest.fixture()
def feedback_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    import backend.routes.feedback as fb

    monkeypatch.setattr(fb, "get_database", lambda: None)  # force the JSONL fallback
    monkeypatch.setattr(fb, "FEEDBACK_JSONL", tmp_path / "feedback.jsonl")
    app = FastAPI()
    app.include_router(fb.router)
    return TestClient(app), tmp_path / "feedback.jsonl"


def test_post_feedback_jsonl_fallback(feedback_client) -> None:
    client, path = feedback_client
    r = client.post("/feedback", json={
        "job_url": "https://example.com/jobs/1", "title": "Backend Engineer", "company": "Acme",
        "action": "apply", "description": "Python, FastAPI", "relevance_score": 82, "prediction_score": 0.71,
    })
    assert r.status_code == 200
    assert r.json() == {"ok": True}
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines()]
    assert len(rows) == 1
    assert rows[0]["action"] == "apply" and rows[0]["company"] == "Acme"
    assert "created_at" in rows[0]


def test_post_feedback_minimal_body(feedback_client) -> None:
    client, _ = feedback_client
    r = client.post("/feedback", json={"job_url": "u", "title": "t", "company": "c", "action": "dismiss"})
    assert r.status_code == 200 and r.json() == {"ok": True}


@pytest.mark.parametrize("body", [
    {"job_url": "u", "title": "t", "company": "c", "action": "like"},      # bad action
    {"title": "t", "company": "c", "action": "save"},                      # missing job_url
])
def test_post_feedback_validation(feedback_client, body) -> None:
    client, _ = feedback_client
    assert client.post("/feedback", json=body).status_code == 422


def test_feedback_stats(feedback_client) -> None:
    client, _ = feedback_client
    for a in ("apply", "apply", "save", "reject"):
        client.post("/feedback", json={"job_url": f"u-{a}", "title": "t", "company": "c", "action": a})
    stats = client.get("/feedback/stats").json()
    assert stats["total"] == 4
    assert stats["by_action"]["apply"] == 2
    assert stats["by_action"]["save"] == 1
    assert stats["by_action"]["reject"] == 1
    assert stats["by_action"]["offer"] == 0


def test_feedback_route_registered_in_app() -> None:
    from backend.main import app
    paths = {getattr(r, "path", None) for r in app.routes}
    assert "/feedback" in paths and "/feedback/stats" in paths
