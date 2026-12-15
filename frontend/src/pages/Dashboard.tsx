import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { api } from "../api";
import { Button, Card, ErrorBox, StatusBadge, VerdictPill, fmtDate, scoreColor } from "../components/ui";
import type { CandidateRow } from "../types";

export default function Dashboard() {
  const [rows, setRows] = useState<CandidateRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const nav = useNavigate();

  const load = () => api.listCandidates().then(setRows).catch((e) => setErr(e.message));

  useEffect(() => {
    load();
  }, []);

  // Keep polling while anything is generating.
  useEffect(() => {
    if (!rows?.some((r) => r.status === "pending" || r.status === "generating")) return;
    const t = setInterval(load, 3000);
    return () => clearInterval(t);
  }, [rows]);

  const filtered = useMemo(
    () => (rows ?? []).filter((r) => !q || r.name.toLowerCase().includes(q.toLowerCase()) || r.jd_title.toLowerCase().includes(q.toLowerCase())),
    [rows, q],
  );

  const open = (r: CandidateRow) => {
    if (r.status === "ready" && r.interview_status === "completed") nav(`/candidates/${r.id}/summary`);
    else nav(`/candidates/${r.id}`);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Candidates</h1>
          <p className="text-sm text-slate-500">Prepare question sets ahead of time; open one when the interview starts.</p>
        </div>
        <Link to="/candidates/new">
          <Button>+ Add new candidate</Button>
        </Link>
      </div>

      <ErrorBox>{err}</ErrorBox>

      <input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search by candidate name or JD…"
        className="w-full rounded-lg border border-slate-300 bg-white px-3.5 py-2.5 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
      />

      <Card className="overflow-hidden">
        {rows === null ? (
          <p className="p-6 text-sm text-slate-500">Loading…</p>
        ) : filtered.length === 0 ? (
          <div className="p-10 text-center">
            <p className="text-slate-600">{rows.length === 0 ? "No candidates yet." : "No candidates match your search."}</p>
            {rows.length === 0 && (
              <p className="mt-1 text-sm text-slate-500">
                Start by adding a JD in the <Link to="/jds" className="text-indigo-600 underline">JD Library</Link>, or add a candidate and upload the JD inline.
              </p>
            )}
          </div>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Candidate</th>
                <th className="px-4 py-2.5 font-medium">JD</th>
                <th className="px-4 py-2.5 font-medium">Added</th>
                <th className="px-4 py-2.5 font-medium">Status</th>
                <th className="px-4 py-2.5 text-right font-medium">Score</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filtered.map((r) => (
                <tr key={r.id} onClick={() => open(r)} className="cursor-pointer hover:bg-indigo-50/40">
                  <td className="px-4 py-3 font-medium text-slate-900">{r.name}</td>
                  <td className="px-4 py-3 text-slate-600">{r.jd_title}</td>
                  <td className="px-4 py-3 text-slate-500">{fmtDate(r.created_at)}</td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <StatusBadge status={r.status} interview={r.interview_status} />
                      <VerdictPill verdict={r.verdict} />
                    </div>
                  </td>
                  <td className={`px-4 py-3 text-right font-semibold ${scoreColor(r.average)}`}>
                    {r.average !== null ? r.average.toFixed(1) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
