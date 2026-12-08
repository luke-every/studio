"use client";

import { COPY_CHANGED } from "@/lib/copy-events";
import { fromCopy, fromReview, type CollaborateRow } from "@/lib/collaborate";
import { listAllCopyRequests, setCopyClosed, setReviewClosed } from "@/lib/registry/actions";
import { sharedRead } from "@/lib/shared-read";
import { useFeedback } from "@/lib/use-feedback";

/** Every copy request in the studio, read once for the page (the sidebar's badge and the Collaborate page), and again when one changes here. */
const copyRequests = sharedRead(listAllCopyRequests, {
  listen: (again) => {
    window.addEventListener(COPY_CHANGED, again);
    return () => window.removeEventListener(COPY_CHANGED, again);
  },
});

/** Every request of both kinds for the Collaborate page, read when it opens and whenever the window is come back to (somebody has probably answered). */
export function useCollaborate() {
  const { reviews, problem: reviewProblem, reload: reloadReviews } = useFeedback();
  const { value: copies, problem: copyProblem, reload: loadCopies } = copyRequests.use();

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
