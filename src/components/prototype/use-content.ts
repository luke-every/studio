"use client";

import { useCallback, useEffect, useRef, useState } from "react";

import { applyContent, reversal, type ContentLine, type ContentOp } from "@/lib/content";
import { changeContent, changeSharedContent, listContent, listSharedContent } from "@/lib/registry/actions";

/**
 * A version's suggested wording, for someone with its share link (see `src/lib/content.ts`). A change shows at once and is kept in the
 * order it was made; what the server says it holds then replaces what is shown, unless more changes are on their way. Read again every
 * so often while it is on, so what others suggest turns up. Nothing is asked until `on`.
 *
 * Words suggested can be taken back and put again (`undo`, `redo`): each suggestion is kept with the change that reverses it, so only this person's own
 * words are ever changed, and what others suggested meanwhile is left alone.
 */
const EVERY = 15_000;

type Result = { ok: true; value: ContentLine[] } | { ok: false; error: string };
/** Where a version's content is read and changed: by a share link's token, or inside the studio by the prototype and its version. */
export type ContentApi = { list: () => Promise<Result>; change: (op: ContentOp, by: string) => Promise<Result> };
export const sharedContent = (token: string, language = "en"): ContentApi => ({ list: () => listSharedContent(token, language), change: (op, by) => changeSharedContent(token, op, by, language) });
export const studioContent = (slug: string, version: string): ContentApi => ({ list: () => listContent(slug, version), change: (op, by) => changeContent(slug, version, op, by) });

type Step = { back: ContentOp; again: ContentOp };

export function useContent(api: ContentApi, by: string, on: boolean) {
  const [lines, setLines] = useState<ContentLine[]>([]);
  const [error, setError] = useState<string | null>(null);
  const pending = useRef(0);
  // Counts every change made and kept: a read that began before the latest of them is out of date, and never replaces what the writer has typed since.
  const stamp = useRef(0);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  // What is shown, as of the last change made or read: what a change is weighed against to find what reverses it.
  const shown = useRef<ContentLine[]>([]);
  const past = useRef<Step[]>([]);
  const future = useRef<Step[]>([]);

  const load = useCallback(async () => {
    const began = stamp.current;
    const result = await api.list().catch(() => null);
    if (pending.current || stamp.current !== began) return;
    if (result?.ok) {
      shown.current = result.value;
      setLines(result.value);
    } else if (result) setError(result.error);
  }, [api]);

  useEffect(() => {
    if (!on) return undefined;
    // Another language is another set of words: what was shown, and what could be undone, are of the one before.
    shown.current = [];
    past.current = [];
    future.current = [];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what is kept can only be read once the page is there
    setLines([]);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what is kept can only be read once the page is there
    void load();
    const timer = window.setInterval(() => document.visibilityState === "visible" && void load(), EVERY);
    return () => window.clearInterval(timer);
  }, [on, load]);

  /** Shows a change at once and has it kept, in order. Says what went wrong once it has been tried, or null when it was kept. */
  const send = useCallback(
    (op: ContentOp): Promise<string | null> => {
      setError(null);
      shown.current = applyContent(shown.current, op, by, new Date().toISOString());
      setLines(shown.current);
      pending.current += 1;
      stamp.current += 1;
      const done = chain.current.then(async () => {
        const result = await api.change(op, by).catch(() => null);
        pending.current -= 1;
        stamp.current += 1;
        if (result?.ok) {
          if (!pending.current) {
            shown.current = result.value;
            setLines(result.value);
          }
        } else {
          // What was typed stays on screen: reading again would put the old words back over it.
          const problem = result ? result.error : "That didn't save. Check your connection and try again.";
          setError(problem);
          return problem;
        }
        return null;
      });
      chain.current = done;
      return done;
    },
    [api, by],
  );

  const change = useCallback(
    (op: ContentOp) => {
      const back = reversal(shown.current, op, by);
      if (back) {
        past.current.push({ back, again: op });
        // A new change ends the way forward, as in any editor.
        future.current = [];
      }
      return send(op);
    },
    [send, by],
  );

  const undo = useCallback(() => {
    const step = past.current.pop();
    if (!step) return false;
    future.current.push(step);
    send(step.back);
    return true;
  }, [send]);

  const redo = useCallback(() => {
    const step = future.current.pop();
    if (!step) return false;
    past.current.push(step);
    send(step.again);
    return true;
  }, [send]);

  /** Hands in what has been written, and says what went wrong once it has been tried, or null when it was kept. */
  const submit = useCallback(() => change({ kind: "submit" }), [change]);

  return { lines, error, change, undo, redo, submit };
}
