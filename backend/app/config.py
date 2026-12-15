"""Loads config.yaml and .env from the repository root."""

from __future__ import annotations

import os
from functools import lru_cache
from pathlib import Path
from typing import Literal

import yaml
from dotenv import load_dotenv
from pydantic import BaseModel, Field

ROOT_DIR = Path(__file__).resolve().parents[2]


class ProviderConfig(BaseModel):
    provider: Literal["anthropic", "groq"]
    model: str
    max_tokens: int = 16000
    effort: Literal["low", "medium", "high"] | None = None
    timeout_seconds: float = 240
    enabled: bool = True


class LLMConfig(BaseModel):
    primary: ProviderConfig
    fallback: ProviderConfig | None = None


class GenerationConfig(BaseModel):
    min_questions: int = 12
    max_questions: int = 15
    cv_question_share: float = Field(0.6, ge=0, le=1)
    interview_minutes: int = 20
    max_input_chars: int = 100_000


class ServerConfig(BaseModel):
    host: str = "127.0.0.1"
    port: int = 8000


class ModelPrice(BaseModel):
    """USD per million tokens. Optional higher tier for prompts above `above_input_tokens`."""

    input_per_mtok: float
    output_per_mtok: float
    above_input_tokens: int | None = None
    input_per_mtok_above: float | None = None
    output_per_mtok_above: float | None = None

    def cost(self, input_tokens: int, output_tokens: int) -> float:
        inp, out = self.input_per_mtok, self.output_per_mtok
        if self.above_input_tokens is not None and input_tokens > self.above_input_tokens:
            inp = self.input_per_mtok_above if self.input_per_mtok_above is not None else inp
            out = self.output_per_mtok_above if self.output_per_mtok_above is not None else out
        return (input_tokens * inp + output_tokens * out) / 1_000_000


class AppConfig(BaseModel):
    llm: LLMConfig
    generation: GenerationConfig = GenerationConfig()
    server: ServerConfig = ServerConfig()
    data_dir: Path = Path("./data")
    pricing: dict[str, ModelPrice] = Field(default_factory=dict)

    def cost_usd(self, model: str, input_tokens: int, output_tokens: int) -> float | None:
        """Estimated cost, or None when the model has no price in config.yaml."""
        price = self.pricing.get(model)
        return None if price is None else round(price.cost(input_tokens, output_tokens), 6)

    def resolved_data_dir(self) -> Path:
        d = self.data_dir
        return d if d.is_absolute() else (ROOT_DIR / d).resolve()


@lru_cache
def get_config() -> AppConfig:
    load_dotenv(ROOT_DIR / ".env")
    path = Path(os.environ.get("IH_CONFIG", ROOT_DIR / "config.yaml"))
    with open(path, encoding="utf-8") as f:
        raw = yaml.safe_load(f) or {}
    cfg = AppConfig.model_validate(raw)
    if os.environ.get("IH_DATA_DIR"):
        cfg.data_dir = Path(os.environ["IH_DATA_DIR"])
    return cfg


def api_key(provider: str) -> str | None:
    load_dotenv(ROOT_DIR / ".env")
    env = {"anthropic": "ANTHROPIC_API_KEY", "groq": "GROQ_API_KEY"}[provider]
    val = os.environ.get(env, "").strip()
    return val or None
