"use client";

import { reviewChanges } from "@/lib/registry/actions";
import { sharedRead } from "@/lib/shared-read";
import type { FeedbackReview } from "@/lib/reviews";

/**
 * The studio's review requests for the Feedback page, kept in this browser. The first visit reads them all; after that the
 * page shows what it has at once and asks only for what changed since it last looked (see `feedbackSince`), merging those in.
 * Per-person state, so it stays on the client. A request that has since been deleted from the store stays here until the
 * browser's copy is cleared; the page hides it when its prototype is gone.
 */
const KEY = "studio.feedback";
type Saved = { cursor: string; reviews: FeedbackReview[] };

let saved: Saved | null = null;

function read(): Saved | null {
  if (saved) return saved;
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) saved = JSON.parse(raw) as Saved;
  } catch {}
  return saved;
}

function write(next: Saved) {
  saved = next;
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {
    // Full or blocked: it is still kept for this visit.
  }
}

/** Asks only for what changed since this browser last looked, and merges it into what it has. Shared by every part of the page that shows the requests. */
const requests = sharedRead<FeedbackReview[]>(
  async () => {
    const have = read();
    const result = await reviewChanges(have?.cursor);
    if (!result.ok) return result;
    const { full, cursor, reviews: got } = result.value;
    const byId = new Map((full || !have ? [] : have.reviews).map((review) => [review.id, review]));
    for (const review of got) byId.set(review.id, review);
    const next = { cursor, reviews: [...byId.values()].sort((a, b) => b.at.localeCompare(a.at)) };
    write(next);
    return { ok: true, value: next.reviews };
  },
  // What is kept shows first; then a look for what is new, on opening and whenever the window is come back to (somebody has probably finished).
  { initial: () => read()?.reviews ?? null },
);

export function useFeedback() {
  const { value: reviews, problem, reload } = requests.use();
  return { reviews, problem, reload };
}
