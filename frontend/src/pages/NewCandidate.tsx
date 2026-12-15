import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import { ApiError, api } from "../api";
import { Button, Card, ErrorBox, FileDrop, cx } from "../components/ui";
import type { CandidateMeta, JD } from "../types";

export default function NewCandidate() {
  const nav = useNavigate();
  const [jds, setJds] = useState<JD[]>([]);
  const [name, setName] = useState("");
  const [cv, setCv] = useState<File | null>(null);
  const [jdMode, setJdMode] = useState<"library" | "upload">("library");
  const [jdId, setJdId] = useState("");
  const [jdFile, setJdFile] = useState<File | null>(null);
  const [jdTitle, setJdTitle] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [dup, setDup] = useState<CandidateMeta | null>(null);

  useEffect(() => {
    api.listJds().then((list) => {
      setJds(list);
      if (list.length) setJdId(list[0].id);
      else setJdMode("upload");
    });
  }, []);

  const jdReady = jdMode === "library" ? !!jdId : !!jdFile && !!jdTitle.trim();
  const ready = name.trim() && cv && jdReady && !busy;

  const submit = async (force = false) => {
    if (!cv) return;
    setBusy(true);
    setErr(null);
    setDup(null);
    try {
      const meta = await api.createCandidate({
        name: name.trim(),
        cv,
        ...(jdMode === "library" ? { jdId } : { jdFile: jdFile!, jdTitle: jdTitle.trim() }),
        force,
      });
      nav(`/candidates/${meta.id}`);
    } catch (e) {
      if (e instanceof ApiError && e.status === 409 && e.body?.existing) setDup(e.body.existing);
      else setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const input = "w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-100";

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Add new candidate</h1>
        <p className="text-sm text-slate-500">The question set is generated once and saved, ready for interview time.</p>
      </div>

      <Card className="space-y-6 p-6">
        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">Candidate name</label>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Something you'll recognise, e.g. Ashish_15Dec" className={input} autoFocus />
        </div>

        <div>
          <label className="mb-1 block text-sm font-medium text-slate-700">CV</label>
          <FileDrop label="Candidate CV (PDF)" file={cv} onFile={setCv} />
        </div>

        <div>
          <div className="mb-2 flex items-center justify-between">
            <label className="block text-sm font-medium text-slate-700">Job description</label>
            <div className="flex rounded-lg bg-slate-100 p-0.5 text-xs">
              {(["library", "upload"] as const).map((m) => (
                <button
                  key={m}
                  onClick={() => setJdMode(m)}
                  disabled={m === "library" && jds.length === 0}
                  className={cx("rounded-md px-3 py-1 font-medium disabled:text-slate-400", jdMode === m ? "bg-white text-slate-900 shadow-sm" : "text-slate-600")}
                >
                  {m === "library" ? "From library" : "Upload new"}
                </button>
              ))}
            </div>
          </div>
          {jdMode === "library" ? (
            <select value={jdId} onChange={(e) => setJdId(e.target.value)} className={input}>
              {jds.map((jd) => (
                <option key={jd.id} value={jd.id}>{jd.title}</option>
              ))}
            </select>
          ) : (
            <div className="space-y-3">
              <input value={jdTitle} onChange={(e) => setJdTitle(e.target.value)} placeholder="JD title (saved to the library), e.g. GenAI Engineer – Dec" className={input} />
              <FileDrop label="JD (PDF)" file={jdFile} onFile={setJdFile} />
            </div>
          )}
        </div>

        <ErrorBox>{err}</ErrorBox>

        {dup && (
          <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900">
            <p>
              A question set for this exact CV + JD already exists as <b>{dup.name}</b>. Open it instead of paying to generate again?
            </p>
            <div className="mt-3 flex gap-2">
              <Button onClick={() => nav(`/candidates/${dup.id}`)}>Open existing</Button>
              <Button variant="secondary" onClick={() => submit(true)}>Generate a new set anyway</Button>
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" onClick={() => nav("/")}>Cancel</Button>
          <Button onClick={() => submit(false)} disabled={!ready}>
            {busy ? "Uploading…" : "Generate questions"}
          </Button>
        </div>
      </Card>
    </div>
  );
}
