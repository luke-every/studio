"use client";

import { useMemo } from "react";

import type { EditsFile } from "@/lib/edits";
import { useVersionFile } from "@/lib/version-files";

/** The variants made in the studio, from an edits.json's text: none when there is no file, or it can't be read. */
export function variantsOf(text: string | null | undefined) {
  if (!text) return [];
  try {
    return ((JSON.parse(text) as EditsFile | null)?.variants ?? []).map(({ id, label }) => ({ id, label }));
  } catch {
    return [];
  }
}

/** The variants made in the studio for a version, if it has any: what its `edits.json` lists. Empty while loading. */
export function useVersionVariants(url: string | undefined) {
  const text = useVersionFile(url, "edits.json");
  return useMemo(() => variantsOf(text), [text]);
}
