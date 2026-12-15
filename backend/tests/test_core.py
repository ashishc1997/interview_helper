from __future__ import annotations

import pytest

from app.generator import generate_for_candidate, input_hash
from app.llm.base import LLMError, LLMResult, Usage
from app.llm.call_log import CallLog
from app.llm.router import LLMRouter
from app.models import CandidateMeta, InterviewRecord, QuestionResponse, now_iso
from app.pdf_extract import PdfError, extract_pdf_text
from app.scoring import summarize
from app.storage import NotFound, Store

from .conftest import CV_TEXT, JD_TEXT, fake_question_set, make_pdf


# ------------------------------------------------------------------ PDF
def test_extract_text_pdf(cv_pdf):
    ext = extract_pdf_text(cv_pdf, "CV")
    assert "bge embeddings" in ext.text and ext.pages == 1


def test_reject_non_pdf_and_near_empty():
    with pytest.raises(PdfError, match="not a PDF"):
        extract_pdf_text(b"hello world", "CV")
    with pytest.raises(PdfError, match="almost no selectable text"):
        extract_pdf_text(make_pdf("tiny"), "CV")


# -------------------------------------------------------------- storage
def test_storage_roundtrip(tmp_path):
    s = Store(tmp_path)
    jd = s.create_jd("GenAI Engineer", b"%PDF-x", JD_TEXT, 1)
    assert s.get_jd_text(jd.id) == JD_TEXT
    assert [j.id for j in s.list_jds()] == [jd.id]
    meta = CandidateMeta(id="ashish-1", name="Ashish", jd_id=jd.id, jd_title=jd.title,
                         created_at=now_iso(), input_hash="h")
    s.create_candidate(meta, b"%PDF-y", CV_TEXT)
    assert s.get_candidate("ashish-1").name == "Ashish"
    assert s.get_interview("ashish-1").status == "not_started"
    assert s.find_by_hash("h").id == "ashish-1"
    s.delete_candidate("ashish-1")
    with pytest.raises(NotFound):
        s.get_candidate("ashish-1")


def test_storage_rejects_path_traversal(tmp_path):
    with pytest.raises(NotFound):
        Store(tmp_path).get_candidate("../../etc")


def test_input_hash_stable_and_sensitive():
    assert input_hash("cv", "jd") == input_hash("cv ", "jd")
    assert input_hash("cv", "jd") != input_hash("jd", "cv")


# -------------------------------------------------------------- scoring
def _qs(cfg):
    from app.generator import _finalize
    from app.models import GenerationMeta

    meta = GenerationMeta(provider="x", model="y", prompt_version="v1", generated_at=now_iso(), input_hash="h")
    return _finalize(fake_question_set(12), cfg, meta)


def test_scoring_ignores_skipped_and_unasked(cfg):
    qs = _qs(cfg)
    rec = InterviewRecord(responses={
        "q1": QuestionResponse(state="rated", rating=5),
        "q2": QuestionResponse(state="rated", rating=2),
        "q3": QuestionResponse(state="skipped"),
    })
    s = summarize(qs, rec)
    assert s.average == 3.5
    assert (s.rated, s.skipped, s.unasked, s.total) == (2, 1, 9, 12)
    by_src = {g.key: g for g in s.by_source}
    # q1 index0 -> jd, q2 index1 -> cv
    assert by_src["jd"].average == 5 and by_src["cv"].average == 2


def test_scoring_no_ratings_is_none(cfg):
    assert summarize(_qs(cfg), InterviewRecord()).average is None


# --------------------------------------------------------------- router
class FakeProvider:
    def __init__(self, name, result=None, error=None, model=None, usage=None):
        self.name, self.result, self.error = name, result, error
        self.model = model or f"{name}-model"
        self.usage = usage or Usage(1000, 500, 1)
        self.calls = 0

    def generate(self, system, user, schema):
        self.calls += 1
        if self.error:
            raise LLMError(self.error, self.usage)
        return LLMResult(self.result, self.usage)


def test_router_uses_primary_when_ok(cfg):
    p, f = FakeProvider("anthropic", result="ok"), FakeProvider("groq", result="fb")
    r = LLMRouter(cfg, lambda c: p if c.provider == "anthropic" else f).generate("s", "u", object)
    assert (r.output, r.used_fallback, f.calls) == ("ok", False, 0)


def test_router_falls_back(cfg):
    p, f = FakeProvider("anthropic", error="boom"), FakeProvider("groq", result="fb")
    r = LLMRouter(cfg, lambda c: p if c.provider == "anthropic" else f).generate("s", "u", object)
    assert (r.output, r.provider, r.used_fallback, r.primary_error) == ("fb", "groq", True, "boom")


def test_router_both_fail(cfg):
    p, f = FakeProvider("anthropic", error="boom"), FakeProvider("groq", error="bang")
    with pytest.raises(LLMError, match="boom.*bang"):
        LLMRouter(cfg, lambda c: p if c.provider == "anthropic" else f).generate("s", "u", object)


def test_router_fallback_disabled(cfg):
    cfg.llm.fallback.enabled = False
    p = FakeProvider("anthropic", error="boom")
    with pytest.raises(LLMError, match="fallback is disabled"):
        LLMRouter(cfg, lambda c: p).generate("s", "u", object)


# ------------------------------------------------------------ generator
def test_generate_marks_failed_then_ready(cfg):
    store = Store(cfg.resolved_data_dir())
    jd = store.create_jd("JD", b"%PDF", JD_TEXT, 1)
    meta = CandidateMeta(id="c-1", name="C", jd_id=jd.id, jd_title="JD", created_at=now_iso(), input_hash="h")
    store.create_candidate(meta, b"%PDF", CV_TEXT)

    bad = FakeProvider("anthropic", error="down")
    generate_for_candidate(store, cfg, "c-1", LLMRouter(cfg, lambda c: bad))
    assert store.get_candidate("c-1").status == "failed"

    good = FakeProvider("anthropic", result=fake_question_set(15))
    generate_for_candidate(store, cfg, "c-1", LLMRouter(cfg, lambda c: good))
    m = store.get_candidate("c-1")
    assert store.get_questions("c-1").meta.input_tokens == 1000
    assert m.status == "ready" and m.error is None
    qs = store.get_questions("c-1")
    assert [q.id for q in qs.questions][:3] == ["q1", "q2", "q3"] and len(qs.questions) == 15


# ------------------------------------------------------------- call log
def test_router_logs_every_attempt_with_cost(cfg, tmp_path):
    from app.config import ModelPrice

    cfg.pricing = {"claude-haiku-5-5": ModelPrice(input_per_mtok=0.10, output_per_mtok=0.50)}
    log = CallLog(tmp_path / "calls.jsonl")
    p = FakeProvider("anthropic", error="cut off", model="claude-haiku-5-5", usage=Usage(10_000, 4_000, 1))
    f = FakeProvider("groq", result="fb", model="unpriced-model", usage=Usage(2_000, 1_000, 2))
    r = LLMRouter(cfg, lambda c: p if c.provider == "anthropic" else f, call_log=log).generate(
        "s", "u", object, context={"candidate_id": "c-1", "candidate_name": "C"}
    )
    recs = log.read()
    assert [(x.role, x.status) for x in recs] == [("primary", "error"), ("fallback", "success")]
    assert recs[0].cost_usd == pytest.approx(0.003)  # 10k*0.10/1M + 4k*0.50/1M
    assert recs[0].error == "cut off" and recs[0].candidate_name == "C"
    assert recs[1].cost_usd is None  # no price configured
    # Totals include the failed primary attempt's tokens; cost unknown because one model is unpriced.
    assert (r.total_usage.input_tokens, r.total_usage.output_tokens) == (12_000, 5_000)
    assert r.total_cost_usd is None

    rep = log.report()
    assert (rep.total_calls, rep.total_errors, rep.fallback_calls, rep.cost_unknown_calls) == (2, 1, 1, 1)
    assert rep.cost_usd == pytest.approx(0.003)
    assert rep.recent[0].role == "fallback"  # newest first


def test_router_logs_missing_key_as_error(cfg, tmp_path):
    log = CallLog(tmp_path / "calls.jsonl")

    def factory(c):
        raise LLMError("ANTHROPIC_API_KEY is not set in .env")

    with pytest.raises(LLMError):
        LLMRouter(cfg, factory, call_log=log).generate("s", "u", object)
    recs = log.read()
    assert len(recs) == 2 and all(r.status == "error" for r in recs)
    assert recs[0].input_tokens == 0


def test_price_tiers():
    from app.config import ModelPrice

    p = ModelPrice(input_per_mtok=0.10, output_per_mtok=0.50, above_input_tokens=100_000,
                   input_per_mtok_above=0.50, output_per_mtok_above=2.50)
    assert p.cost(100_000, 0) == pytest.approx(0.01)
    assert p.cost(200_000, 1_000_000) == pytest.approx(0.1 + 2.5)


def test_call_log_skips_corrupt_lines(tmp_path):
    path = tmp_path / "calls.jsonl"
    path.write_text("not json\n\n", encoding="utf-8")
    assert CallLog(path).read() == []
