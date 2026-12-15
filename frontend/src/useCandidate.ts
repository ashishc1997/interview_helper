import { useCallback, useEffect, useState } from "react";
import { api } from "./api";
import type { CandidateDetail } from "./types";

/** Loads a candidate and polls every 3s while its questions are being generated. */
export function useCandidate(id: string) {
  const [data, setData] = useState<CandidateDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(
    () =>
      api
        .getCandidate(id)
        .then((d) => {
          setData(d);
          setError(null);
        })
        .catch((e) => setError(e.message)),
    [id],
  );

  useEffect(() => {
    reload();
  }, [reload]);

  const status = data?.meta.status;
  useEffect(() => {
    if (status !== "pending" && status !== "generating") return;
    const t = setInterval(reload, 3000);
    return () => clearInterval(t);
  }, [status, reload]);

  return { data, error, reload, setData };
}
