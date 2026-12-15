from __future__ import annotations

import io
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from app.config import AppConfig, LLMConfig, ProviderConfig  # noqa: E402
from app.models import ExpectedAnswer, GeneratedQuestion, GeneratedQuestionSet  # noqa: E402


def make_pdf(text: str) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.pdfgen import canvas

    buf = io.BytesIO()
    c = canvas.Canvas(buf, pagesize=A4)
    y = 800
    for line in text.splitlines():
        c.drawString(40, y, line)
        y -= 14
        if y < 40:
            c.showPage()
            y = 800
    c.save()
    return buf.getvalue()


JD_TEXT = "\n".join(
    ["Senior GenAI Engineer"]
    + [f"Requirement {i}: experience with RAG pipelines, embeddings, evaluation and LLM fine-tuning." for i in range(8)]
)
CV_TEXT = "\n".join(
    ["Jane Candidate - ML Engineer"]
    + [f"Project {i}: built a retrieval system using bge embeddings and FAISS, measured recall@k." for i in range(8)]
)


@pytest.fixture
def jd_pdf() -> bytes:
    return make_pdf(JD_TEXT)


@pytest.fixture
def cv_pdf() -> bytes:
    return make_pdf(CV_TEXT)


def fake_question_set(n: int = 12) -> GeneratedQuestionSet:
    return GeneratedQuestionSet(
        candidate_summary="Builds retrieval systems.",
        questions=[
            GeneratedQuestion(
                source="cv" if i % 2 else "jd",
                topic="Retrieval" if i % 3 else "Evaluation",
                priority="must_ask" if i < 7 else "good_to_ask",
                difficulty="intermediate",
                anchor=f"anchor {i}",
                question=f"Question {i}?",
                what_it_tests="understanding",
                expected_answer=ExpectedAnswer(key_points=["a", "b"], strong_answer_signals=["c"], red_flags=["d"]),
                follow_up_probes=["probe"],
                learn_more="explainer",
                est_minutes=2,
            )
            for i in range(n)
        ],
    )


@pytest.fixture
def cfg(tmp_path) -> AppConfig:
    return AppConfig(
        llm=LLMConfig(
            primary=ProviderConfig(provider="anthropic", model="claude-haiku-5-5"),
            fallback=ProviderConfig(provider="groq", model="openai/gpt-oss-120b"),
        ),
        data_dir=tmp_path / "data",
    )
