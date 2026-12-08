"use client";

import { useEffect, useRef, useState } from "react";

import type { EditSession } from "@/components/prototype/use-edit-session";
import { announceWrite } from "@/components/prototype/use-written";
import { useStudioActions } from "@/lib/data/studio-store";
import { saveLiveEdits } from "@/lib/registry/actions";
import { useLanguage } from "@/lib/use-language";

/**
 * Writes an element's move into the project's code a moment after it is dropped, on the canvas, where the edit bar (which saves everything else by itself on a
 * live version) isn't. Only moves are sent: other changes made on the canvas stay previews, as they were. What is written is let go of; a move that can't be
 * written goes back, with the reason.
 */
const WRITE_MS = 500;

export function useWriteMoves(session: EditSession, slug: string | undefined, enabled: boolean) {
  const { notify } = useStudioActions();
  const language = useLanguage();
  const moves = session.edits.filter((edit) => edit.kind === "move");
  const wanted = JSON.stringify(moves);
  const writing = useRef(false);
  // Counted up when a write ends, so moves dropped while it was going are looked at again.
  const [rounds, setRounds] = useState(0);

  useEffect(() => {
    if (!enabled || !slug || !moves.length || writing.current) return undefined;
    const timer = window.setTimeout(async () => {
      writing.current = true;
      const form = new FormData();
      form.set("slug", slug);
      form.set("lang", language);
      form.set("edits", wanted);
      const result = await saveLiveEdits(form);
      const done = result.ok ? result.value : null;
      const written = !!done && moves.every((edit) => done.saved.includes(edit.selector));
      if (done?.saved.length) announceWrite(slug);
      session.finishMoves(written);
      for (const edit of moves) session.reset(edit.selector, edit.page ?? null, "move");
      if (!result.ok) notify(result.error, true);
      else if (done && done.left.length) notify(done.left.slice(0, 2).map((item) => item.why).join(" "), true);
      writing.current = false;
      setRounds((now) => now + 1);
    }, WRITE_MS);
    return () => window.clearTimeout(timer);
    // `moves` is `wanted`; the session and notify are read as they are when the timer fires.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted, enabled, slug, language, rounds]);
}
