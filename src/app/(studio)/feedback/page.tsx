"use client";

import Link from "next/link";
import { PageFrame } from "@/components/shell/page-frame";
import { UserAvatar } from "@/components/shell/user-avatar";
import { Stamp } from "@/components/ui/stamp";
import { useStudio } from "@/lib/data/studio-store";
import { pastDue, VERDICTS, type FeedbackReview } from "@/lib/reviews";
import { useFeedback } from "@/lib/use-feedback";

/** Where one person has got to with one request. Colour is the signal: done is green, late is red, the rest is quiet. */
function status(review: FeedbackReview, person: FeedbackReview["reviewers"][number]) {
  if (person.doneAt) return { label: person.verdict ? VERDICTS[person.verdict] : "Submitted", at: person.doneAt, dot: "bg-success" };
  if (review.due && pastDue(review.due, review.dueBy)) return { label: "Overdue", at: person.openedAt ?? review.at, dot: "bg-destructive" };
  if (person.openedAt) return { label: "Opened", at: person.openedAt, dot: "bg-border-strong" };
  return { label: "Sent", at: review.at, dot: "bg-border-strong" };
}

const columns = "lg:grid lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)_minmax(0,1.4fr)_minmax(0,1.2fr)_4rem_minmax(0,1fr)] lg:items-center lg:gap-4";

/** The studio's feedback: every review that has been asked for, one row per person asked, newest request first. */
export default function FeedbackPage() {
  const { prototypes, teams, projects } = useStudio();
  const { reviews: requests, problem } = useFeedback();

  // A request on a prototype that has since gone is left out.
  const rows = (requests ?? []).filter((review) => prototypes.some((one) => one.slug === review.slug)).flatMap((review) => review.reviewers.map((person) => ({ review, person })));

  return (
    <PageFrame title="Feedback">
      {problem ? (
        <p role="alert" className="text-sm text-destructive">
          {problem}
        </p>
      ) : requests === null ? (
        <p className="text-sm text-foreground-muted">Loading</p>
      ) : rows.length === 0 ? (
        <p className="text-sm text-foreground-muted">No reviews asked for yet. Request one from a prototype and each answer shows up here.</p>
      ) : (
        <div className="flex flex-col">
          <div className={`${columns} hidden border-b border-border pb-2 text-xs text-foreground-subtle`}>
            <span>Who</span>
            <span>Status</span>
            <span>Prototype</span>
            <span>Project</span>
            <span>Version</span>
            <span>Asked</span>
          </div>
          <ul className="flex flex-col divide-y divide-border">
            {rows.map(({ review, person }) => {
              const prototype = prototypes.find((one) => one.slug === review.slug);
              const team = teams.find((one) => one.slug === prototype?.teamSlug);
              const project = projects.find((one) => one.teamSlug === prototype?.teamSlug && one.slug === prototype?.projectSlug);
              const state = status(review, person);
              return (
                <li key={`${review.id}:${person.name}`}>
                  <Link
                    href={`/prototypes/${review.slug}?v=${review.version}&comments=1`}
                    className={`${columns} flex flex-col gap-1 rounded-[var(--r-control)] py-3 text-sm hover:bg-surface-hover lg:px-2`}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar name={person.name} className="size-6" />
                      <span className="truncate text-foreground">{person.name}</span>
                    </span>
                    <span className="flex min-w-0 items-center gap-2 text-foreground-muted">
                      <span aria-hidden className={`size-2 shrink-0 rounded-full ${state.dot}`} />
                      <span className="truncate">
                        {state.label} · <Stamp iso={state.at} relative />
                      </span>
                    </span>
                    <span className="truncate text-foreground">{prototype?.name ?? review.slug}</span>
                    <span className="truncate text-foreground-muted">{[team?.name, project?.name].filter(Boolean).join(" · ")}</span>
                    <span className="text-foreground-muted">{review.version}</span>
                    <span className="truncate text-foreground-muted">
                      {review.by} · <Stamp iso={review.at} relative />
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </PageFrame>
  );
}
