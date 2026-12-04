"use client";

import { useParams } from "next/navigation";
import { useState } from "react";

import { RequestLinkButton } from "@/components/prototype/request-link-button";
import { SendCopyDialog } from "@/components/prototype/send-copy-dialog";
import { useCopyRequests } from "@/components/prototype/use-copy-requests";
import { UserAvatar } from "@/components/shell/user-avatar";
import { Button } from "@/components/ui/button";
import { Stamp } from "@/components/ui/stamp";
import { STAGES } from "@/lib/copy-requests";
import { useStudio } from "@/lib/data/studio-store";

/** One prototype's copy requests, newest first: which lines, of whom, and when each person was sent it, opened it and handed words in. */
export function CopyView() {
  const { slug } = useParams<{ slug: string }>();
  const { prototypes } = useStudio();
  const prototype = prototypes.find((one) => one.slug === slug);
  const [asking, setAsking] = useState(false);
  const { requests, problem, reload } = useCopyRequests(slug);

  if (!prototype) return null;

  return (
    <div className="mx-auto flex w-full max-w-2xl flex-col gap-6 px-5 pb-12 pt-4">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-16 font-medium tracking-[var(--tracking-tight)]">Copy</h1>
        {requests?.length ? (
          <Button variant="primary" onClick={() => setAsking(true)}>
            Send for copy
          </Button>
        ) : null}
      </div>

      {problem ? (
        <p role="alert" className="text-12 text-destructive">
          {problem}
        </p>
      ) : requests === null ? (
        <p className="text-12 text-foreground-muted">Loading</p>
      ) : requests.length === 0 ? (
        <div className="flex flex-col items-start gap-3">
          <p className="text-12 text-foreground-muted">Send the pushed version to a writer, and see here when they open it and hand words in.</p>
          <Button variant="primary" onClick={() => setAsking(true)}>
            Send for copy
          </Button>
        </div>
      ) : (
        <ul className="flex flex-col gap-4">
          {requests.map((request) => {
            const submitted = request.writers.filter((one) => one.stage === "submitted").length;
            return (
              <li key={request.id} className="flex flex-col gap-3 rounded-[var(--r-md)] border border-border p-4">
                <div className="flex flex-col gap-0.5">
                  <div className="flex items-center justify-between gap-3 text-16">
                    <span className="font-medium">{request.version}</span>
                    <span className="text-12 text-foreground-muted">
                      {submitted} of {request.writers.length} in
                    </span>
                  </div>
                  <p className="text-12 text-foreground-muted">
                    Sent by {request.by} · <Stamp iso={request.at} relative /> · {request.lineCount} {request.lineCount === 1 ? "line" : "lines"}
                  </p>
                </div>
                {request.message ? <p className="whitespace-pre-wrap text-16">{request.message}</p> : null}
                <ul className="flex flex-col divide-y divide-border border-t border-border">
                  {request.writers.map((writer) => (
                    <li key={writer.name} className="flex items-center justify-between gap-3 py-2.5">
                      <span className="flex min-w-0 items-center gap-2.5">
                        <UserAvatar name={writer.name} className="size-6" />
                        <span className="truncate text-16">{writer.name}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-2 text-12 text-foreground-muted">
                        <span>
                        {STAGES[writer.stage]}
                        {writer.stage === "submitted" ? (
                          <>
                            {" · "}
                            {writer.lines} {writer.lines === 1 ? "line" : "lines"} · <Stamp iso={writer.submittedAt!} relative />
                          </>
                        ) : writer.stage === "opened" ? (
                          <>
                            {" · "}
                            <Stamp iso={writer.openedAt!} relative />
                          </>
                        ) : null}
                        </span>
                        <RequestLinkButton kind="copy" slug={slug} id={request.id} name={writer.name} />
                      </span>
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ul>
      )}

      {asking ? (
        <SendCopyDialog
          slug={slug}
          name={prototype.name}
          onClose={() => {
            setAsking(false);
            void reload();
          }}
        />
      ) : null}
    </div>
  );
}
