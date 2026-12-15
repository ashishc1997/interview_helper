"""Groq fallback: JSON mode + Pydantic validation, one repair retry."""

from __future__ import annotations

import json
import logging

import groq
from pydantic import ValidationError

from ..config import ProviderConfig
from .base import LLMError, LLMResult, M, Usage

log = logging.getLogger(__name__)


class GroqProvider:
    name = "groq"

    def __init__(self, cfg: ProviderConfig, api_key: str):
        self.cfg = cfg
        self.model = cfg.model
        self.client = groq.Groq(api_key=api_key, timeout=cfg.timeout_seconds, max_retries=2)

    def _call(self, messages: list[dict], spent: Usage) -> tuple[str, Usage]:
        try:
            resp = self.client.chat.completions.create(
                model=self.cfg.model,
                messages=messages,
                max_completion_tokens=self.cfg.max_tokens,
                response_format={"type": "json_object"},
            )
        except groq.AuthenticationError as e:
            raise LLMError(f"Groq authentication failed (check GROQ_API_KEY): {e}", spent) from e
        except groq.APIStatusError as e:
            raise LLMError(f"Groq API error {e.status_code}: {e}", spent) from e
        except groq.APIConnectionError as e:
            raise LLMError(f"Could not reach Groq API: {e}", spent) from e
        u = resp.usage
        usage = spent + Usage(
            input_tokens=getattr(u, "prompt_tokens", 0) or 0,
            output_tokens=getattr(u, "completion_tokens", 0) or 0,
            api_calls=1,
        )
        choice = resp.choices[0]
        log.info("groq %s finish=%s usage=%s", self.cfg.model, choice.finish_reason, usage)
        if choice.finish_reason == "length":
            raise LLMError(f"Groq output was cut off at max_tokens={self.cfg.max_tokens}.", usage)
        return choice.message.content or "", usage

    def generate(self, system: str, user: str, schema: type[M]) -> LLMResult[M]:
        schema_json = json.dumps(schema.model_json_schema(), indent=1)
        sys_msg = (
            f"{system}\n\nRespond with ONE JSON object only (no markdown), "
            f"conforming exactly to this JSON Schema:\n{schema_json}"
        )
        messages = [{"role": "system", "content": sys_msg}, {"role": "user", "content": user}]
        content, usage = self._call(messages, Usage())
        try:
            return LLMResult(schema.model_validate_json(content), usage)
        except ValidationError as e:
            log.warning("groq output failed validation, retrying once: %s", e)
            messages += [
                {"role": "assistant", "content": content},
                {
                    "role": "user",
                    "content": f"That JSON did not match the schema. Errors:\n{e}\n"
                    "Return the corrected, complete JSON object only.",
                },
            ]
            content, usage = self._call(messages, usage)
            try:
                return LLMResult(schema.model_validate_json(content), usage)
            except ValidationError as e2:
                raise LLMError(f"Groq output did not match the schema: {e2}", usage) from e2
