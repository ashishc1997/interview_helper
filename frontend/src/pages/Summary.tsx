import { useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { api } from "../api";
import { Button, Card, ErrorBox, Pill, SourcePill, VerdictPill, cx, fmtDate, scoreColor } from "../components/ui";
import { useCandidate } from "../useCandidate";
import type { GroupScore, Summary } from "../types";

function Stat({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className="text-center">
      <div className={cx("text-3xl font-semibold", className ?? "text-slate-800")}>{value}</div>
      <div className="text-xs uppercase tracking-wide text-slate-400">{label}</div>
    </div>
  );
}

function GroupBars({ title, groups, label }: { title: string; groups: GroupScore[]; label?: (k: string) => string }) {
  return (
    <Card className="p-5">
      <h3 className="mb-3 text-sm font-semibold text-slate-700">{title}</h3>
      <div className="space-y-2.5">
        {groups.map((g) => (
          <div key={g.key}>
            <div className="mb-1 flex justify-between text-sm">
              <span className="text-slate-700">{label ? label(g.key) : g.key}</span>
              <span className="text-slate-500">
                <b className={scoreColor(g.average)}>{g.average !== null ? g.average.toFixed(1) : "—"}</b>{" "}
                <span className="text-xs">({g.rated}/{g.total} rated)</span>
              </span>
            </div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div className="h-full rounded-full bg-indigo-500" style={{ width: `${((g.average ?? 0) / 5) * 100}%` }} />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

export default function SummaryPage() {
  const { id = "" } = useParams();
  const { data, error } = useCandidate(id);
  const [sum, setSum] = useState<Summary | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    api.getSummary(id).then(setSum).catch((e) => setErr(e.message));
  }, [id]);

  if (error || err) return <ErrorBox>{error ?? err}</ErrorBox>;
  if (!data || !sum || !data.questions) return <p className="text-sm text-slate-500">Loading…</p>;
  const { meta, interview, questions } = data;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link to="/" className="text-sm text-slate-500 hover:text-indigo-600">← Candidates</Link>
          <h1 className="mt-1 flex items-center gap-3 text-2xl font-semibold text-slate-900">
            {meta.name}: interview summary <VerdictPill verdict={sum.verdict} />
          </h1>
          <p className="text-sm text-slate-500">
            {meta.jd_title}
            {interview.completed_at && <> · completed {fmtDate(interview.completed_at)}</>}
            {interview.status === "in_progress" && <> · <Pill tone="amber">in progress</Pill></>}
          </p>
        </div>
        <div className="flex gap-2">
          <Link to={`/candidates/${id}`}><Button variant="secondary">Prep view</Button></Link>
          <Link to={`/candidates/${id}/interview`}><Button variant="secondary">Reopen interview</Button></Link>
        </div>
      </div>

      <Card className="grid grid-cols-2 gap-6 p-6 md:grid-cols-4">
        <Stat label="Average (rated only)" value={sum.average !== null ? sum.average.toFixed(1) : "—"} className={scoreColor(sum.average)} />
        <Stat label="Rated" value={`${sum.rated}/${sum.total}`} />
        <Stat label="Skipped" value={sum.skipped} />
        <Stat label="Not asked" value={sum.unasked} />
      </Card>

      {(sum.overall_note || sum.verdict) && (
        <Card className="p-5">
          <h3 className="mb-2 text-sm font-semibold text-slate-700">Overall note</h3>
          <p className="whitespace-pre-wrap text-sm leading-relaxed text-slate-700">{sum.overall_note || <span className="text-slate-400">No overall note.</span>}</p>
        </Card>
      )}

      <div className="grid gap-5 md:grid-cols-2">
        <GroupBars title="By question type" groups={sum.by_source} label={(k) => (k === "cv" ? "CV deep-dive" : "JD fundamentals")} />
        <GroupBars title="By topic" groups={sum.by_topic} />
      </div>

      <Card className="overflow-hidden">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              <th className="w-10 px-4 py-2.5 font-medium">#</th>
              <th className="px-4 py-2.5 font-medium">Question</th>
              <th className="w-20 px-4 py-2.5 text-center font-medium">Rating</th>
              <th className="px-4 py-2.5 font-medium">Note</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {questions.questions.map((q) => {
              const r = interview.responses[q.id] ?? { state: "unasked", rating: null, note: "" };
              return (
                <tr key={q.id} className={cx(r.state !== "rated" && "text-slate-400")}>
                  <td className="px-4 py-3 align-top">{q.order}</td>
                  <td className="px-4 py-3 align-top">
                    <div className="mb-1 flex gap-1.5"><SourcePill source={q.source} /><Pill>{q.topic}</Pill></div>
                    <div className={r.state === "rated" ? "text-slate-800" : ""}>{q.question}</div>
                  </td>
                  <td className="px-4 py-3 text-center align-top">
                    {r.state === "rated" ? (
                      <span className={cx("text-lg font-semibold", scoreColor(r.rating))}>{r.rating}</span>
                    ) : (
                      <span className="text-xs">{r.state === "skipped" ? "skipped" : "not asked"}</span>
                    )}
                  </td>
                  <td className="whitespace-pre-wrap px-4 py-3 align-top text-slate-600">{r.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
