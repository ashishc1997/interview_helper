from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

import app.routers.candidates as cand_router
from app.generator import call_log_path, generate_for_candidate
from app.llm.call_log import CallLog
from app.llm.router import LLMRouter
from app.main import create_app

from .conftest import fake_question_set
from .test_core import FakeProvider


@pytest.fixture
def client(cfg, tmp_path, monkeypatch):
    fake = FakeProvider("anthropic", result=fake_question_set(13))

    def fake_generate(store, cfg_, cand_id):
        log = CallLog(call_log_path(store))
        generate_for_candidate(store, cfg_, cand_id, LLMRouter(cfg_, lambda c: fake, call_log=log))

    monkeypatch.setattr(cand_router, "generate_for_candidate", fake_generate)
    return TestClient(create_app(cfg, dist=tmp_path / "no-dist"))


def _upload_jd(client, jd_pdf):
    r = client.post("/api/jds", data={"title": "GenAI Eng"}, files={"file": ("jd.pdf", jd_pdf, "application/pdf")})
    assert r.status_code == 201, r.text
    return r.json()


def test_health(client):
    r = client.get("/api/health").json()
    assert r["primary"]["model"] == "claude-haiku-5-5"


def test_full_flow(client, jd_pdf, cv_pdf):
    jd = _upload_jd(client, jd_pdf)
    r = client.post("/api/candidates", data={"name": "Ashish_15Dec", "jd_id": jd["id"]},
                    files={"cv": ("cv.pdf", cv_pdf, "application/pdf")})
    assert r.status_code == 202, r.text
    cid = r.json()["id"]

    detail = client.get(f"/api/candidates/{cid}").json()
    assert detail["meta"]["status"] == "ready"
    assert len(detail["questions"]["questions"]) == 13

    # duplicate detection
    r = client.post("/api/candidates", data={"name": "again", "jd_id": jd["id"]},
                    files={"cv": ("cv.pdf", cv_pdf, "application/pdf")})
    assert r.status_code == 409 and r.json()["existing"]["id"] == cid

    # JD in use cannot be deleted
    assert client.delete(f"/api/jds/{jd['id']}").status_code == 409

    # interview save + summary
    body = {"status": "in_progress", "responses": {
        "q1": {"state": "rated", "rating": 4, "note": "good"},
        "q2": {"state": "skipped"}}, "overall_note": "", "verdict": None}
    r = client.put(f"/api/candidates/{cid}/interview", json=body)
    assert r.status_code == 200, r.text
    assert r.json()["summary"]["average"] == 4
    assert r.json()["interview"]["started_at"]

    body["status"] = "completed"
    body["verdict"] = "hire"
    client.put(f"/api/candidates/{cid}/interview", json=body)
    rows = client.get("/api/candidates").json()
    assert rows[0]["average"] == 4 and rows[0]["verdict"] == "hire"

    usage = client.get("/api/usage").json()
    assert usage["total_calls"] == 1 and usage["recent"][0]["candidate_id"] == cid
    assert usage["by_model"][0]["input_tokens"] == 1000

    bad = {**body, "responses": {"q99": {"state": "rated", "rating": 3}}}
    assert client.put(f"/api/candidates/{cid}/interview", json=bad).status_code == 422


def test_inline_jd_upload_and_bad_cv(client, jd_pdf, cv_pdf):
    r = client.post("/api/candidates", data={"name": "X", "jd_title": "New JD"},
                    files={"cv": ("cv.pdf", b"not a pdf", "application/pdf"),
                           "jd_file": ("jd.pdf", jd_pdf, "application/pdf")})
    assert r.status_code == 422 and "not a PDF" in r.json()["detail"]

    r = client.post("/api/candidates", data={"name": "X", "jd_title": "New JD"},
                    files={"cv": ("cv.pdf", cv_pdf, "application/pdf"),
                           "jd_file": ("jd.pdf", jd_pdf, "application/pdf")})
    assert r.status_code == 202, r.text
    assert client.get("/api/jds").json()[0]["title"] == "New JD"
