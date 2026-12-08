"use client";

import { useEffect, useMemo, useRef } from "react";

import { ownText } from "@/lib/content";
import { placer, type Place } from "@/lib/content-find";
import { painter } from "@/lib/edit-part";
import type { Edit } from "@/lib/edits";

import { here, watchBodies, type ContentUi, type Known } from "./content-layer";
import { paintFrames } from "./frame-page";

/** A screen of the canvas as the writing layer can reach it: its live frame, or the static copy it is drawn as (a document the words can be painted in). */
export type CanvasScreen = { id: string; frame: HTMLIFrameElement | null; scope: Document | null };

/**
 * Content mode on the canvas: the wording the writer has suggested is drawn into every screen where its line is showing (as `ContentLayer` does for the
 * one page), live frames and copies alike, and put back when the mode is left. Only drawn; the version's files are never changed. `screens` is asked
 * afresh each time, since screens come and go; each is checked line by line (see `here`), so another screen of a flow with other words in the same place
 * is never painted over.
 */
export function useContentOnScreens(content: Pick<ContentUi, "lines" | "show" | "by"> | null, screens: () => CanvasScreen[]) {
  const draw = useRef(painter());
  const known = useRef<Known>(new WeakMap());
  // Where lines written in the document were last found on each screen, by their number in the copy file.
  const found = useRef(new Map<string, Map<number, Place>>());
  const asking = useRef(screens);
  useEffect(() => {
    asking.current = screens;
  });

  const lines = content?.lines;
  const show = content?.show ?? false;
  const by = content?.by ?? "";
  // Only words that differ from the page's: an option left empty, or typed back to what it says, is no change.
  const drawn = useMemo(() => {
    if (!lines || !show) return [];
    return lines.filter((line) => line.options.some((option) => option.by === by && option.text.trim() && option.text.trim() !== line.was.trim()) && ownText(line, by) !== null);
  }, [lines, show, by]);

  useEffect(() => {
    if (!content) return undefined;
    const brush = draw.current;
    const touched = new Set<Document>();
    const edits = (screen: CanvasScreen, doc: Document | null): Edit[] => {
      const cache = found.current.get(screen.id) ?? found.current.set(screen.id, new Map()).get(screen.id)!;
      const at = placer(doc, drawn, cache);
      return drawn.flatMap((line) => {
        const place = at(line);
        if (!place || (doc && !here(doc, { ...line, ...place }, known.current))) return [];
        return [{ kind: "text" as const, selector: place.selector, text: ownText(line, by)!, node: place.node }];
      });
    };
    const docOf = (screen: CanvasScreen) => screen.scope ?? screen.frame?.contentDocument ?? null;
    const paint = (screen: CanvasScreen, doc: Document, restore: boolean) => {
      touched.add(doc);
      // Put back first, so each element has its tag again to be recognised by.
      if (restore) brush.paint([doc], []);
      brush.keep([doc], edits(screen, doc));
    };
    const run = (restore: boolean) => {
      for (const screen of asking.current()) {
        const doc = docOf(screen);
        if (!doc) {
          // A page on another address can't be looked into: it is sent the list and draws it itself.
          if (restore && screen.frame) paintFrames([screen.frame], edits(screen, null), brush);
          continue;
        }
        if (doc.body) paint(screen, doc, restore);
      }
    };
    run(true);
    const timer = window.setInterval(() => document.hidden || run(false), 500);
    // A screen that is made new (the selected one becoming the live page, the one let go of becoming a copy again) or that draws itself again has its words put back at
    // once: otherwise the original is seen for the moment before the next look.
    const stop = watchBodies(
      () => asking.current().flatMap((screen) => docOf(screen) ?? []),
      (doc) => {
        const screen = asking.current().find((one) => docOf(one) === doc);
        if (screen) paint(screen, doc, false);
      },
    );
    return () => {
      window.clearInterval(timer);
      stop();
      // Leaving Content mode puts the pages' own words back.
      brush.paint([...touched], []);
      for (const screen of asking.current()) if (screen.frame && !screen.frame.contentDocument) paintFrames([screen.frame], [], brush);
    };
    // `content` itself changes with every keystroke elsewhere; what draws again is the set of words, and whether the mode is on.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [content === null, drawn, by]);
}
