"use client";

import { useState } from "react";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";

import { CopyCards } from "./copy-cards";
import { ReviewCards, useReviews } from "./review-list";
import { useCopyRequests } from "./use-copy-requests";

export type RequestKind = "review" | "copy";

/**
 * A prototype's requests, in a modal as large as the flow viewer: its reviews and its copy requests as the two views of one switch, each request in full
 * with where every person has got to. Asking for another is a button in the header, which hands over to the dialog for it.
 */
export function RequestsModal({ slug, start, onAsk, onClose }: { slug: string; start: RequestKind; onAsk: (kind: RequestKind) => void; onClose: () => void }) {
  const [kind, setKind] = useState<RequestKind>(start);
  const { reviews, left, problem: reviewProblem } = useReviews(slug, { comments: true });
  const { requests, problem: copyProblem } = useCopyRequests(slug);
  const problem = kind === "review" ? reviewProblem : copyProblem;
  const list = kind === "review" ? reviews : requests;
  const ask = kind === "review" ? "Request review" : "Send for copy";

  return (
    <MotionModal open onClose={onClose} label="Requests" fill>
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border px-6">
        <h2 className="min-w-0 flex-1 text-14 font-medium text-foreground">Requests</h2>
        <div role="radiogroup" aria-label="Kind" className="flex shrink-0 items-center gap-px rounded-[var(--r-full)] bg-surface-inset p-0.5">
          {(["review", "copy"] as const).map((one) => (
            <button
              key={one}
              type="button"
              role="radio"
              aria-checked={kind === one}
              onClick={() => setKind(one)}
              className={`h-7 cursor-default rounded-[var(--r-full)] px-3 text-12 font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${kind === one ? "bg-surface-elevated text-foreground shadow-floating" : "text-foreground-muted hover:text-foreground"}`}
            >
              {one === "review" ? "Reviews" : "Copy"}
            </button>
          ))}
        </div>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          <Button variant="primary" onClick={() => onAsk(kind)}>
            {ask}
          </Button>
          <IconButton label="Close" variant="ghost" tooltipSide="below" onClick={onClose}>
            <CloseIcon className="size-4" />
          </IconButton>
        </div>
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-6">
        <div className="mx-auto w-full max-w-2xl">
          {problem ? (
            <p role="alert" className="text-12 text-destructive">
              {problem}
            </p>
          ) : list === null ? (
            <p className="text-12 text-foreground-muted">Loading</p>
          ) : list.length === 0 ? (
            <p className="text-12 text-foreground-muted">
              {kind === "review" ? "Ask someone to look at a version and answer by a date." : "Send the pushed version to a writer, and see here when they open it and hand words in."}
            </p>
          ) : kind === "review" ? (
            <ReviewCards slug={slug} reviews={reviews ?? []} left={left} />
          ) : (
            <CopyCards slug={slug} requests={requests ?? []} />
          )}
        </div>
      </div>
    </MotionModal>
  );
}
