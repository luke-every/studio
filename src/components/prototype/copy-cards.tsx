"use client";

import { Chip } from "@/components/ui/chip";
import { Stamp } from "@/components/ui/stamp";
import type { CopyRequestView } from "@/lib/copy-requests";

import { useUser } from "@/lib/use-user";

import { RequestCard } from "./request-card";
import { RequestLinkButton } from "./request-link-button";
import { ReviewState } from "./review-state";

/** Each copy request in full: which lines, of whom, and when each person was sent it, opened it and handed words in. */
export function CopyCards({ slug, requests }: { slug: string; requests: CopyRequestView[] }) {
  const { name: me } = useUser();
  return (
    <ul className="flex flex-col gap-4">
      {requests.map((request) => {
        const submitted = request.writers.filter((one) => one.stage === "submitted").length;
        return (
          <RequestCard
            key={request.id}
            // Once something is in, what is left to look at is what matters.
            flag={request.waiting ? <Chip tone="match">{request.waiting} to review</Chip> : undefined}
            meta={
              <>
                {request.version}
                {request.writers.length > 1 ? ` · ${submitted} of ${request.writers.length} in` : ""} · {request.lineCount} {request.lineCount === 1 ? "line" : "lines"} · <Stamp iso={request.at} relative />
                {request.by !== me ? ` · ${request.by}` : ""}
              </>
            }
            message={request.message}
            people={request.writers.map((writer) => {
              const at = writer.submittedAt ?? writer.openedAt;
              return {
                name: writer.name,
                state: <ReviewState person={{ name: writer.name, openedAt: writer.openedAt, doneAt: writer.submittedAt }} />,
                when: at ? <Stamp iso={at} relative /> : undefined,
                action: <RequestLinkButton kind="copy" slug={slug} id={request.id} name={writer.name} />,
                detail: writer.stage === "submitted" ? <p className="text-12 text-foreground-muted">{writer.lines} {writer.lines === 1 ? "line" : "lines"} handed in</p> : undefined,
              };
            })}
          />
        );
      })}
    </ul>
  );
}
