"""Append-only log of every LLM call: data/llm_calls.jsonl (one JSON object per line)."""

from __future__ import annotations

import json
import threading
from collections import OrderedDict
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, ValidationError

_lock = threading.Lock()


class LLMCallRecord(BaseModel):
    timestamp: str
    purpose: str = "question_generation"
    candidate_id: str | None = None
    candidate_name: str | None = None
    role: Literal["primary", "fallback"]
    provider: str
    model: str
    status: Literal["success", "error"]
    error: str | None = None
    input_tokens: int = 0
    output_tokens: int = 0
    api_calls: int = 0
    duration_s: float = 0.0
    cost_usd: float | None = None  # None = no price configured for this model
    prompt_version: str | None = None


class ModelUsage(BaseModel):
    provider: str
    model: str
    calls: int = 0
    errors: int = 0
    input_tokens: int = 0
    output_tokens: int = 0
    cost_usd: float = 0.0
    cost_unknown_calls: int = 0  # calls whose model had no configured price


class UsageReport(BaseModel):
    total_calls: int
    total_errors: int
    fallback_calls: int
    input_tokens: int
    output_tokens: int
    cost_usd: float
    cost_unknown_calls: int
    by_model: list[ModelUsage]
    recent: list[LLMCallRecord]


class CallLog:
    def __init__(self, path: Path):
        self.path = path

    def append(self, rec: LLMCallRecord) -> None:
        line = rec.model_dump_json() + "\n"
        with _lock:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            with open(self.path, "a", encoding="utf-8") as f:
                f.write(line)

    def read(self) -> list[LLMCallRecord]:
        if not self.path.exists():
            return []
        out = []
        with _lock, open(self.path, encoding="utf-8") as f:
            for line in f:
                line = line.strip()
                if not line:
                    continue
                try:
                    out.append(LLMCallRecord.model_validate_json(line))
                except (ValidationError, json.JSONDecodeError):
                    continue  # skip a corrupt line rather than break the report
        return out

    def report(self, recent: int = 100) -> UsageReport:
        recs = self.read()
        by: OrderedDict[tuple[str, str], ModelUsage] = OrderedDict()
        for r in recs:
            m = by.setdefault((r.provider, r.model), ModelUsage(provider=r.provider, model=r.model))
            m.calls += 1
            m.errors += r.status == "error"
            m.input_tokens += r.input_tokens
            m.output_tokens += r.output_tokens
            if r.cost_usd is None:
                m.cost_unknown_calls += 1
            else:
                m.cost_usd = round(m.cost_usd + r.cost_usd, 6)
        models = sorted(by.values(), key=lambda m: m.calls, reverse=True)
        return UsageReport(
            total_calls=len(recs),
            total_errors=sum(r.status == "error" for r in recs),
            fallback_calls=sum(r.role == "fallback" for r in recs),
            input_tokens=sum(r.input_tokens for r in recs),
            output_tokens=sum(r.output_tokens for r in recs),
            cost_usd=round(sum(r.cost_usd or 0 for r in recs), 6),
            cost_unknown_calls=sum(r.cost_usd is None for r in recs),
            by_model=models,
            recent=list(reversed(recs[-recent:])),
        )
