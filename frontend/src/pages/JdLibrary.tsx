import { useEffect, useState } from "react";
import { api } from "../api";
import { Button, Card, ErrorBox, FileDrop, fmtDate } from "../components/ui";
import type { JD } from "../types";

export default function JdLibrary() {
  const [jds, setJds] = useState<JD[] | null>(null);
  const [title, setTitle] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [viewing, setViewing] = useState<JD | null>(null);

  const load = () => api.listJds().then(setJds).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []);

  const upload = async () => {
    if (!file || !title.trim()) return;
    setBusy(true);
    setErr(null);
    try {
      await api.uploadJd(title.trim(), file);
      setTitle("");
      setFile(null);
      await load();
    } catch (e: any) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  const remove = async (jd: JD) => {
    setErr(null);
    try {
      await api.deleteJd(jd.id);
      if (viewing?.id === jd.id) setViewing(null);
      await load();
    } catch (e: any) {
      setErr(e.message);
    }
  };

  const view = async (jd: JD) => {
    try {
      setViewing(await api.getJd(jd.id));
    } catch (e: any) {
      setErr(e.message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">JD Library</h1>
        <p className="text-sm text-slate-500">Upload a job description once and reuse it for every candidate interviewing for that role.</p>
      </div>

      <Card className="p-5">
        <h2 className="mb-3 font-semibold text-slate-800">Add a JD</h2>
        <div className="grid gap-4 md:grid-cols-[1fr_1fr_auto] md:items-start">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600">Title</label>
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. GenAI Engineer – Dec 2026"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100"
            />
          </div>
          <FileDrop label="JD PDF" file={file} onFile={setFile} />
          <Button onClick={upload} disabled={!file || !title.trim() || busy} className="md:mt-5">
            {busy ? "Uploading…" : "Add to library"}
          </Button>
        </div>
      </Card>

      <ErrorBox>{err}</ErrorBox>

      <div className="grid gap-5 lg:grid-cols-[1fr_1fr]">
        <Card className="overflow-hidden">
          {jds === null ? (
            <p className="p-6 text-sm text-slate-500">Loading…</p>
          ) : jds.length === 0 ? (
            <p className="p-6 text-sm text-slate-500">No JDs yet.</p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {jds.map((jd) => (
                <li key={jd.id} className={`flex items-center justify-between gap-3 px-4 py-3 ${viewing?.id === jd.id ? "bg-indigo-50/50" : ""}`}>
                  <button onClick={() => view(jd)} className="min-w-0 text-left">
                    <div className="truncate font-medium text-slate-900">{jd.title}</div>
                    <div className="text-xs text-slate-500">
                      {fmtDate(jd.created_at)} · {jd.pages} page{jd.pages === 1 ? "" : "s"} · used by {jd.candidate_count ?? 0} candidate{jd.candidate_count === 1 ? "" : "s"}
                    </div>
                  </button>
                  <div className="flex shrink-0 gap-2">
                    <Button variant="secondary" onClick={() => view(jd)}>View</Button>
                    <Button variant="danger" onClick={() => remove(jd)} disabled={(jd.candidate_count ?? 0) > 0} title={(jd.candidate_count ?? 0) > 0 ? "In use by candidates" : "Delete"}>
                      Delete
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        {viewing && (
          <Card className="p-5">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="font-semibold text-slate-800">{viewing.title}</h3>
              <Button variant="ghost" onClick={() => setViewing(null)}>Close</Button>
            </div>
            <p className="mb-2 text-xs text-slate-500">Extracted text, as sent to the model:</p>
            <pre className="max-h-[60vh] overflow-auto whitespace-pre-wrap rounded-lg bg-slate-50 p-3 text-xs leading-relaxed text-slate-700">{viewing.text}</pre>
          </Card>
        )}
      </div>
    </div>
  );
}
