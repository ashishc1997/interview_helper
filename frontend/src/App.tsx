import { useEffect, useState } from "react";
import { NavLink, Route, Routes, useLocation } from "react-router-dom";
import { api } from "./api";
import { cx } from "./components/ui";
import type { Health } from "./types";
import Dashboard from "./pages/Dashboard";
import JdLibrary from "./pages/JdLibrary";
import NewCandidate from "./pages/NewCandidate";
import CandidatePrep from "./pages/CandidatePrep";
import Interview from "./pages/Interview";
import SummaryPage from "./pages/Summary";
import UsagePage from "./pages/Usage";

function ProviderStatus() {
  const [h, setH] = useState<Health | null>(null);
  useEffect(() => {
    api.health().then(setH).catch(() => setH(null));
  }, []);
  if (!h) return null;
  const dot = (ok: boolean) => <span className={cx("inline-block h-2 w-2 rounded-full", ok ? "bg-emerald-500" : "bg-rose-500")} />;
  return (
    <div className="hidden items-center gap-3 text-xs text-slate-500 md:flex" title="API keys are read from .env; models from config.yaml">
      <span className="flex items-center gap-1.5">
        {dot(h.primary.key_configured)} {h.primary.model}
      </span>
      {h.fallback?.enabled && (
        <span className="flex items-center gap-1.5">
          {dot(h.fallback.key_configured)} fallback: {h.fallback.model}
        </span>
      )}
    </div>
  );
}

export default function App() {
  const loc = useLocation();
  const interviewMode = /\/interview$/.test(loc.pathname);
  const link = ({ isActive }: { isActive: boolean }) =>
    cx("rounded-md px-3 py-1.5 text-sm font-medium", isActive ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100");

  return (
    <div className="min-h-screen">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white/90 backdrop-blur">
        <div className={cx("mx-auto flex h-14 items-center justify-between px-4", interviewMode ? "max-w-[1600px]" : "max-w-6xl")}>
          <div className="flex items-center gap-6">
            <NavLink to="/" className="flex items-center gap-2 font-semibold text-slate-900">
              <span className="text-xl">🎯</span> Interview Helper
            </NavLink>
            <nav className="flex gap-1">
              <NavLink to="/" end className={link}>Candidates</NavLink>
              <NavLink to="/jds" className={link}>JD Library</NavLink>
              <NavLink to="/usage" className={link}>LLM Usage</NavLink>
            </nav>
          </div>
          <ProviderStatus />
        </div>
      </header>
      <main className={cx("mx-auto px-4 py-6", interviewMode ? "max-w-[1600px]" : "max-w-6xl")}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/jds" element={<JdLibrary />} />
          <Route path="/candidates/new" element={<NewCandidate />} />
          <Route path="/candidates/:id" element={<CandidatePrep />} />
          <Route path="/candidates/:id/interview" element={<Interview />} />
          <Route path="/candidates/:id/summary" element={<SummaryPage />} />
          <Route path="/usage" element={<UsagePage />} />
          <Route path="*" element={<p className="text-slate-500">Page not found.</p>} />
        </Routes>
      </main>
    </div>
  );
}
