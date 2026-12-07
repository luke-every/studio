"use client";

import { useEffect, useState } from "react";

import { flowSchema, type Flow } from "@/lib/flow";

/**
 * The flow a version of a prototype describes, if its `studio.json` has one.
 * Null while loading, and for the many prototypes that are a single screen. A version running on its dev server (`live`, with its prototype's `slug`) is
 * listened to, as its controls are: when the studio's watcher (`/api/controls`) says the file changed, the flow is read again, so a screen added while
 * working shows up on the canvas with nothing reloaded.
 */
export function usePrototypeFlow(base: string | undefined, live?: { slug: string }) {
  const [loaded, setLoaded] = useState<{ base: string; flow: Flow | null } | null>(null);
  const slug = live?.slug;

  useEffect(() => {
    if (!base) return;
    let current = true;
    let last: string | null = null;

    const read = () =>
      fetch(`${base}/studio.json`, { cache: "no-store" })
        .then((response) => (response.ok ? response.json() : null))
        .catch(() => null)
        .then((json) => {
          const parsed = flowSchema.safeParse(json);
          const flow = parsed.success ? parsed.data.flow : null;
          // What is drawn changes only when the flow does.
          const text = JSON.stringify(flow);
          if (!current || text === last) return;
          last = text;
          setLoaded({ base, flow });
        });

    void read();
    const changes = slug ? new EventSource(`/api/controls?slug=${encodeURIComponent(slug)}`) : null;
    if (changes) {
      changes.onmessage = () => void read();
      // A stream that comes back after a gap may have missed a change.
      changes.onopen = () => void read();
    }
    return () => {
      current = false;
      changes?.close();
    };
  }, [base, slug]);

  return loaded && loaded.base === base ? loaded.flow : null;
}
