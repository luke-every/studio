"use client";

import Link from "next/link";
import { useState } from "react";

import { PageFrame } from "@/components/shell/page-frame";
import { UserAvatar } from "@/components/shell/user-avatar";
import { CopyReviewModal } from "@/components/prototype/copy-review-modal";
import { IconButton } from "@/components/ui/button";
import { ConfirmPopover } from "@/components/ui/confirm-popover";
import { Stamp } from "@/components/ui/stamp";
import { CheckIcon, UndoIcon } from "@/components/shell/nav-icons";
import { groupRows, type CollaborateRow } from "@/lib/collaborate";
import { useStudioData } from "@/lib/data/studio-store";
import { useCollaborate } from "@/lib/use-collaborate";

const KIND = { review: "Review", copy: "Copy" } as const;

const columns = "lg:grid lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.4fr)] lg:items-center lg:gap-4";

/** Where a request has got to. Colour is the signal: something in is green, late is red, the rest is quiet. */
function status(row: CollaborateRow) {
  const submitted = row.people.filter((one) => one.stage === "submitted").length;
  // Copy: once what came back has all been taken, it has been reviewed.
  if (!row.closedAt && row.kind === "copy" && submitted) return { label: row.waiting ? `${row.waiting} to review` : "Reviewed", at: row.at, dot: row.waiting ? "bg-success" : "bg-border-strong" };
  if (row.closedAt) return { label: "Closed", at: row.closedAt, dot: "bg-border-strong" };
  if (submitted) return { label: `${submitted} of ${row.people.length} in`, at: row.at, dot: "bg-success" };
  if (row.overdue) return { label: "Overdue", at: row.at, dot: "bg-destructive" };
  if (row.people.some((one) => one.stage === "opened")) return { label: "Opened", at: row.at, dot: "bg-border-strong" };
  return { label: "Sent", at: row.at, dot: "bg-border-strong" };
}

/** Puts a request away. A copy request with lines still waiting asks first: it is never refused, only checked. */
function CloseButton({ row, onClose }: { row: CollaborateRow; onClose: () => void }) {
  const [asking, setAsking] = useState(false);
  const waiting = row.kind === "copy" ? (row.waiting ?? 0) : 0;
  return (
    <ConfirmPopover
      open={asking}
      onClose={() => setAsking(false)}
      message={`${waiting} ${waiting === 1 ? "line is" : "lines are"} still waiting to be taken. Close anyway?`}
      confirmLabel="Close"
      onConfirm={onClose}
      trigger={
        <IconButton variant="ghost" size="sm" label="Close" tooltipAlign="end" onClick={() => (waiting ? setAsking((now) => !now) : onClose())}>
          <CheckIcon className="size-3.5" />
        </IconButton>
      }
    />
  );
}

/**
 * Every request the studio has made, review or copy: what needs you first (something has come back), then what is out with others, then what is put away.
 * A request is put away by the person who asked, once they have read what came back.
 */
export default function CollaboratePage() {
  const { prototypes, teams, projects } = useStudioData();
  const { rows: all, problem, close, reload } = useCollaborate();
  const [failed, setFailed] = useState<string | null>(null);
  // The copy handed in, looked at in the dialog that takes it into the prototype's words: only where the prototype's files are (the dev machine).
  const [reviewing, setReviewing] = useState<CollaborateRow | null>(null);

  // A request on a prototype that has since gone is left out.
  const rows = all?.filter((row) => prototypes.some((one) => one.slug === row.slug)) ?? null;
  const groups = rows ? groupRows(rows) : null;

  const section = (title: string, list: CollaborateRow[]) =>
    list.length ? (
      <section key={title} aria-label={title} className="flex flex-col">
        <h2 className="pb-2 text-12 font-medium text-foreground">
          {title} <span className="font-normal text-foreground-subtle">{list.length}</span>
        </h2>
        <ul className="flex flex-col divide-y divide-border border-y border-border">
          {list.map((row) => {
            const prototype = prototypes.find((one) => one.slug === row.slug);
            const team = teams.find((one) => one.slug === prototype?.teamSlug);
            const project = projects.find((one) => one.teamSlug === prototype?.teamSlug && one.slug === prototype?.projectSlug);
            const state = status(row);
            const closed = !!row.closedAt;
            // Copy handed in opens to be read, and taken into the prototype where its files are (the dev machine).
            const reviewable = row.kind === "copy" && row.people.some((one) => one.stage === "submitted");
            return (
              <li key={`${row.kind}:${row.id}`} className="flex items-center gap-2">
                <Link
                  href={row.href}
                  onClick={(event) => {
                    if (!reviewable) return;
                    event.preventDefault();
                    setReviewing(row);
                  }}
                  className={`${columns} flex min-w-0 flex-1 flex-col gap-1 rounded-[var(--r-control)] py-3 text-12 hover:bg-surface-hover lg:px-2`}>
                  <span className="flex min-w-0 items-center gap-2.5">
                    <UserAvatar name={row.people[0].name} className="size-6" />
                    <span className="truncate text-foreground">
                      {row.people[0].name}
                      {row.people.length > 1 ? <span className="text-foreground-muted"> +{row.people.length - 1}</span> : null}
                    </span>
                  </span>
                  <span className="truncate text-foreground">
                    {KIND[row.kind]} <span className="text-foreground-muted">· {row.version}</span>
                  </span>
                  <span className="flex min-w-0 items-center gap-2 text-foreground-muted">
                    <span aria-hidden className={`size-2 shrink-0 rounded-full ${state.dot}`} />
                    <span className="truncate">
                      {state.label} · <Stamp iso={state.at} relative />
                    </span>
                  </span>
                  <span className="truncate text-foreground">{prototype?.name ?? row.slug}</span>
                  <span className="truncate text-foreground-muted">{[team?.name, project?.name].filter(Boolean).join(" · ")}</span>
                </Link>
                {closed ? (
                  <IconButton variant="ghost" size="sm" label="Reopen" tooltipAlign="end" onClick={async () => setFailed(await close(row, false))}>
                    <UndoIcon className="size-3.5" />
                  </IconButton>
                ) : (
                  <CloseButton row={row} onClose={async () => setFailed(await close(row, true))} />
                )}
              </li>
            );
          })}
        </ul>
      </section>
    ) : null;

  return (
    <PageFrame narrow title="Collaborate">
      {problem || failed ? (
        <p role="alert" className="pb-4 text-12 text-destructive">
          {problem ?? failed}
        </p>
      ) : null}
      {groups === null ? (
        problem ? null : <p className="text-12 text-foreground-muted">Loading</p>
      ) : rows!.length === 0 ? (
        <p className="text-12 text-foreground-muted">Nothing is out. Ask for a review or for copy from a prototype, and each answer shows up here.</p>
      ) : (
        <div className="flex flex-col gap-8">
          {section("Ready for you", groups.ready)}
          {section("Waiting on others", groups.waiting)}
          {section("Closed", groups.closed)}
        </div>
      )}
      {reviewing ? (
        <CopyReviewModal
          slug={reviewing.slug}
          version={reviewing.version}
          languages={reviewing.languages}
          onClose={() => {
            setReviewing(null);
            void reload();
          }}
        />
      ) : null}
    </PageFrame>
  );
}
