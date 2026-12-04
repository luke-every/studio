"use client";

import { useCallback, useEffect, useState } from "react";

import type { CopyRequestView } from "@/lib/copy-requests";
import { COPY_CHANGED } from "@/lib/copy-events";
import { listCopyRequests } from "@/lib/registry/actions";

/** A prototype's copy requests, read from the store when it becomes `active` and whenever the window is come back to (somebody has probably written something). */
export function useCopyRequests(slug: string, active = true) {
  const [requests, setRequests] = useState<CopyRequestView[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const load = useCallback(async () => {
    const result = await listCopyRequests(slug);
    if (!result.ok) return setProblem(result.error);
    setProblem(null);
    setRequests(result.value);
  }, [slug]);

  useEffect(() => {
    if (!active) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look, from the store
    void load();
    const again = () => document.visibilityState === "visible" && void load();
    const changed = () => void load();
    window.addEventListener("focus", again);
    window.addEventListener(COPY_CHANGED, changed);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener(COPY_CHANGED, changed);
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [active, load]);

  return { requests, problem, reload: load };
}
