"""Primary -> fallback routing. Every attempt (success or failure) is written to the call log."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Callable, Generic

from ..config import AppConfig, ProviderConfig, api_key
from ..models import now_iso
from .base import LLMError, LLMProvider, M, Usage
from .call_log import CallLog, LLMCallRecord

log = logging.getLogger(__name__)


def build_provider(cfg: ProviderConfig) -> LLMProvider:
    key = api_key(cfg.provider)
    if not key:
        env = "ANTHROPIC_API_KEY" if cfg.provider == "anthropic" else "GROQ_API_KEY"
        raise LLMError(f"{env} is not set in .env")
    if cfg.provider == "anthropic":
        from .anthropic_provider import AnthropicProvider

        return AnthropicProvider(cfg, key)
    if cfg.provider == "groq":
        from .groq_provider import GroqProvider

        return GroqProvider(cfg, key)
    raise LLMError(f"Unknown provider {cfg.provider!r}")


@dataclass
class RoutedResult(Generic[M]):
    output: M
    provider: str
    model: str
    used_fallback: bool
    primary_error: str | None
    # Totals across ALL attempts, including a failed primary attempt that still used tokens.
    total_usage: Usage = field(default_factory=Usage)
    total_cost_usd: float | None = 0.0
    total_duration_s: float = 0.0


class LLMRouter:
    def __init__(
        self,
        cfg: AppConfig,
        factory: Callable[[ProviderConfig], LLMProvider] = build_provider,
        call_log: CallLog | None = None,
    ):
        self.cfg = cfg
        self.factory = factory
        self.call_log = call_log

    def _attempt(self, role: str, pcfg: ProviderConfig, system: str, user: str, schema, ctx: dict, acc: dict):
        t0 = time.perf_counter()
        usage, err, result, model = Usage(), None, None, pcfg.model
        try:
            p = self.factory(pcfg)
            model = p.model
            result = p.generate(system, user, schema)
            usage = result.usage
        except LLMError as e:
            err, usage = str(e), e.usage
        except Exception as e:  # noqa: BLE001 - unexpected provider bug: log it, then try fallback
            log.exception("unexpected error from %s", pcfg.provider)
            err = f"Unexpected {type(e).__name__}: {e}"
        dur = round(time.perf_counter() - t0, 2)
        cost = self.cfg.cost_usd(model, usage.input_tokens, usage.output_tokens)

        acc["usage"] = acc["usage"] + usage
        acc["duration"] += dur
        acc["cost"] = None if acc["cost"] is None or cost is None else acc["cost"] + cost

        if self.call_log:
            try:
                self.call_log.append(
                    LLMCallRecord(
                        timestamp=now_iso(),
                        role=role,
                        provider=pcfg.provider,
                        model=model,
                        status="error" if err else "success",
                        error=err[:1000] if err else None,
                        input_tokens=usage.input_tokens,
                        output_tokens=usage.output_tokens,
                        api_calls=usage.api_calls,
                        duration_s=dur,
                        cost_usd=cost,
                        **ctx,
                    )
                )
            except Exception:  # noqa: BLE001 - logging must never break generation
                log.exception("could not write LLM call log")
        log.info(
            "LLM %s %s:%s status=%s in=%d out=%d cost=%s %.1fs",
            role, pcfg.provider, model, "error" if err else "ok",
            usage.input_tokens, usage.output_tokens, cost, dur,
        )
        if err:
            raise LLMError(err)
        return result, model

    def generate(self, system: str, user: str, schema: type[M], context: dict | None = None) -> RoutedResult[M]:
        ctx = context or {}
        acc = {"usage": Usage(), "duration": 0.0, "cost": 0.0}

        def done(res, provider, model, fallback, perr) -> RoutedResult[M]:
            cost = None if acc["cost"] is None else round(acc["cost"], 6)
            return RoutedResult(res.output, provider, model, fallback, perr, acc["usage"], cost, round(acc["duration"], 2))

        primary = self.cfg.llm.primary
        try:
            res, model = self._attempt("primary", primary, system, user, schema, ctx, acc)
            return done(res, primary.provider, model, False, None)
        except LLMError as e:
            primary_err = str(e)
            log.warning("primary LLM failed: %s", primary_err)

        fb = self.cfg.llm.fallback
        if not fb or not fb.enabled:
            raise LLMError(f"Primary model failed and fallback is disabled. {primary_err}")
        try:
            res, model = self._attempt("fallback", fb, system, user, schema, ctx, acc)
        except LLMError as e:
            raise LLMError(f"Primary failed: {primary_err} | Fallback failed: {e}") from e
        return done(res, fb.provider, model, True, primary_err)
