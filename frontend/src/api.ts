import type {
  CandidateDetail,
  CandidateMeta,
  CandidateRow,
  Health,
  InterviewRecord,
  JD,
  Summary,
  UsageReport,
} from "./types";

export class ApiError extends Error {
  status: number;
  body: any;
  constructor(status: number, message: string, body: any) {
    super(message);
    this.status = status;
    this.body = body;
  }
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, init);
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => null);
  if (!res.ok) {
    const detail = body?.detail;
    const msg = typeof detail === "string" ? detail : Array.isArray(detail) ? detail.map((d: any) => d.msg).join("; ") : res.statusText;
    throw new ApiError(res.status, msg, body);
  }
  return body as T;
}

const json = (method: string, data: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(data),
});

export const api = {
  health: () => request<Health>("/health"),
  usage: () => request<UsageReport>("/usage?recent=200"),

  listJds: () => request<JD[]>("/jds"),
  getJd: (id: string) => request<JD>(`/jds/${id}`),
  uploadJd: (title: string, file: File) => {
    const fd = new FormData();
    fd.append("title", title);
    fd.append("file", file);
    return request<JD>("/jds", { method: "POST", body: fd });
  },
  deleteJd: (id: string) => request<void>(`/jds/${id}`, { method: "DELETE" }),

  listCandidates: () => request<CandidateRow[]>("/candidates"),
  getCandidate: (id: string) => request<CandidateDetail>(`/candidates/${id}`),
  createCandidate: (args: {
    name: string;
    cv: File;
    jdId?: string;
    jdFile?: File;
    jdTitle?: string;
    force?: boolean;
  }) => {
    const fd = new FormData();
    fd.append("name", args.name);
    fd.append("cv", args.cv);
    if (args.jdFile) {
      fd.append("jd_file", args.jdFile);
      fd.append("jd_title", args.jdTitle ?? "");
    } else if (args.jdId) {
      fd.append("jd_id", args.jdId);
    }
    if (args.force) fd.append("force", "true");
    return request<CandidateMeta>("/candidates", { method: "POST", body: fd });
  },
  retryGeneration: (id: string) => request<CandidateMeta>(`/candidates/${id}/generate`, { method: "POST" }),
  deleteCandidate: (id: string) => request<void>(`/candidates/${id}`, { method: "DELETE" }),
  saveInterview: (id: string, rec: InterviewRecord) =>
    request<{ interview: InterviewRecord; summary: Summary }>(`/candidates/${id}/interview`, json("PUT", rec)),
  getSummary: (id: string) => request<Summary & { name: string }>(`/candidates/${id}/summary`),
};
