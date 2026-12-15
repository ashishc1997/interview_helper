"""Claude via the official Anthropic SDK, using structured outputs (streamed)."""

from __future__ import annotations

import logging

import anthropic
from pydantic import ValidationError

from ..config import ProviderConfig
from .base import LLMError, LLMResult, M, Usage

log = logging.getLogger(__name__)


class AnthropicProvider:
    name = "anthropic"

    def __init__(self, cfg: ProviderConfig, api_key: str):
        self.cfg = cfg
        self.model = cfg.model
        self.client = anthropic.Anthropic(api_key=api_key, timeout=cfg.timeout_seconds, max_retries=2)

    def generate(self, system: str, user: str, schema: type[M]) -> M:
        kwargs = {}
        if self.cfg.effort:
            kwargs["output_config"] = {"effort": self.cfg.effort}
        try:
            # Streaming avoids HTTP timeouts on long outputs; get_final_message()
            # returns the parsed message once complete.
            with self.client.messages.stream(
                model=self.cfg.model,
                max_tokens=self.cfg.max_tokens,
                system=system,
                messages=[{"role": "user", "content": user}],
                output_format=schema,
                **kwargs,
            ) as stream:
                try:
                    resp = stream.get_final_message()
                except ValidationError as e:
                    # Tokens were still generated (and billed) before parsing failed.
                    snap = getattr(stream, "current_message_snapshot", None)
                    raise LLMError(
                        f"Claude output did not match the schema: {e}", _usage(getattr(snap, "usage", None))
                    ) from e
        except anthropic.AuthenticationError as e:
            raise LLMError(f"Anthropic authentication failed (check ANTHROPIC_API_KEY): {e}") from e
        except anthropic.RateLimitError as e:
            raise LLMError(f"Anthropic rate limit: {e}") from e
        except anthropic.APIStatusError as e:
            raise LLMError(f"Anthropic API error {e.status_code}: {e}") from e
        except anthropic.APIConnectionError as e:
            raise LLMError(f"Could not reach Anthropic API: {e}") from e

        usage = _usage(getattr(resp, "usage", None))
        log.info("anthropic %s stop=%s usage=%s", self.cfg.model, resp.stop_reason, usage)

        if resp.stop_reason == "refusal":
            raise LLMError("Claude declined the request (refusal).", usage)
        if resp.stop_reason == "max_tokens":
            raise LLMError(
                f"Claude's answer was cut off at max_tokens={self.cfg.max_tokens}. "
                "Raise llm.primary.max_tokens in config.yaml.",
                usage,
            )
        parsed = getattr(resp, "parsed_output", None)
        if parsed is None:
            raise LLMError("Claude returned no parseable output.", usage)
        return LLMResult(parsed, usage)


def _usage(u) -> Usage:
    if u is None:
        return Usage(api_calls=1)
    cached = (getattr(u, "cache_creation_input_tokens", 0) or 0) + (getattr(u, "cache_read_input_tokens", 0) or 0)
    return Usage(
        input_tokens=(getattr(u, "input_tokens", 0) or 0) + cached,
        output_tokens=getattr(u, "output_tokens", 0) or 0,
        api_calls=1,
    )
