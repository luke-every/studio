"use client";

import { useEffect, useMemo, useRef } from "react";

import { controlsSchema, type Controls } from "@/lib/controls";
import { useVersionFile } from "@/lib/version-files";

/** The controls part of a studio.json's text, as text: the file also holds the flow, and only a change to the controls is a change here. */
function controlsPart(text: string | null) {
  if (!text) return "";
  try {
    return JSON.stringify((JSON.parse(text) as { controls?: unknown } | null)?.controls ?? null);
  } catch {
    // A file half written reads as none until the next change.
    return "";
  }
}

/**
 * The controls a version of a prototype offers, if it has a `studio.json`.
 * Null while loading, and for the many prototypes that offer none. A version running on its dev server (`live`, with its prototype's `slug`) is listened to: its agent
 * writes the file as it works, and it is read again when it has (see `version-files.ts`). What is drawn changes only when the controls do, so adding a screen
 * doesn't reload the prototype.
 */
export function usePrototypeControls(url: string | undefined, live?: { slug: string }, onChanged?: () => void) {
  const text = useVersionFile(url, "studio.json", live?.slug);
  const mine = text === undefined ? undefined : controlsPart(text);
  const controls = useMemo<Controls | null>(() => {
    if (!mine) return null;
    const parsed = controlsSchema.safeParse({ controls: JSON.parse(mine) ?? undefined });
    return parsed.success && parsed.data.controls.length ? parsed.data : null;
  }, [mine]);

  // Told when the file changes after it was first read: the prototype's own copy of it is out of date until it loads again.
  const changed = useRef(onChanged);
  useEffect(() => {
    changed.current = onChanged;
  });
  const last = useRef<{ url: string | undefined; mine: string } | null>(null);
  useEffect(() => {
    if (mine === undefined) return;
    const before = last.current;
    last.current = { url, mine };
    if (before && before.url === url && before.mine !== mine) changed.current?.();
  }, [url, mine]);

  return controls;
}
