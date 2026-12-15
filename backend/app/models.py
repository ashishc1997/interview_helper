"""Pydantic schemas: LLM output, stored records, API payloads."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from pydantic import BaseModel, Field


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


# ---------------------------------------------------------------- LLM output
# Kept free of numeric/length constraints so it maps cleanly onto structured-output
# JSON schemas for every provider. Counts are checked in the generator instead.


class ExpectedAnswer(BaseModel):
    key_points: list[str] = Field(description="Concrete points a good answer covers")
    strong_answer_signals: list[str] = Field(description="What separates a 4-5 answer from a 3")
    red_flags: list[str] = Field(description="Signs of rote learning or lack of understanding")


class GeneratedQuestion(BaseModel):
    source: Literal["cv", "jd"]
    topic: str
    priority: Literal["must_ask", "good_to_ask"]
    difficulty: Literal["foundational", "intermediate", "advanced"]
    anchor: str = Field(description="The CV claim or JD requirement that triggered this question")
    question: str
    what_it_tests: str
    expected_answer: ExpectedAnswer
    follow_up_probes: list[str]
    learn_more: str = Field(description="80-150 word explainer that teaches the interviewer the concept")
    est_minutes: int


class GeneratedQuestionSet(BaseModel):
    candidate_summary: str
    questions: list[GeneratedQuestion]


# ------------------------------------------------------------ stored records


class Question(GeneratedQuestion):
    id: str
    order: int


class GenerationMeta(BaseModel):
    provider: str
    model: str
    prompt_version: str
    generated_at: str
    input_hash: str
    used_fallback: bool = False
    primary_error: str | None = None
    # Totals across all attempts (a failed primary attempt can still consume tokens).
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float | None = None
    duration_s: float = 0.0


class QuestionSet(BaseModel):
    candidate_summary: str
    questions: list[Question]
    meta: GenerationMeta


CandidateStatus = Literal["pending", "generating", "ready", "failed"]


class JDMeta(BaseModel):
    id: str
    title: str
    created_at: str
    chars: int
    pages: int


class CandidateMeta(BaseModel):
    id: str
    name: str
    jd_id: str
    jd_title: str
    created_at: str
    status: CandidateStatus = "pending"
    error: str | None = None
    input_hash: str
    provider_used: str | None = None
    used_fallback: bool = False


ResponseState = Literal["unasked", "rated", "skipped"]
Verdict = Literal["strong_hire", "hire", "maybe", "no_hire"]


class QuestionResponse(BaseModel):
    state: ResponseState = "unasked"
    rating: int | None = Field(default=None, ge=1, le=5)
    note: str = ""


class InterviewRecord(BaseModel):
    status: Literal["not_started", "in_progress", "completed"] = "not_started"
    started_at: str | None = None
    completed_at: str | None = None
    responses: dict[str, QuestionResponse] = Field(default_factory=dict)
    overall_note: str = ""
    verdict: Verdict | None = None


class GroupScore(BaseModel):
    key: str
    average: float | None
    rated: int
    total: int


class InterviewSummary(BaseModel):
    average: float | None
    rated: int
    skipped: int
    unasked: int
    total: int
    by_source: list[GroupScore]
    by_topic: list[GroupScore]
    verdict: Verdict | None
    overall_note: str
