import "server-only";

import { readFile } from "node:fs/promises";
import { relative } from "node:path";

import { diffProps, statesOf, traitsOf, type ComponentState, type PropsDiff } from "@/lib/component-analysis";
import { propsOf, type PropSpec } from "@/lib/design-system/props";

import { files } from "./design-system";
import { workingFolder } from "./local-prototypes";
import { PRODUCTION } from "./production";

/**
 * The components a prototype changes, as a handoff wants them: each one that is new (nothing of that name in production) or extended (a copy of production's with
 * changes), with what is told from its code: whether it has states or loads data, its props, states and how its props differ. Worked out from the files each time asked, nothing is stored, and the
 * ones that are the same as production's are left out. The renders (states, breakpoints) are made by the pages, not here.
 */
export type ComponentRecord = {
  name: string;
  status: "new" | "extended";
  /** It has states to show (clicks, inputs, hover and focus styles). */
  interactive: boolean;
  /** It loads something, so what stands in for it in a prototype is listed. */
  data: boolean;
  /** From the project's folder. */
  file: string;
  /** Production's file it extends, from production's folder. */
  against?: string;
  props: PropSpec[];
  /** How the props differ from production's, for an extended one. */
  diff?: PropsDiff;
  states: ComponentState[];
  uses: string[];
};

const text = (path: string) => readFile(path, "utf8").catch(() => "");
/** Whitespace is not a change. */
const squash = (source: string) => source.replace(/\s+/g, " ").trim();

export async function componentsOf(slug: string): Promise<ComponentRecord[]> {
  const folder = workingFolder(slug);
  const [own, production] = await Promise.all([files(folder), files(PRODUCTION)]);
  const out: ComponentRecord[] = [];
  for (const [name, path] of own) {
    // An exported constant (`GREY_BUTTON_CLASS`) is not a component.
    if (/^[A-Z0-9_]+$/.test(name)) continue;
    const source = await text(path);
    const there = production.get(name);
    const before = there ? await text(there) : "";
    if (there && squash(before) === squash(source)) continue;
    const props = await propsOf(path, name).catch(() => []);
    const traits = traitsOf(source);
    out.push({
      name,
      status: there ? "extended" : "new",
      interactive: traits.interactive,
      data: traits.data,
      file: relative(folder, path),
      against: there ? relative(PRODUCTION, there) : undefined,
      props,
      diff: there ? diffProps(await propsOf(there, name).catch(() => []), props) : undefined,
      states: statesOf(props, traits.pseudo),
      uses: traits.uses,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}
