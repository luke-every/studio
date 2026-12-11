import "server-only";

import { readFile } from "node:fs/promises";
import { join, relative } from "node:path";

import { diffProps, statesOf, traitsOf, usesOf, type ComponentState, type PropsDiff } from "@/lib/component-analysis";
import { propsOf, type PropSpec } from "@/lib/design-system/props";

import { files, walk } from "./design-system";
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

/** A website component the prototype uses as it is: nothing of it was changed. */
export type UsedComponent = { name: string; /** Production's file, from production's folder. */ file: string };
export type Components = { changed: ComponentRecord[]; used: UsedComponent[] };

const text = (path: string) => readFile(path, "utf8").catch(() => "");
/** Whitespace is not a change. */
const squash = (source: string) => source.replace(/\s+/g, " ").trim();

export async function componentsOf(slug: string): Promise<Components> {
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
  // The website's components the prototype draws and left alone: named in its files, and in production, and not in the list above.
  const named = new Set<string>();
  for (const path of await walk(join(folder, "src"))) {
    if (/[\\/](?:studio-stage|screens)[\\/]/.test(path)) continue;
    for (const name of usesOf(await text(path))) named.add(name);
  }
  const listed = new Set(out.map((one) => one.name));
  const used = [...named].filter((name) => production.has(name) && !listed.has(name)).map((name) => ({ name, file: relative(PRODUCTION, production.get(name) as string) }));
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  return { changed: out.sort(byName), used: used.sort(byName) };
}
