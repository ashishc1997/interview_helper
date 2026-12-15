import { useRef, useState, type ReactNode } from "react";
import type { CandidateStatus, Difficulty, InterviewStatus, Question, Verdict } from "../types";
import { VERDICT_LABEL } from "../types";

export function cx(...c: (string | false | null | undefined)[]) {
  return c.filter(Boolean).join(" ");
}

export function Button({
  variant = "primary",
  className,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger" | "ghost" }) {
  const styles = {
    primary: "bg-indigo-600 text-white hover:bg-indigo-700 disabled:bg-indigo-300",
    secondary: "bg-white text-slate-700 border border-slate-300 hover:bg-slate-50 disabled:text-slate-400",
    danger: "bg-white text-rose-600 border border-rose-200 hover:bg-rose-50",
    ghost: "text-slate-600 hover:bg-slate-100",
  }[variant];
  return (
    <button
      className={cx("inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-2 text-sm font-medium transition disabled:cursor-not-allowed", styles, className)}
      {...props}
    />
  );
}

export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cx("rounded-xl border border-slate-200 bg-white shadow-sm", className)}>{children}</div>;
}

export function Pill({ children, tone = "slate" }: { children: ReactNode; tone?: "slate" | "indigo" | "emerald" | "amber" | "rose" | "sky" | "violet" }) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    indigo: "bg-indigo-50 text-indigo-700",
    emerald: "bg-emerald-50 text-emerald-700",
    amber: "bg-amber-50 text-amber-800",
    rose: "bg-rose-50 text-rose-700",
    sky: "bg-sky-50 text-sky-700",
    violet: "bg-violet-50 text-violet-700",
  }[tone];
  return <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap", tones)}>{children}</span>;
}

export function StatusBadge({ status, interview }: { status: CandidateStatus; interview?: InterviewStatus }) {
  if (status === "ready") {
    if (interview === "completed") return <Pill tone="violet">Interviewed</Pill>;
    if (interview === "in_progress") return <Pill tone="amber">In progress</Pill>;
    return <Pill tone="emerald">Ready</Pill>;
  }
  if (status === "failed") return <Pill tone="rose">Failed</Pill>;
  return (
    <Pill tone="sky">
      <span className="mr-1 inline-block h-2 w-2 animate-pulse rounded-full bg-sky-500" />
      Generating…
    </Pill>
  );
}

export function VerdictPill({ verdict }: { verdict: Verdict | null }) {
  if (!verdict) return null;
  const tone = ({ strong_hire: "emerald", hire: "emerald", maybe: "amber", no_hire: "rose" } as const)[verdict];
  return <Pill tone={tone}>{VERDICT_LABEL[verdict]}</Pill>;
}

export function SourcePill({ source }: { source: Question["source"] }) {
  return source === "cv" ? <Pill tone="indigo">CV deep-dive</Pill> : <Pill tone="sky">JD fundamentals</Pill>;
}

export function DifficultyPill({ d }: { d: Difficulty }) {
  const tone = ({ foundational: "slate", intermediate: "amber", advanced: "rose" } as const)[d];
  return <Pill tone={tone}>{d}</Pill>;
}

export function scoreColor(avg: number | null) {
  if (avg === null) return "text-slate-400";
  if (avg >= 4) return "text-emerald-600";
  if (avg >= 3) return "text-amber-600";
  return "text-rose-600";
}

export function ErrorBox({ children }: { children: ReactNode }) {
  if (!children) return null;
  return <div className="rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700 whitespace-pre-wrap">{children}</div>;
}

export function FileDrop({ label, file, onFile, hint }: { label: string; file: File | null; onFile: (f: File | null) => void; hint?: string }) {
  const [over, setOver] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const input = useRef<HTMLInputElement>(null);

  const accept = (f: File | undefined) => {
    if (!f) return;
    if (f.type !== "application/pdf" && !f.name.toLowerCase().endsWith(".pdf")) {
      setErr("Only PDF files are supported.");
      return;
    }
    setErr(null);
    onFile(f);
  };

  return (
    <div>
      <div
        role="button"
        tabIndex={0}
        onClick={() => input.current?.click()}
        onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setOver(false);
          accept(e.dataTransfer.files[0]);
        }}
        className={cx(
          "flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-7 text-center transition",
          over ? "border-indigo-500 bg-indigo-50" : file ? "border-emerald-300 bg-emerald-50/50" : "border-slate-300 bg-white hover:border-indigo-400",
        )}
      >
        <div className="text-2xl">{file ? "📄" : "⬆️"}</div>
        {file ? (
          <>
            <div className="mt-1 text-sm font-medium text-slate-800">{file.name}</div>
            <div className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB · click to replace</div>
          </>
        ) : (
          <>
            <div className="mt-1 text-sm font-medium text-slate-700">{label}</div>
            <div className="text-xs text-slate-500">{hint ?? "Drag & drop a PDF here, or click to browse"}</div>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept="application/pdf,.pdf"
          className="hidden"
          onChange={(e) => {
            accept(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {err && <p className="mt-1 text-xs text-rose-600">{err}</p>}
    </div>
  );
}

export function Collapsible({ title, children, defaultOpen = false, tone = "slate" }: { title: ReactNode; children: ReactNode; defaultOpen?: boolean; tone?: "slate" | "rose" | "violet" | "emerald" }) {
  const [open, setOpen] = useState(defaultOpen);
  const head = {
    slate: "text-slate-700",
    rose: "text-rose-700",
    violet: "text-violet-700",
    emerald: "text-emerald-700",
  }[tone];
  return (
    <div className="border-t border-slate-100 first:border-t-0">
      <button onClick={() => setOpen(!open)} className={cx("flex w-full items-center justify-between py-2.5 text-left text-sm font-semibold", head)}>
        <span>{title}</span>
        <span className="text-slate-400">{open ? "−" : "+"}</span>
      </button>
      {open && <div className="pb-3">{children}</div>}
    </div>
  );
}

export function BulletList({ items, marker = "•" }: { items: string[]; marker?: string }) {
  return (
    <ul className="space-y-1.5 text-sm leading-relaxed text-slate-700">
      {items.map((t, i) => (
        <li key={i} className="flex gap-2">
          <span className="shrink-0 text-slate-400">{marker}</span>
          <span>{t}</span>
        </li>
      ))}
    </ul>
  );
}

/** The interviewer-facing answer guide, shared by Prep and Interview views. */
export function AnswerGuide({ q, keyPointsOpen = true }: { q: Question; keyPointsOpen?: boolean }) {
  return (
    <div>
      <Collapsible title="✅ What to listen for" defaultOpen={keyPointsOpen} tone="emerald">
        <BulletList items={q.expected_answer.key_points} />
        {q.expected_answer.strong_answer_signals.length > 0 && (
          <div className="mt-3">
            <div className="mb-1 text-xs font-semibold uppercase tracking-wide text-emerald-700">Signals of a 4–5 answer</div>
            <BulletList items={q.expected_answer.strong_answer_signals} marker="★" />
          </div>
        )}
      </Collapsible>
      <Collapsible title="🚩 Red flags" tone="rose">
        <BulletList items={q.expected_answer.red_flags} />
      </Collapsible>
      <Collapsible title="🔎 Follow-up probes">
        <BulletList items={q.follow_up_probes} marker="→" />
      </Collapsible>
      <Collapsible title="📚 Learn more (for you)" tone="violet">
        <p className="text-sm leading-relaxed text-slate-700">{q.learn_more}</p>
      </Collapsible>
    </div>
  );
}

export function fmtDate(iso: string) {
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
}

export function fmtTokens(n: number) {
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(2) + "M";
  if (n >= 1_000) return (n / 1_000).toFixed(1) + "k";
  return String(n);
}

export function fmtCost(usd: number | null) {
  if (usd === null) return "unknown";
  if (usd === 0) return "$0";
  return "$" + (usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2));
}
