"""Interview scoring. Only questions in state 'rated' count towards averages."""

from __future__ import annotations

from collections import OrderedDict

from .models import GroupScore, InterviewRecord, InterviewSummary, QuestionResponse, QuestionSet


def _avg(vals: list[int]) -> float | None:
    return round(sum(vals) / len(vals), 2) if vals else None


def summarize(qs: QuestionSet, rec: InterviewRecord) -> InterviewSummary:
    rated: list[int] = []
    skipped = unasked = 0
    groups: dict[str, OrderedDict[str, list]] = {"source": OrderedDict(), "topic": OrderedDict()}

    for q in qs.questions:
        r = rec.responses.get(q.id, QuestionResponse())
        is_rated = r.state == "rated" and r.rating is not None
        if is_rated:
            rated.append(r.rating)
        elif r.state == "skipped":
            skipped += 1
        else:
            unasked += 1
        for kind, key in (("source", q.source), ("topic", q.topic)):
            g = groups[kind].setdefault(key, [[], 0])
            g[1] += 1
            if is_rated:
                g[0].append(r.rating)

    def to_scores(kind: str) -> list[GroupScore]:
        return [
            GroupScore(key=k, average=_avg(v[0]), rated=len(v[0]), total=v[1])
            for k, v in groups[kind].items()
        ]

    return InterviewSummary(
        average=_avg(rated),
        rated=len(rated),
        skipped=skipped,
        unasked=unasked,
        total=len(qs.questions),
        by_source=to_scores("source"),
        by_topic=to_scores("topic"),
        verdict=rec.verdict,
        overall_note=rec.overall_note,
    )
