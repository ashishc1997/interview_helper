import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { api } from "../api";
import { AnswerGuide, Button, Card, DifficultyPill, ErrorBox, Pill, SourcePill, cx, scoreColor } from "../components/ui";
import { useCandidate } from "../useCandidate";
import type { InterviewRecord, Question, QuestionResponse, Verdict } from "../types";
import { VERDICT_LABEL } from "../types";

const RATING_LABELS = ["", "Poor", "Weak", "OK", "Good", "Excellent"];
const RATING_COLORS = [
  "",
  "bg-rose-500 border-rose-500",
  "bg-orange-500 border-orange-500",
  "bg-amber-500 border-amber-500",
  "bg-lime-600 border-lime-600",
  "bg-emerald-600 border-emerald-600",
];
const EMPTY: QuestionResponse = { state: "unasked", rating: null, note: "" };

function useElapsed(startIso: string | null) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  if (!startIso) return "00:00";
  const s = Math.max(0, Math.floor((now - new Date(startIso).getTime()) / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

function NavItem({ q, r, active, onClick }: { q: Question; r: QuestionResponse; active: boolean; onClick: () => void }) {
  return (
    <button
      onClick={onClick}
      className={cx(
        "flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left text-sm transition",
        active ? "bg-indigo-50 ring-1 ring-indigo-200" : "hover:bg-slate-100",
      )}
    >
      <span
        className={cx(
          "flex h-6 w-6 shrink-0 items-center justify-center rounded-full border text-xs font-semibold",
          r.state === "rated" && r.rating ? `${RATING_COLORS[r.rating]} text-white` : r.state === "skipped" ? "border-slate-300 bg-slate-100 text-slate-400 line-through" : "border-slate-300 text-slate-500",
        )}
        title={r.state === "rated" ? `Rated ${r.rating}` : r.state}
      >
        {r.state === "rated" ? r.rating : q.order}
      </span>
      <span className={cx("line-clamp-2 leading-snug", r.state === "skipped" ? "text-slate-400" : "text-slate-700")}>
        {q.priority === "must_ask" && <span className="mr-1 text-amber-500">★</span>}
        {q.question}
      </span>
    </button>
  );
}

export default function Interview() {
  const { id = "" } = useParams();
  const nav = useNavigate();
  const { data, error } = useCandidate(id);
  const [rec, setRec] = useState<InterviewRecord | null>(null);
  const [idx, setIdx] = useState(0);
  const [saveState, setSaveState] = useState<"saved" | "saving" | "error">("saved");
  const [saveErr, setSaveErr] = useState<string | null>(null);
  const [finishing, setFinishing] = useState(false);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  const timer = useRef<number | undefined>(undefined);
  const pending = useRef<InterviewRecord | null>(null);

  const questions = data?.questions?.questions ?? [];

  // Initialise local state once data arrives; start at the first unanswered question.
  useEffect(() => {
    if (data && !rec) {
      setRec(data.interview);
      const first = (data.questions?.questions ?? []).findIndex((q) => (data.interview.responses[q.id]?.state ?? "unasked") === "unasked");
      setIdx(first >= 0 ? first : 0);
    }
  }, [data, rec]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const toSave = pending.current;
    if (!toSave) return;
    pending.current = null;
    setSaveState("saving");
    try {
      const res = await api.saveInterview(id, toSave);
      setRec((cur) => (cur ? { ...cur, started_at: res.interview.started_at, completed_at: res.interview.completed_at } : cur));
      setSaveState(pending.current ? "saving" : "saved");
      setSaveErr(null);
    } catch (e: any) {
      setSaveState("error");
      setSaveErr(e.message);
      pending.current = pending.current ?? toSave; // retry on next change
    }
  }, [id]);

  const update = useCallback(
    (fn: (r: InterviewRecord) => InterviewRecord, immediate = false) => {
      setRec((cur) => {
        if (!cur) return cur;
        let next = fn(cur);
        if (next.status === "not_started") next = { ...next, status: "in_progress", started_at: next.started_at ?? new Date().toISOString() };
        pending.current = next;
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(flush, immediate ? 0 : 600);
        return next;
      });
    },
    [flush],
  );

  // Flush unsaved changes when leaving the page.
  useEffect(() => () => void flush(), [flush]);
  useEffect(() => {
    const h = (e: BeforeUnloadEvent) => {
      if (pending.current) {
        fetch(`/api/candidates/${id}/interview`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(pending.current), keepalive: true });
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", h);
    return () => window.removeEventListener("beforeunload", h);
  }, [id]);

  const q = questions[idx];
  const resp = (qid: string) => rec?.responses[qid] ?? EMPTY;
  const setResp = useCallback(
    (qid: string, patch: Partial<QuestionResponse>, immediate = false) =>
      update((r) => ({ ...r, responses: { ...r.responses, [qid]: { ...(r.responses[qid] ?? EMPTY), ...patch } } }), immediate),
    [update],
  );

  const go = useCallback((d: number) => setIdx((i) => Math.min(questions.length - 1, Math.max(0, i + d))), [questions.length]);
  const rate = useCallback((n: number) => q && setResp(q.id, { state: "rated", rating: n }, true), [q, setResp]);
  const skip = useCallback(() => {
    if (!q) return;
    setResp(q.id, { state: "skipped", rating: null }, true);
    go(1);
  }, [q, setResp, go]);

  // Keyboard shortcuts (ignored while typing).
  useEffect(() => {
    const h = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement;
      if (t.tagName === "TEXTAREA" || t.tagName === "INPUT" || t.tagName === "SELECT") {
        if (e.key === "Escape") t.blur();
        return;
      }
      if (finishing || e.ctrlKey || e.metaKey || e.altKey) return;
      if (/^[1-5]$/.test(e.key)) rate(Number(e.key));
      else if (e.key === "s" || e.key === "S") skip();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "n" || e.key === "N") {
        e.preventDefault();
        noteRef.current?.focus();
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, [rate, skip, go, finishing]);

  const stats = useMemo(() => {
    const ratings = questions.map((x) => resp(x.id)).filter((r) => r.state === "rated" && r.rating).map((r) => r.rating!);
    const skipped = questions.filter((x) => resp(x.id).state === "skipped").length;
    return { avg: ratings.length ? ratings.reduce((a, b) => a + b, 0) / ratings.length : null, rated: ratings.length, skipped };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rec, questions]);

  const elapsed = useElapsed(rec?.started_at ?? null);

  if (error) return <ErrorBox>{error}</ErrorBox>;
  if (!data || !rec) return <p className="text-sm text-slate-500">Loading…</p>;
  if (!data.questions || !q)
    return (
      <p className="text-sm text-slate-500">
        Questions aren't ready yet. <Link to={`/candidates/${id}`} className="text-indigo-600 underline">Back</Link>
      </p>
    );

  const r = resp(q.id);

  const complete = async () => {
    window.clearTimeout(timer.current);
    pending.current = null;
    setSaveState("saving");
    try {
      await api.saveInterview(id, { ...rec, status: "completed" });
      nav(`/candidates/${id}/summary`);
    } catch (e: any) {
      setSaveState("error");
      setSaveErr(e.message);
    }
  };

  return (
    <div className="grid gap-5 lg:grid-cols-[280px_minmax(0,1fr)_340px]">
      {/* Left: navigator */}
      <aside className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-y-auto">
        <div className="mb-2 flex items-center justify-between px-1">
          <Link to={`/candidates/${id}`} className="text-sm text-slate-500 hover:text-indigo-600">← Prep view</Link>
          <span className="text-xs text-slate-400">★ = must ask</span>
        </div>
        <div className="space-y-1">
          {questions.map((x, i) => (
            <NavItem key={x.id} q={x} r={resp(x.id)} active={i === idx} onClick={() => setIdx(i)} />
          ))}
        </div>
      </aside>

      {/* Centre: current question */}
      <section className="min-w-0 space-y-4">
        <div className="flex items-center justify-between">
          <div className="text-sm text-slate-500">
            <span className="font-semibold text-slate-800">{data.meta.name}</span> · Question {idx + 1} of {questions.length}
          </div>
          <div className="flex gap-2">
            <Button variant="secondary" onClick={() => go(-1)} disabled={idx === 0}>← Prev</Button>
            <Button variant="secondary" onClick={() => go(1)} disabled={idx === questions.length - 1}>Next →</Button>
          </div>
        </div>
        <Card className="p-6">
          <div className="mb-3 flex flex-wrap items-center gap-1.5">
            <SourcePill source={q.source} />
            {q.priority === "must_ask" && <Pill tone="amber">★ Must ask</Pill>}
            <DifficultyPill d={q.difficulty} />
            <Pill>{q.topic}</Pill>
            <span className="text-xs text-slate-400">~{q.est_minutes} min</span>
          </div>
          <h2 className="text-xl font-semibold leading-snug text-slate-900 md:text-2xl">{q.question}</h2>
          <p className="mt-3 text-sm text-slate-500">
            <span className="font-medium text-slate-600">Anchor:</span> {q.anchor}
          </p>
          <p className="mt-1 text-sm text-slate-500">
            <span className="font-medium text-slate-600">Tests:</span> {q.what_it_tests}
          </p>
        </Card>
        <Card className="px-5 py-1">
          <AnswerGuide key={q.id} q={q} />
        </Card>
      </section>

      {/* Right: scoring panel */}
      <aside className="lg:sticky lg:top-20 lg:self-start">
        <Card className="space-y-5 p-5">
          <div className="grid grid-cols-3 gap-2 text-center">
            <div>
              <div className="font-mono text-lg font-semibold text-slate-800">{elapsed}</div>
              <div className="text-[11px] uppercase tracking-wide text-slate-400">Elapsed</div>
            </div>
            <div>
              <div className={cx("text-lg font-semibold", scoreColor(stats.avg))}>{stats.avg !== null ? stats.avg.toFixed(1) : "—"}</div>
              <div className="text-[11px] uppercase tracking-wide text-slate-400">Avg</div>
            </div>
            <div>
              <div className="text-lg font-semibold text-slate-800">
                {stats.rated}
                <span className="text-sm font-normal text-slate-400">/{questions.length}</span>
              </div>
              <div className="text-[11px] uppercase tracking-wide text-slate-400">Rated</div>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-700">Rating</span>
              {r.state !== "unasked" && (
                <button className="text-xs text-slate-400 hover:text-slate-600" onClick={() => setResp(q.id, { state: "unasked", rating: null }, true)}>
                  clear
                </button>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {[1, 2, 3, 4, 5].map((n) => {
                const on = r.state === "rated" && r.rating === n;
                return (
                  <button
                    key={n}
                    onClick={() => rate(n)}
                    className={cx(
                      "flex flex-col items-center rounded-lg border py-2 transition",
                      on ? `${RATING_COLORS[n]} text-white shadow` : "border-slate-200 bg-white text-slate-700 hover:border-slate-400",
                    )}
                  >
                    <span className="text-lg font-semibold">{n}</span>
                    <span className={cx("text-[10px]", on ? "text-white/90" : "text-slate-400")}>{RATING_LABELS[n]}</span>
                  </button>
                );
              })}
            </div>
            {r.state === "skipped" && <p className="mt-2 text-xs text-slate-500">Skipped: not counted in the average.</p>}
          </div>

          <div>
            <label className="mb-1 block text-sm font-semibold text-slate-700">Note</label>
            <textarea
              ref={noteRef}
              value={r.note}
              onChange={(e) => setResp(q.id, { note: e.target.value })}
              rows={6}
              placeholder="What they said, what they missed…"
              className="w-full resize-y rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <Button variant="secondary" onClick={skip}>Skip</Button>
            <Button onClick={() => go(1)} disabled={idx === questions.length - 1}>Next →</Button>
          </div>

          <div className="border-t border-slate-100 pt-4">
            <Button className="w-full" variant={stats.rated ? "primary" : "secondary"} onClick={() => setFinishing(true)}>
              Finish interview
            </Button>
            <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
              <span>Keys: 1–5 rate · S skip · ←/→ · N note</span>
              <span className={cx(saveState === "error" && "text-rose-500")}>
                {saveState === "saving" ? "Saving…" : saveState === "error" ? "Save failed" : "Saved ✓"}
              </span>
            </div>
            {saveErr && <p className="mt-1 text-xs text-rose-600">{saveErr}</p>}
          </div>
        </Card>
      </aside>

      {finishing && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-900/40 p-4" onClick={() => setFinishing(false)}>
          <div className="w-full max-w-lg" onClick={(e) => e.stopPropagation()}>
          <Card className="space-y-4 p-6">
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">Wrap up: {data.meta.name}</h3>
              <p className="text-sm text-slate-500">
                {stats.rated} rated · {stats.skipped} skipped · {questions.length - stats.rated - stats.skipped} not asked · average{" "}
                <b className={scoreColor(stats.avg)}>{stats.avg !== null ? stats.avg.toFixed(1) : "—"}</b>
              </p>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-slate-700">Verdict</label>
                <div className="grid grid-cols-4 gap-1.5">
                  {(Object.keys(VERDICT_LABEL) as Verdict[]).map((v) => (
                    <button
                      key={v}
                      onClick={() => update((cur) => ({ ...cur, verdict: cur.verdict === v ? null : v }))}
                      className={cx(
                        "rounded-lg border px-2 py-2 text-sm font-medium",
                        rec.verdict === v ? "border-indigo-600 bg-indigo-600 text-white" : "border-slate-200 text-slate-700 hover:border-slate-400",
                      )}
                    >
                      {VERDICT_LABEL[v]}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <label className="mb-1 block text-sm font-semibold text-slate-700">Overall note</label>
                <textarea
                  value={rec.overall_note}
                  onChange={(e) => update((cur) => ({ ...cur, overall_note: e.target.value }))}
                  rows={5}
                  autoFocus
                  placeholder="Overall impression, strengths, concerns, recommendation for next round…"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
                />
              </div>
              <div className="flex justify-end gap-2">
                <Button variant="secondary" onClick={() => setFinishing(false)}>Back to questions</Button>
                <Button onClick={complete}>Complete &amp; view summary</Button>
              </div>
            </div>
          </Card>
          </div>
        </div>
      )}
    </div>
  );
}
