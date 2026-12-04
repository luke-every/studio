"use client";

import { useState } from "react";
import { createPortal } from "react-dom";

import { MotionPopover } from "@/components/motion";
import { PencilIcon, PlusIcon, ReviewIcon } from "@/components/shell/nav-icons";
import { UserAvatar } from "@/components/shell/user-avatar";
import { IconButton } from "@/components/ui/button";
import type { Prototype } from "@/lib/registry/types";
import { dueLabel, pastDue } from "@/lib/reviews";

import { CopyReviewModal } from "./copy-review-modal";
import { RequestReviewDialog } from "./request-review-dialog";
import { RequestsModal, type RequestKind } from "./requests-modal";
import { useReviews } from "./review-list";
import { SendCopyDialog } from "./send-copy-dialog";
import { useCopyRequests } from "./use-copy-requests";
import { ReviewState } from "./review-state";
import { useReviewChoices } from "./use-review-choices";

/** How many requests the menu lists before the rest are behind See all. */
const SHOWN = 5;

const rowClass = "flex w-full items-center gap-2.5 rounded-[var(--r-control)] px-2.5 py-1.5 text-left text-14 text-foreground hover:bg-menu-hover";

/**
 * The Ask control beside Share: what to ask somebody for (a review, or copy), and the latest requests of both kinds for this prototype, newest
 * first, each with how many are in and where each person is. On hover (a tap on a touch screen). Past five, the rest are on the Collaborate page.
 */
export function AskMenu({ prototype, version }: { prototype: Prototype; version: string }) {
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<RequestKind | null>(null);
  // The requests of this prototype, in full, and which kind they open on.
  const [requestsOpen, setRequestsOpen] = useState<RequestKind | null>(null);
  // A copy request with words handed in opens on those words, to read.
  const [reading, setReading] = useState<string | null>(null);
  const { reviews } = useReviews(prototype.slug, { active: open });
  const { requests: copies } = useCopyRequests(prototype.slug, open);
  // What the version offers to look at is read now, so the request dialog opens straight onto the right step instead of working it out in front of you.
  const pushed = prototype.versions.filter((one) => !one.live && !one.blank);
  useReviewChoices((pushed.find((one) => one.version === version) ?? pushed[0])?.url, prototype.name);
  const [wasOpen, setWasOpen] = useState(false);
  if (open) !wasOpen && setWasOpen(true);

  const choose = (next: RequestKind) => {
    setOpen(false);
    setDialog(next);
  };
  const see = (next: RequestKind) => {
    setOpen(false);
    setRequestsOpen(next);
  };

  // Both kinds in one list, newest first.
  const items =
    reviews && copies
      ? [
          ...reviews.map((review) => ({ kind: "review" as const, at: review.at, review })),
          ...copies.map((request) => ({ kind: "copy" as const, at: request.at, request })),
        ].sort((a, b) => b.at.localeCompare(a.at))
      : null;

  return (
    <>
      <MotionPopover
        open={open}
        onClose={() => setOpen(false)}
        onOpen={() => setOpen(true)}
        className="max-h-[min(32rem,70dvh)] w-80 overflow-y-auto"
        trigger={
          <IconButton label="Ask" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((now) => !now)}>
            <ReviewIcon />
          </IconButton>
        }
      >
        <div role="menu" className="flex flex-col">
          <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => choose("review")} className={`${rowClass} font-medium`}>
            <PlusIcon />
            Request review
          </button>
          <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => choose("copy")} className={`${rowClass} font-medium`}>
            <PencilIcon />
            Send for copy
          </button>
          {items === null ? (
            wasOpen ? <p className="px-2.5 py-1.5 text-12 text-foreground-muted">Loading</p> : null
          ) : items.length ? (
            <>
              <div role="separator" className="my-1 h-px bg-border" />
              {items.slice(0, SHOWN).map((item, index) => {
                const people =
                  item.kind === "review"
                    ? item.review.reviewers.map((person) => ({ name: person.name, state: person }))
                    : item.request.writers.map((writer) => ({ name: writer.name, state: { name: writer.name, openedAt: writer.openedAt, doneAt: writer.submittedAt } }));
                const done = item.kind === "review" ? item.review.reviewers.filter((one) => one.doneAt).length : item.request.writers.filter((one) => one.stage === "submitted").length;
                const version = item.kind === "review" ? item.review.version : item.request.version;
                const due = item.kind === "review" ? item.review.due : undefined;
                const overdue = !!due && pastDue(due, item.kind === "review" ? item.review.dueBy : undefined) && done < people.length;
                return (
                  <div key={`${item.kind}:${item.kind === "review" ? item.review.id : item.request.id}`} role="group" aria-label={`${item.kind === "review" ? "Review" : "Copy"} ${version}`}>
                    {index ? <div role="separator" className="my-1 h-px bg-border" /> : null}
                    <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => (item.kind === "copy" && done ? (setOpen(false), setReading(item.request.version)) : see(item.kind))} className={`${rowClass} !flex-col !items-stretch !gap-1`}>
                      {/* Who first, each with where they have got to; the kind, version and count are the quiet line over them. */}
                      <span className="flex items-center justify-between gap-3 text-12 text-foreground-muted">
                        <span>
                          {item.kind === "review" ? "Review" : "Copy"} · {version} · {done} of {people.length} in
                        </span>
                        {due ? <span className={overdue ? "text-tone-exception" : ""}>{overdue ? "Overdue · " : ""}{dueLabel(due, item.kind === "review" ? item.review.dueBy : undefined)}</span> : null}
                      </span>
                      {people.map((person) => (
                        <span key={person.name} className="flex items-center justify-between gap-3 py-0.5">
                          <span className="flex min-w-0 items-center gap-2">
                            <UserAvatar name={person.name} className="size-6" />
                            <span className="truncate">{person.name}</span>
                          </span>
                          <ReviewState person={person.state} />
                        </span>
                      ))}
                    </button>
                  </div>
                );
              })}
              {items.length > SHOWN ? (
                <button type="button" role="menuitem" aria-haspopup="dialog" onClick={() => see(items[0].kind)} className={`${rowClass} text-foreground-muted`}>
                  See all {items.length}
                </button>
              ) : null}
            </>
          ) : null}
        </div>
      </MotionPopover>

      {/* Drawn on the body: inside the bar they would sit in the frame's own stacking, under its resize handle. */}
      {dialog === "review" ? createPortal(<RequestReviewDialog prototype={prototype} version={version} onDone={() => setRequestsOpen("review")} onClose={() => setDialog(null)} />, document.body) : null}
      {dialog === "copy" ? createPortal(<SendCopyDialog slug={prototype.slug} name={prototype.name} onDone={() => setRequestsOpen("copy")} onClose={() => setDialog(null)} />, document.body) : null}
      {reading ? createPortal(<CopyReviewModal slug={prototype.slug} version={reading} onClose={() => setReading(null)} />, document.body) : null}
      {requestsOpen ? createPortal(<RequestsModal slug={prototype.slug} start={requestsOpen} onAsk={(kind) => (setRequestsOpen(null), setDialog(kind))} onClose={() => setRequestsOpen(null)} />, document.body) : null}
    </>
  );
}
