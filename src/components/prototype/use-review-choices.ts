"use client";

import { useMemo } from "react";

import { setupOf } from "@/lib/comments";
import { controlParams, controlsSchema, defaultValues, variantControl } from "@/lib/controls";
import { useVersionFile } from "@/lib/version-files";
import { variantsOf } from "./use-version-variants";

export type ReviewChoice = { setup: string; label: string };

/**
 * What a version offers to look at, for asking somebody to review it: the prototype as it opens, the variants made in the studio
 * (`edits.json`), and the options of the control that switches between variants (`studio.json`). `ready` is false until both files
 * have answered, so "nothing else to choose" can be told from "not known yet". A setup is a query, empty for the baseline. Used
 * early (by the review menu, as the page opens) so that by the time somebody asks, it is already known: the files are read once
 * for the whole page (see `version-files.ts`).
 */
export function useReviewChoices(url: string | undefined, name: string) {
  const edits = useVersionFile(url, "edits.json");
  const studio = useVersionFile(url, "studio.json");
  const here = useMemo(() => {
    if (edits === undefined || studio === undefined) return null;
    let json: unknown = null;
    try {
      json = studio ? JSON.parse(studio) : null;
    } catch {
      // A file half written offers nothing until it is whole.
    }
    const parsed = controlsSchema.safeParse(json);
    return { made: variantsOf(edits), controls: parsed.success && parsed.data.controls.length ? parsed.data : null };
  }, [edits, studio]);

  const ready = !url || !!here;
  const list: ReviewChoice[] = [];
  const add = (setup: string, label: string) => list.some((one) => one.setup === setup) || list.push({ setup, label });
  if (here?.made.length) {
    add("", "Baseline");
    for (const item of here.made) add(setupOf(new URLSearchParams({ variant: item.id }).toString()) ?? "", item.label);
  }
  const control = variantControl(here?.controls ?? null);
  if (here && control) {
    for (const option of control.options) add(setupOf(new URLSearchParams(controlParams(here.controls, { ...defaultValues(here.controls), [control.id]: option.value })).toString()) ?? "", option.label);
  }
  // The prototype as it opens is always there; with nothing else to choose from it is simply the prototype.
  if (!list.some((one) => !one.setup)) list.unshift({ setup: "", label: list.length ? "Baseline" : name });
  return { ready, choices: list };
}
