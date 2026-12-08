"use client";

import { useParams } from "next/navigation";
import { useState } from "react";

import { CopyCards } from "@/components/prototype/copy-cards";
import { SendCopyDialog } from "@/components/prototype/send-copy-dialog";
import { useCopyRequests } from "@/components/prototype/use-copy-requests";
import { Button } from "@/components/ui/button";
import { useStudioData } from "@/lib/data/studio-store";

/** One prototype's copy requests, newest first: which lines, of whom, and when each person was sent it, opened it and handed words in. */
export function CopyView() {
  const { slug } = useParams<{ slug: string }>();
  const { prototypes } = useStudioData();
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
        <CopyCards slug={slug} requests={requests} />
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
