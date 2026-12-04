"use client";

import { useCallback, useEffect, useState } from "react";

import { COPY_CHANGED } from "@/lib/copy-events";
import { fromCopy, fromReview, type CollaborateRow } from "@/lib/collaborate";
import type { CopyRequestView } from "@/lib/copy-requests";
import { listAllCopyRequests, setCopyClosed, setReviewClosed } from "@/lib/registry/actions";
import { useFeedback } from "@/lib/use-feedback";

/** Every request of both kinds for the Collaborate page, read when it opens and whenever the window is come back to (somebody has probably answered). */
export function useCollaborate() {
  const { reviews, problem: reviewProblem, reload: reloadReviews } = useFeedback();
  const [copies, setCopies] = useState<(CopyRequestView & { slug: string })[] | null>(null);
  const [copyProblem, setCopyProblem] = useState<string | null>(null);

  const loadCopies = useCallback(async () => {
    const result = await listAllCopyRequests();
    if (!result.ok) return setCopyProblem(result.error);
    setCopyProblem(null);
    setCopies(result.value);
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look, from the store
    void loadCopies();
    const again = () => document.visibilityState === "visible" && void loadCopies();
    const changed = () => void loadCopies();
    window.addEventListener("focus", again);
    window.addEventListener(COPY_CHANGED, changed);
    document.addEventListener("visibilitychange", again);
    return () => {
      window.removeEventListener(COPY_CHANGED, changed);
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
    };
  }, [loadCopies]);

  const rows: CollaborateRow[] | null = reviews && copies ? [...reviews.map(fromReview), ...copies.map(fromCopy)] : null;

  const reload = () => Promise.all([reloadReviews(), loadCopies()]);

  /** Puts a request away or takes it back out, and reads again so the page says what is stored. Says what went wrong, if something did. */
  const close = async (row: CollaborateRow, closed: boolean) => {
    const result = await (row.kind === "review" ? setReviewClosed(row.slug, row.id, closed) : setCopyClosed(row.slug, row.id, closed));
    await reload();
    return result.ok ? null : result.error;
  };

  return { rows, problem: reviewProblem ?? copyProblem, close, reload };
}
