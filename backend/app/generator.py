"""Orchestrates: stored texts -> prompt -> LLM (with fallback) -> validate -> save."""

from __future__ import annotations

import hashlib
import logging

from .config import AppConfig
from .llm.base import LLMError
from .llm.call_log import CallLog
from .llm.router import LLMRouter
from .models import GeneratedQuestionSet, GenerationMeta, Question, QuestionSet, now_iso
from .prompts.question_gen import PROMPT_VERSION, system_prompt, user_prompt
from .storage import Store

log = logging.getLogger(__name__)


def input_hash(cv_text: str, jd_text: str) -> str:
    h = hashlib.sha256()
    for part in (PROMPT_VERSION, jd_text.strip(), cv_text.strip()):
        h.update(part.encode("utf-8"))
        h.update(b"\x1e")
    return h.hexdigest()


def call_log_path(store: Store):
    return store.root / "llm_calls.jsonl"


def check_input_size(cfg: AppConfig, cv_text: str, jd_text: str) -> None:
    total = len(cv_text) + len(jd_text)
    if total > cfg.generation.max_input_chars:
        raise ValueError(
            f"CV + JD text is {total:,} characters, above the {cfg.generation.max_input_chars:,} limit "
            "(generation.max_input_chars in config.yaml). Inputs are never truncated."
        )


def _finalize(gen: GeneratedQuestionSet, cfg: AppConfig, meta: GenerationMeta) -> QuestionSet:
    qs = gen.questions[: cfg.generation.max_questions]
    if len(qs) < max(5, cfg.generation.min_questions // 2):
        raise LLMError(f"Model returned only {len(qs)} questions.")
    questions = [
        Question(id=f"q{i}", order=i, **q.model_dump()) for i, q in enumerate(qs, start=1)
    ]
    return QuestionSet(candidate_summary=gen.candidate_summary, questions=questions, meta=meta)


def generate_for_candidate(store: Store, cfg: AppConfig, cand_id: str, router: LLMRouter | None = None) -> None:
    """Runs in a background task. Never raises: failures are recorded on the candidate."""
    meta = store.get_candidate(cand_id)
    meta.status, meta.error = "generating", None
    store.save_candidate(meta)
    try:
        cv_text = store.get_cv_text(cand_id)
        jd_text = store.get_jd_text(meta.jd_id)
        check_input_size(cfg, cv_text, jd_text)
        router = router or LLMRouter(cfg, call_log=CallLog(call_log_path(store)))
        res = router.generate(
            system_prompt(cfg.generation),
            user_prompt(jd_text, cv_text),
            GeneratedQuestionSet,
            context={"candidate_id": cand_id, "candidate_name": meta.name, "prompt_version": PROMPT_VERSION},
        )
        gmeta = GenerationMeta(
            provider=res.provider,
            model=res.model,
            prompt_version=PROMPT_VERSION,
            generated_at=now_iso(),
            input_hash=meta.input_hash,
            used_fallback=res.used_fallback,
            primary_error=res.primary_error,
            input_tokens=res.total_usage.input_tokens,
            output_tokens=res.total_usage.output_tokens,
            cost_usd=res.total_cost_usd,
            duration_s=res.total_duration_s,
        )
        store.save_questions(cand_id, _finalize(res.output, cfg, gmeta))
        meta = store.get_candidate(cand_id)
        meta.status, meta.provider_used, meta.used_fallback = "ready", f"{res.provider}:{res.model}", res.used_fallback
        store.save_candidate(meta)
        log.info("generated questions for %s via %s:%s", cand_id, res.provider, res.model)
    except Exception as e:  # noqa: BLE001 - surface every failure to the UI
        log.exception("generation failed for %s", cand_id)
        try:
            meta = store.get_candidate(cand_id)
        except Exception:  # candidate deleted mid-generation
            return
        meta.status, meta.error = "failed", str(e)[:2000]
        store.save_candidate(meta)
