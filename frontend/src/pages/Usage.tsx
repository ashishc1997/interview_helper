import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "../api";
import { Card, ErrorBox, Pill, cx, fmtCost, fmtDate, fmtTokens } from "../components/ui";
import type { UsageReport } from "../types";

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div>
      <div className="text-2xl font-semibold text-slate-900">{value}</div>
      <div className="text-xs uppercase tracking-wide text-slate-400">{label}</div>
      {sub && <div className="mt-0.5 text-xs text-slate-500">{sub}</div>}
    </div>
  );
}

export default function UsagePage() {
  const [rep, setRep] = useState<UsageReport | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [errorsOnly, setErrorsOnly] = useState(false);

  useEffect(() => {
    api.usage().then(setRep).catch((e) => setErr(e.message));
  }, []);

  if (err) return <ErrorBox>{err}</ErrorBox>;
  if (!rep) return <p className="text-sm text-slate-500">Loading…</p>;

  const calls = rep.recent.filter((c) => !errorsOnly || c.status === "error");

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">LLM Usage</h1>
        <p className="text-sm text-slate-500">
          Every LLM call, successful or not. Costs are estimates from the prices in <code>config.yaml</code>. Raw log:{" "}
          <code className="text-xs">{rep.log_file}</code>
        </p>
      </div>

      <Card className="grid grid-cols-2 gap-6 p-6 md:grid-cols-5">
        <Stat label="Calls" value={String(rep.total_calls)} />
        <Stat label="Failed" value={String(rep.total_errors)} sub={rep.fallback_calls ? `${rep.fallback_calls} used fallback` : undefined} />
        <Stat label="Input tokens" value={fmtTokens(rep.input_tokens)} />
        <Stat label="Output tokens" value={fmtTokens(rep.output_tokens)} />
        <Stat
          label="Est. cost"
          value={fmtCost(rep.cost_usd)}
          sub={rep.cost_unknown_calls ? `+ ${rep.cost_unknown_calls} call(s) with no price set` : undefined}
        />
      </Card>

      {rep.by_model.length > 0 && (
        <Card className="overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 text-right font-medium">Calls</th>
                <th className="px-4 py-2.5 text-right font-medium">Failed</th>
                <th className="px-4 py-2.5 text-right font-medium">Input</th>
                <th className="px-4 py-2.5 text-right font-medium">Output</th>
                <th className="px-4 py-2.5 text-right font-medium">Est. cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rep.by_model.map((m) => (
                <tr key={m.provider + m.model}>
                  <td className="px-4 py-3">
                    <span className="font-medium text-slate-900">{m.model}</span> <span className="text-xs text-slate-500">({m.provider})</span>
                  </td>
                  <td className="px-4 py-3 text-right">{m.calls}</td>
                  <td className={cx("px-4 py-3 text-right", m.errors > 0 && "text-rose-600")}>{m.errors}</td>
                  <td className="px-4 py-3 text-right">{fmtTokens(m.input_tokens)}</td>
                  <td className="px-4 py-3 text-right">{fmtTokens(m.output_tokens)}</td>
                  <td className="px-4 py-3 text-right">
                    {m.cost_unknown_calls === m.calls ? "no price set" : fmtCost(m.cost_usd)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}

      <div className="flex items-center justify-between">
        <h2 className="font-semibold text-slate-800">Recent calls</h2>
        <label className="flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={errorsOnly} onChange={(e) => setErrorsOnly(e.target.checked)} className="accent-indigo-600" />
          Failed only
        </label>
      </div>

      <Card className="overflow-hidden">
        {calls.length === 0 ? (
          <p className="p-6 text-sm text-slate-500">
            {rep.total_calls === 0 ? "No LLM calls logged yet. They appear here once you generate questions for a candidate." : "No failed calls."}
          </p>
        ) : (
          <table className="w-full text-sm">
            <thead className="bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-2.5 font-medium">When</th>
                <th className="px-4 py-2.5 font-medium">Candidate</th>
                <th className="px-4 py-2.5 font-medium">Model</th>
                <th className="px-4 py-2.5 font-medium">Result</th>
                <th className="px-4 py-2.5 text-right font-medium">In / Out</th>
                <th className="px-4 py-2.5 text-right font-medium">Time</th>
                <th className="px-4 py-2.5 text-right font-medium">Cost</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {calls.map((c, i) => (
                <tr key={i} className="align-top">
                  <td className="whitespace-nowrap px-4 py-3 text-slate-500">{fmtDate(c.timestamp)}</td>
                  <td className="px-4 py-3">
                    {c.candidate_id ? (
                      <Link to={`/candidates/${c.candidate_id}`} className="text-indigo-600 hover:underline">{c.candidate_name ?? c.candidate_id}</Link>
                    ) : (
                      "—"
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="text-slate-800">{c.model}</div>
                    <div className="text-xs text-slate-500">
                      {c.provider} · {c.role}
                    </div>
                  </td>
                  <td className="max-w-md px-4 py-3">
                    {c.status === "success" ? <Pill tone="emerald">success</Pill> : <Pill tone="rose">failed</Pill>}
                    {c.error && <div className="mt-1 line-clamp-3 text-xs text-rose-700" title={c.error}>{c.error}</div>}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">
                    {fmtTokens(c.input_tokens)} / {fmtTokens(c.output_tokens)}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-right text-slate-500">{c.duration_s.toFixed(1)}s</td>
                  <td className="whitespace-nowrap px-4 py-3 text-right">{fmtCost(c.cost_usd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
