export type Source = "cv" | "jd";
export type Priority = "must_ask" | "good_to_ask";
export type Difficulty = "foundational" | "intermediate" | "advanced";
export type CandidateStatus = "pending" | "generating" | "ready" | "failed";
export type ResponseState = "unasked" | "rated" | "skipped";
export type Verdict = "strong_hire" | "hire" | "maybe" | "no_hire";
export type InterviewStatus = "not_started" | "in_progress" | "completed";

export interface JD {
  id: string;
  title: string;
  created_at: string;
  chars: number;
  pages: number;
  candidate_count?: number;
  text?: string;
}

export interface CandidateMeta {
  id: string;
  name: string;
  jd_id: string;
  jd_title: string;
  created_at: string;
  status: CandidateStatus;
  error: string | null;
  input_hash: string;
  provider_used: string | null;
  used_fallback: boolean;
}

export interface CandidateRow extends CandidateMeta {
  interview_status: InterviewStatus;
  verdict: Verdict | null;
  average: number | null;
}

export interface Question {
  id: string;
  order: number;
  source: Source;
  topic: string;
  priority: Priority;
  difficulty: Difficulty;
  anchor: string;
  question: string;
  what_it_tests: string;
  expected_answer: {
    key_points: string[];
    strong_answer_signals: string[];
    red_flags: string[];
  };
  follow_up_probes: string[];
  learn_more: string;
  est_minutes: number;
}

export interface QuestionSet {
  candidate_summary: string;
  questions: Question[];
  meta: {
    provider: string;
    model: string;
    prompt_version: string;
    generated_at: string;
    used_fallback: boolean;
    primary_error: string | null;
    input_tokens: number;
    output_tokens: number;
    cost_usd: number | null;
    duration_s: number;
  };
}

export interface QuestionResponse {
  state: ResponseState;
  rating: number | null;
  note: string;
}

export interface InterviewRecord {
  status: InterviewStatus;
  started_at: string | null;
  completed_at: string | null;
  responses: Record<string, QuestionResponse>;
  overall_note: string;
  verdict: Verdict | null;
}

export interface CandidateDetail {
  meta: CandidateMeta;
  questions: QuestionSet | null;
  interview: InterviewRecord;
}

export interface GroupScore {
  key: string;
  average: number | null;
  rated: number;
  total: number;
}

export interface Summary {
  average: number | null;
  rated: number;
  skipped: number;
  unasked: number;
  total: number;
  by_source: GroupScore[];
  by_topic: GroupScore[];
  verdict: Verdict | null;
  overall_note: string;
}

export interface Health {
  primary: { provider: string; model: string; key_configured: boolean };
  fallback: { provider: string; model: string; enabled: boolean; key_configured: boolean } | null;
}

export const VERDICT_LABEL: Record<Verdict, string> = {
  strong_hire: "Strong Hire",
  hire: "Hire",
  maybe: "Maybe",
  no_hire: "No Hire",
};

export interface LLMCall {
  timestamp: string;
  purpose: string;
  candidate_id: string | null;
  candidate_name: string | null;
  role: "primary" | "fallback";
  provider: string;
  model: string;
  status: "success" | "error";
  error: string | null;
  input_tokens: number;
  output_tokens: number;
  api_calls: number;
  duration_s: number;
  cost_usd: number | null;
  prompt_version: string | null;
}

export interface ModelUsage {
  provider: string;
  model: string;
  calls: number;
  errors: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  cost_unknown_calls: number;
}

export interface UsageReport {
  total_calls: number;
  total_errors: number;
  fallback_calls: number;
  input_tokens: number;
  output_tokens: number;
  cost_usd: number;
  cost_unknown_calls: number;
  by_model: ModelUsage[];
  recent: LLMCall[];
  log_file: string;
}
