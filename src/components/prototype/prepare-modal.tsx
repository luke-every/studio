"use client";

import { useCallback, useEffect, useState } from "react";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import type { Components } from "@/lib/registry/components";

type Done = Components & { at: string };

/**
 * Prepare for dev: works out the components the prototype adds or extends, writes what the pushed site needs to draw each one alone, and keeps the answer in the prototype's
 * folder. It is the designer's to run, once the components are as they should be; a push takes what it made along when it is there, and does nothing about it when it isn't.
 */
export function PrepareModal({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [done, setDone] = useState<Done | null>(null);
  const [problem, setProblem] = useState<string | null>(null);

  const ask = useCallback(() => {
    fetch(`/api/components?slug=${encodeURIComponent(slug)}&prepare`, { method: "POST" })
      .then((response) => response.json())
      .then((body: { ok?: boolean; error?: string; components?: Done }) => (body.ok && body.components ? setDone(body.components) : setProblem(body.error ?? "It didn't work. Try again.")))
      .catch(() => setProblem("The studio didn't answer. Try again."));
  }, [slug]);

  // Run once when it opens; a retry starts again from nothing.
  useEffect(() => {
    ask();
  }, [ask]);
  const retry = () => {
    setProblem(null);
    setDone(null);
    ask();
  };

  return (
    <MotionModal open onClose={onClose} label="Prepare for dev" className="!flex !h-[28rem] !max-w-[28rem] !flex-col !overflow-hidden !p-0">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border pl-6 pr-3">
        <h2 className="text-14 font-medium text-foreground">Prepare for dev</h2>
        <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
        {problem ? (
          <>
            <p role="alert" className="text-12 text-destructive">{problem}</p>
            <Button variant="secondary" onClick={retry} className="self-start">Try again</Button>
          </>
        ) : !done ? (
          <p role="status" className="text-12 text-foreground-muted">Preparing components</p>
        ) : done.changed.length ? (
          <>
            <p className="text-12 font-medium text-foreground">{done.changed.length} {done.changed.length === 1 ? "component" : "components"} ready</p>
            <ul className="flex flex-col divide-y divide-divider">
              {done.changed.map((one) => (
                <li key={one.name} className="flex items-center justify-between gap-3 py-2 text-12">
                  <span className="truncate text-foreground">{one.name}</span>
                  <span className="shrink-0 rounded-[var(--r-sm)] border border-border px-1 text-11 text-foreground-subtle">{one.status === "new" ? "New" : "Extended"}</span>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-12 text-foreground-muted">No new or extended components.</p>
        )}
      </div>
    </MotionModal>
  );
}
