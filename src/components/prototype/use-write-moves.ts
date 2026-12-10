"use client";

import { useEffect, useRef, useState } from "react";

import type { EditSession } from "@/components/prototype/use-edit-session";
import { announceWrite } from "@/components/prototype/use-written";
import { useStudioActions } from "@/lib/data/studio-store";
import { saveLiveEdits } from "@/lib/registry/actions";
import { useLanguage } from "@/lib/use-language";
import { trace } from "@/lib/trace";

/**
 * Writes an element's move into the project's code a moment after it is dropped, on the canvas, where the edit bar (which saves everything else by itself on a
 * live version) isn't. Moves are sent, and so is how an element of a component made on the canvas looks (it is code from the moment it is made: its fill, size,
 * spacing); other changes on the canvas stay previews. What is written is let go of; what can't be written goes back, with the reason.
 */
const WRITE_MS = 500;
/** A look written into a component's code is drawn by its copy once the copy is read again from the file (see `followMade`): the preview is kept until then, or it would flick back. */
const HANDOVER_MS = 1500;

const written = (edit: EditSession["edits"][number]) => edit.kind === "move" || (edit.kind === "style" && !!edit.loc && !!edit.page?.startsWith("fork:"));

export function useWriteMoves(session: EditSession, slug: string | undefined, enabled: boolean) {
  const { notify } = useStudioActions();
  const language = useLanguage();
  const moves = session.edits.filter(written);
  const wanted = JSON.stringify(moves);
  const writing = useRef(false);
  // What was last sent, so the same is not sent again while its preview waits to be let go of; and the session as it is now, for that letting go.
  const sentLast = useRef("");
  const sessionNow = useRef(session);
  useEffect(() => {
    sessionNow.current = session;
  });
  // Counted up when a write ends, so moves dropped while it was going are looked at again.
  const [rounds, setRounds] = useState(0);

  useEffect(() => {
    if (!enabled || !slug || !moves.length || writing.current || wanted === sentLast.current) return undefined;
    const timer = window.setTimeout(async () => {
      writing.current = true;
      sentLast.current = wanted;
      const form = new FormData();
      form.set("slug", slug);
      form.set("lang", language);
      form.set("edits", wanted);
      const began = performance.now();
      trace("write start", { edits: moves.length });
      const result = await saveLiveEdits(form);
      const done = result.ok ? result.value : null;
      trace("write done", { ms: Math.round(performance.now() - began), saved: done?.saved.length ?? 0, left: done?.left.map((item) => item.why) ?? null, error: result.ok ? null : result.error });
      const moved = moves.filter((edit) => edit.kind === "move");
      if (done?.saved.length) announceWrite(slug);
      if (moved.length) session.finishMoves(!!done && moved.every((edit) => done.saved.includes(edit.selector)));
      for (const edit of moved) session.reset(edit.selector, edit.page ?? null, "move");
      // A look that was written is let go of once the copy shows it; one that couldn't be is put back now, as the code doesn't have it.
      const looks = moves.filter((edit) => edit.kind === "style");
      const sent = JSON.stringify(looks);
      for (const edit of looks) if (!done?.saved.includes(edit.selector)) session.reset(edit.selector, edit.page ?? null, "style");
      if (looks.some((edit) => done?.saved.includes(edit.selector)))
        window.setTimeout(() => {
          // Changed again meanwhile: that is the next write's, and stays.
          const now = sessionNow.current.edits.filter((edit) => edit.kind === "style" && looks.some((one) => one.selector === edit.selector && one.page === edit.page));
          if (JSON.stringify(now) !== sent) return;
          for (const edit of looks) if (done?.saved.includes(edit.selector)) sessionNow.current.reset(edit.selector, edit.page ?? null, "style");
        }, HANDOVER_MS);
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
