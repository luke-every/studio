import type { CopyRequestView } from "@/lib/copy-requests";
import { pastDue, type FeedbackReview } from "@/lib/reviews";

/**
 * A request of either kind, as the Collaborate page lists it: what was asked of whom and where each person has got to. A review and a copy request
 * are the same thing to look at (somebody was asked, they open it, they hand something in, and the person who asked puts it away), so they share one row.
 */
export type CollaborateRow = {
  kind: "review" | "copy";
  id: string;
  slug: string;
  version: string;
  by: string;
  at: string;
  closedAt?: string;
  people: { name: string; stage: "sent" | "opened" | "submitted" }[];
  /** Asked by a day that has gone by, with somebody still to answer. */
  overdue: boolean;
  /** Where the answers are looked at. */
  href: string;
  /** Copy only: the lines handed in that nobody has taken yet. */
  waiting?: number;
  /** Copy only: the languages a request for translations asked for. */
  languages?: string[];
};

export function fromReview(review: FeedbackReview): CollaborateRow {
  const people = review.reviewers.map((one) => ({ name: one.name, stage: one.doneAt ? ("submitted" as const) : one.openedAt ? ("opened" as const) : ("sent" as const) }));
  return {
    kind: "review",
    id: review.id,
    slug: review.slug,
    version: review.version,
    by: review.by,
    at: review.at,
    closedAt: review.closedAt,
    people,
    overdue: !!review.due && pastDue(review.due, review.dueBy) && people.some((one) => one.stage !== "submitted"),
    href: `/prototypes/${review.slug}?v=${review.version}&comments=1`,
  };
}

export function fromCopy(request: CopyRequestView & { slug: string }): CollaborateRow {
  return {
    kind: "copy",
    id: request.id,
    slug: request.slug,
    version: request.version,
    by: request.by,
    at: request.at,
    closedAt: request.closedAt,
    languages: request.languages,
    people: request.writers.map((one) => ({ name: one.name, stage: one.stage })),
    overdue: false,
    href: `/prototypes/${request.slug}/copy`,
    waiting: request.waiting,
  };
}

/** What needs the person who asked: something handed in and not yet put away, then what is out with others, then what is done with. Newest first in each. */
export function groupRows(rows: CollaborateRow[]) {
  const newest = [...rows].sort((a, b) => b.at.localeCompare(a.at));
  return {
    ready: newest.filter((row) => !row.closedAt && row.people.some((one) => one.stage === "submitted")),
    waiting: newest.filter((row) => !row.closedAt && !row.people.some((one) => one.stage === "submitted")),
    closed: newest.filter((row) => row.closedAt),
  };
}
