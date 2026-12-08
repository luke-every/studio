"use client";

import { notFound, useParams, useRouter } from "next/navigation";
import { startTransition, useEffect, useState } from "react";

import { PrototypeDetail } from "@/components/prototype/prototype-detail";
import { useStudioData } from "@/lib/data/studio-store";

/** How long a prototype that isn't in the snapshot yet is waited for (a new one is still being made), and how often the snapshot is fetched again. */
const WAIT_MS = 60_000;
const EVERY_MS = 1500;

/**
 * A prototype, looked up in the snapshot the layout already loaded — the
 * same way a team page is — so opening one costs no fetch of its own.
 * One that isn't there is probably being made: a skeleton shows while the
 * snapshot is fetched again, and only after a minute is it not found.
 */
export function PrototypeView() {
  const params = useParams<{ slug: string }>();
  const router = useRouter();
  const { prototypes } = useStudioData();
  const [gaveUp, setGaveUp] = useState(false);

  const prototype = prototypes.find((candidate) => candidate.slug === params.slug);

  useEffect(() => {
    if (prototype) return;
    const poll = window.setInterval(() => document.hidden || startTransition(() => router.refresh()), EVERY_MS);
    const stop = window.setTimeout(() => setGaveUp(true), WAIT_MS);
    return () => {
      window.clearInterval(poll);
      window.clearTimeout(stop);
    };
  }, [prototype, router]);

  if (!prototype) {
    if (gaveUp) notFound();
    return (
      <div role="status" aria-label="Opening the prototype" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-10">
        <span aria-hidden className="pulse-soft h-6 w-48 rounded-[var(--r-control)] bg-surface-hover" />
        <span aria-hidden className="pulse-soft h-[min(32rem,60dvh)] w-full rounded-[var(--r-lg)] bg-surface-hover" />
      </div>
    );
  }

  return <PrototypeDetail prototype={prototype} />;
}
