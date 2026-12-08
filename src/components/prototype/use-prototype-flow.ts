"use client";

import { useMemo } from "react";

import { flowSchema, type Flow } from "@/lib/flow";
import { useVersionFile } from "@/lib/version-files";

function flowOf(text: string | null | undefined): Flow | null {
  if (!text) return null;
  try {
    const parsed = flowSchema.safeParse(JSON.parse(text));
    return parsed.success ? parsed.data.flow : null;
  } catch {
    return null;
  }
}

/**
 * The flow a version of a prototype describes, if its `studio.json` has one.
 * Null while loading, and for the many prototypes that are a single screen. A version running on its dev server (`live`, with its prototype's `slug`) is
 * listened to, as its controls are, so a screen added while working shows up on the canvas with nothing reloaded. What is drawn changes only when the flow does.
 */
export function usePrototypeFlow(base: string | undefined, live?: { slug: string }) {
  const text = useVersionFile(base, "studio.json", live?.slug);
  const same = JSON.stringify(flowOf(text));
  return useMemo(() => JSON.parse(same) as Flow | null, [same]);
}
