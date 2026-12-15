import { useEffect, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { AnswerGuide, Button, Card, DifficultyPill, ErrorBox, Pill, SourcePill, StatusBadge, cx, fmtCost, fmtDate, fmtTokens } from "../components/ui";
import { useCandidate } from "../useCandidate";
import type { Question } from "../types";

function Generating({ startedAt }: { startedAt: string }) {
  const [secs, setSecs] = useState(0);
  useEffect(() => {
    const t0 = Date.now();
    const t = setInterval(() => setSecs(Math.floor((Date.now() - t0) / 1000)), 1000);
    return () => clearInterval(t);
  }, [startedAt]);
  return (
    <Card className="p-10 text-center">
      <div className="mx-auto mb-4 h-10 w-10 animate-spin rounded-full border-4 border-indigo-200 border-t-indigo-600" />
      <p className="font-medium text-slate-800">Reading the CV and JD and drafting questions…</p>
      <p className="mt-1 text-sm text-slate-500">This usually takes 30–120 seconds. You can leave this page; it keeps running. ({secs}s)</p>
    </Card>
  );
}

function QuestionCard({ q, open, onToggle }: { q: Question; open: boolean; onToggle: () => void }) {
  return (
    <Card className={cx("transition", open && "ring-2 ring-indigo-100")}>
      <button onClick={onToggle} className="flex w-full gap-4 p-4 text-left">
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold text-slate-600">{q.order}</div>
        <div className="min-w-0 flex-1">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <SourcePill source={q.source} />
            {q.priority === "must_ask" && <Pill tone="amber">★ Must ask</Pill>}
            <DifficultyPill d={q.difficulty} />
            <Pill>{q.topic}</Pill>
            <span className="text-xs text-slate-400">~{q.est_minutes} min</span>
          </div>
          <p className="font-medium leading-snug text-slate-900">{q.question}</p>
          <p className="mt-1 text-xs text-slate-500">
            <span className="font-medium">Anchor:</span> {q.anchor}
          </p>
        </div>
        <span className="shrink-0 text-slate-400">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="border-t border-slate-100 px-4 pb-2 pl-16">
          <p className="py-2.5 text-sm text-slate-600">
            <span className="font-semibold text-slate-700">What it tests: </span>
            {q.what_it_tests}
          </p>
          <AnswerGuide q={q} />
        </div>
      )}
    </Card>
  );
}

export default function CandidatePrep() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { data, error, reload } = useCandidate(id);
  const [openIds, setOpenIds] = useState<Set<string>>(new Set());
  const [mustOnly, setMustOnly] = useState(false);
  const [src, setSrc] = useState<"all" | "cv" | "jd">("all");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionErr, setActionErr] = useState<string | null>(null);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data) return <p className="text-sm text-slate-500">Loading…</p>;
  const { meta, questions, interview } = data;

  const retry = async () => {
    setActionErr(null);
    try {
      await api.retryGeneration(id);
      reload();
    } catch (e: any) {
      setActionErr(e.message);
    }
  };
  const del = async () => {
    await api.deleteCandidate(id);
    nav("/");
  };

  const qs = (questions?.questions ?? []).filter((q) => (!mustOnly || q.priority === "must_ask") && (src === "all" || q.source === src));
  const mustCount = questions?.questions.filter((q) => q.priority === "must_ask").length ?? 0;
  const mustMinutes = questions?.questions.filter((q) => q.priority === "must_ask").reduce((a, q) => a + q.est_minutes, 0) ?? 0;
  const allOpen = qs.length > 0 && qs.every((q) => openIds.has(q.id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <Link to="/" className="text-sm text-slate-500 hover:text-indigo-600">← Candidates</Link>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold text-slate-900">
            {meta.name} <StatusBadge status={meta.status} interview={interview.status} />
          </h1>
          <p className="text-sm text-slate-500">
            {meta.jd_title} · added {fmtDate(meta.created_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {meta.status === "ready" && (
            <>
              {interview.status !== "not_started" && (
                <Link to={`/candidates/${id}/summary`}>
                  <Button variant="secondary">View summary</Button>
                </Link>
              )}
              <Link to={`/candidates/${id}/interview`}>
                <Button>{interview.status === "not_started" ? "▶ Start interview" : interview.status === "completed" ? "Reopen interview" : "▶ Resume interview"}</Button>
              </Link>
            </>
          )}
          {confirmDelete ? (
            <>
              <Button variant="danger" onClick={del}>Confirm delete</Button>
              <Button variant="ghost" onClick={() => setConfirmDelete(false)}>Cancel</Button>
            </>
          ) : (
            <Button variant="ghost" onClick={() => setConfirmDelete(true)}>Delete</Button>
          )}
        </div>
      </div>

      <ErrorBox>{actionErr}</ErrorBox>

      {(meta.status === "pending" || meta.status === "generating") && <Generating startedAt={meta.created_at} />}

      {meta.status === "failed" && (
        <Card className="space-y-3 p-6">
          <p className="font-medium text-rose-700">Question generation failed.</p>
          <ErrorBox>{meta.error}</ErrorBox>
          <p className="text-sm text-slate-500">Check API keys in <code>.env</code> and models in <code>config.yaml</code>, then retry.</p>
          <Button onClick={retry}>Retry generation</Button>
        </Card>
      )}

      {questions && (
        <>
          <Card className="p-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="max-w-3xl">
                <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">Candidate's hands-on work</div>
                <p className="text-sm leading-relaxed text-slate-700">{questions.candidate_summary}</p>
              </div>
              <div className="text-right text-xs text-slate-500">
                <div>
                  {questions.questions.length} questions · {mustCount} must-ask (~{mustMinutes} min)
                </div>
                <div className="mt-1">
                  Generated by {questions.meta.model}{" "}
                  {questions.meta.used_fallback && <Pill tone="amber">fallback</Pill>}
                </div>
                {(questions.meta.input_tokens > 0 || questions.meta.output_tokens > 0) && (
                  <div className="mt-1" title="Totals across all attempts, including a failed primary attempt">
                    {fmtTokens(questions.meta.input_tokens)} in · {fmtTokens(questions.meta.output_tokens)} out ·{" "}
                    {fmtCost(questions.meta.cost_usd)} · {Math.round(questions.meta.duration_s)}s
                  </div>
                )}
              </div>
            </div>
            {questions.meta.used_fallback && questions.meta.primary_error && (
              <p className="mt-3 text-xs text-amber-700">Primary model failed: {questions.meta.primary_error}</p>
            )}
          </Card>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-sm">
              {(["all", "cv", "jd"] as const).map((s) => (
                <button key={s} onClick={() => setSrc(s)} className={cx("rounded-md px-3 py-1 font-medium", src === s ? "bg-white text-slate-900 shadow-sm" : "text-slate-600")}>
                  {s === "all" ? "All" : s === "cv" ? "CV deep-dive" : "JD fundamentals"}
                </button>
              ))}
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-600">
              <input type="checkbox" checked={mustOnly} onChange={(e) => setMustOnly(e.target.checked)} className="accent-indigo-600" />
              Must-ask only
            </label>
            <div className="flex-1" />
            <Button variant="ghost" onClick={() => setOpenIds(allOpen ? new Set() : new Set(qs.map((q) => q.id)))}>
              {allOpen ? "Collapse all" : "Expand all"}
            </Button>
          </div>

          <div className="space-y-3">
            {qs.map((q) => (
              <QuestionCard
                key={q.id}
                q={q}
                open={openIds.has(q.id)}
                onToggle={() =>
                  setOpenIds((prev) => {
                    const n = new Set(prev);
                    n.has(q.id) ? n.delete(q.id) : n.add(q.id);
                    return n;
                  })
                }
              />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
