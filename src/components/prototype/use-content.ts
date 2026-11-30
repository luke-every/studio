"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { applyContent, type ContentLine, type ContentOp } from "@/lib/content";
import { changeContent, changeSharedContent, listContent, listSharedContent } from "@/lib/registry/actions";

/**
 * A version's suggested wording, for someone with its share link (see `src/lib/content.ts`). A change shows at once and is kept in the
 * order it was made; what the server says it holds then replaces what is shown, unless more changes are on their way. Read again every
 * so often while it is on, so what others suggest turns up. Nothing is asked until `on`.
 */
const EVERY = 15_000;

type Result = { ok: true; value: ContentLine[] } | { ok: false; error: string };
/** Where a version's content is read and changed: by a share link's token, or inside the studio by the prototype and its version. */
export type ContentApi = { list: () => Promise<Result>; change: (op: ContentOp, by: string) => Promise<Result> };
export const sharedContent = (token: string): ContentApi => ({ list: () => listSharedContent(token), change: (op, by) => changeSharedContent(token, op, by) });
export const studioContent = (slug: string, version: string): ContentApi => ({ list: () => listContent(slug, version), change: (op, by) => changeContent(slug, version, op, by) });

export function useContent(api: ContentApi, by: string, on: boolean) {
  const [lines, setLines] = useState<ContentLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(0);
  // Counts every change made and kept: a read that began before the latest of them is out of date, and never replaces what the writer has typed since.
  const stamp = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());

  const load = useCallback(async () => {
    const began = stamp.current;
    const result = await api.list().catch(() => null);
    if (pending.current || stamp.current !== began) return;
    if (result?.ok) setLines(result.value);
    else if (result) setError(result.error);
  }, [api]);

  useEffect(() => {
    if (!on) return undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what is kept can only be read once the page is there
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), EVERY);
    return () => window.clearInterval(timer);
  }, [on, load]);

  const change = useCallback(
    (op: ContentOp) => {
      setError(null);
      setLines((now) => applyContent(now, op, by, new Date().toISOString()));
      pending.current += 1;
      stamp.current += 1;
      chain.current = chain.current.then(async () => {
        const result = await api.change(op, by).catch(() => null);
        pending.current -= 1;
        stamp.current += 1;
        if (result?.ok) {
          if (!pending.current) setLines(result.value);
        } else {
          // What was typed stays on screen: reading again would put the old words back over it.
          setError(result ? result.error : "That didn't save. Check your connection and try again.");
        }
      });
    },
    [api, by],
  );

  return { lines, error, change };
}
