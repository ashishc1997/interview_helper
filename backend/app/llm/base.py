from __future__ import annotations

from dataclasses import dataclass
from typing import Generic, Protocol, TypeVar

from pydantic import BaseModel

M = TypeVar("M", bound=BaseModel)


@dataclass
class Usage:
    input_tokens: int = 0
    output_tokens: int = 0
    api_calls: int = 0  # requests made (Groq may repair-retry once)

    def __add__(self, other: "Usage") -> "Usage":
        return Usage(
            self.input_tokens + other.input_tokens,
            self.output_tokens + other.output_tokens,
            self.api_calls + other.api_calls,
        )


@dataclass
class LLMResult(Generic[M]):
    output: M
    usage: Usage


class LLMError(RuntimeError):
    """Any provider failure that should trigger the fallback (or fail the generation).

    `usage` carries tokens already consumed before the failure (e.g. a response cut
    off at max_tokens is still billed), so the call log stays accurate."""

    def __init__(self, message: str, usage: Usage | None = None):
        super().__init__(message)
        self.usage = usage or Usage()


class LLMProvider(Protocol):
    name: str
    model: str

    def generate(self, system: str, user: str, schema: type[M]) -> LLMResult[M]: ...
