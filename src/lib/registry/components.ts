import "server-only";

import { existsSync } from "node:fs";
import { mkdir, readFile, stat, writeFile } from "node:fs/promises";
import { basename, dirname, join, relative } from "node:path";

import { diffProps, lineDiff, offSystemOf, sameCode, statesOf, stringsOf, traitsOf, usageOf, usesOf, type ComponentState, type DiffLine, type OffSystem, type PropsDiff, type Strings, type Usage } from "@/lib/component-analysis";
import { propsOf, type PropSpec } from "@/lib/design-system/props";
import { sampleSeeds } from "@/lib/design-system/samples";
import { variantControl, controlsSchema } from "@/lib/controls";
import { CONVENTIONS } from "@/lib/paths.mjs";
import { STUDIO_PORT, TERMINAL_PORT } from "@/lib/ports.mjs";
import { splitByVariants, variantUses, type VariantUse } from "@/lib/variant-scope";

import { copyLines, type CopyLine } from "./copy-lines";
import { files, walk } from "./design-system";
import { workingFolder } from "./local-prototypes";
import { PRODUCTION, provenanceOf } from "./production";

/**
 * The components a prototype changes, as a handoff wants them: each one that is new (nothing of that name in production) or extended (a copy of production's with
 * changes), with what is told from its code: whether it has states or loads data, its props, states and how its props differ. Worked out from the files each time asked, nothing is stored, and the
 * ones that are the same as production's are left out. The renders (states, breakpoints) are made by the pages, not here.
 */
export type ComponentRecord = {
  name: string;
  /** What it is called on the canvas, when that is not its code's name (it was renamed there). */
  label?: string;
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
  /** Dummy content for the props that are more than a word, a number or an option (objects, lists), made from the component's types, so the stage can draw it alone. */
  sample?: Record<string, unknown>;
  /** How the props differ from production's, for an extended one. */
  diff?: PropsDiff;
  states: ComponentState[];
  uses: string[];
  /** Where it is drawn: each file and line, and the element it comes after there. */
  usedIn?: (Usage & { file: string })[];
  /** Against the last handoff: new since, or changed (with the lines that differ). */
  since?: { status: "new" | "changed"; lines: DiffLine[] };
  /** The words it puts in front of people: written in it, and read from the copy files (with the line in each language that has it). */
  strings?: { words: string[]; copy: CopyLine[] };
  /** Colours that are not tokens and sizes that are not on the scale. */
  offSystem?: OffSystem;
};

/** A website component the prototype uses as it is: nothing of it was changed. */
export type UsedComponent = { name: string; /** Production's file, from production's folder. */ file: string };
/** What a handoff was limited to: the variants chosen, and the components left out because only the others draw them. `resolved` is false when the switching file's branches could not be told apart, so nothing was left out. */
export type Scope = { chosen: string[]; resolved: boolean; left: string[] };
/** Against the last handoff: how many components are as they were, and which it covered that no longer change anything. */
export type Since = { at: string; by: string; unchanged: number; gone: string[] };
export type Components = { changed: ComponentRecord[]; used: UsedComponent[]; scope?: Scope; since?: Since };

/** What a handoff covered, kept in the prototype's folder: each component's file as it was, so a later update can say what changed in it. */
export type Handoff = { at: string; by: string; variants: string[]; components: Record<string, { file: string; source: string }> };
const handoffFile = (slug: string) => join(workingFolder(slug), ".studio", "handoff.json");

export async function readHandoff(slug: string): Promise<Handoff | null> {
  try {
    return JSON.parse(await readFile(handoffFile(slug), "utf8")) as Handoff;
  } catch {
    return null;
  }
}

/** Keeps the components as they are now as what has been handed off. */
export async function saveHandoff(slug: string, by: string, variants: string[]) {
  const folder = workingFolder(slug);
  const whole = await componentsOf(slug, variants.length ? variants : undefined);
  const components = Object.fromEntries(await Promise.all(whole.changed.map(async (one) => [one.name, { file: one.file, source: await text(join(folder, one.file)) }] as const)));
  const next: Handoff = { at: new Date().toISOString(), by, variants, components };
  await mkdir(dirname(handoffFile(slug)), { recursive: true });
  await writeFile(handoffFile(slug), JSON.stringify(next));
  return next;
}

/** Only what is new or changed since the last handoff, each changed one with its lines compared; the rest is counted. Without a handoff, everything. */
export async function sinceHandoff(slug: string, whole: Components): Promise<Components> {
  const last = await readHandoff(slug);
  if (!last) return whole;
  const folder = workingFolder(slug);
  const changed: ComponentRecord[] = [];
  let unchanged = 0;
  for (const one of whole.changed) {
    const was = last.components[one.name];
    const source = await text(join(folder, one.file));
    if (!was) changed.push({ ...one, since: { status: "new", lines: [] } });
    else if (was.source === source) unchanged++;
    else changed.push({ ...one, since: { status: "changed", lines: lineDiff(was.source, source) } });
  }
  const now = new Set(whole.changed.map((one) => one.name));
  return { ...whole, changed, since: { at: last.at, by: last.by, unchanged, gone: Object.keys(last.components).filter((name) => !now.has(name)).sort() } };
}
/** The prototype's variants, from its control marked as such. */
export type VariantOption = { value: string; label: string };

/** The variants a prototype offers to hand off: none when it has no such control, or one option. */
export async function variantsOf(slug: string): Promise<VariantOption[]> {
  const control = await variantsControl(workingFolder(slug));
  return control && control.options.length > 1 ? control.options.map((option) => ({ value: option.value, label: option.label })) : [];
}

async function variantsControl(folder: string) {
  const parsed = controlsSchema.safeParse(JSON.parse((await readFile(join(folder, "public", "studio.json"), "utf8").catch(() => "{}")) || "{}"));
  const control = parsed.success ? variantControl(parsed.data) : undefined;
  return control && control.type === "choice" ? control : undefined;
}

const text = (path: string) => readFile(path, "utf8").catch(() => "");

/** The words and off-system values of a component's code; for one extended from another copy, only what it added to that copy (what came with it is not the designer's to hand off). */
async function addedBy(source: string, before: string | null, folder: string): Promise<{ strings: { words: string[]; copy: CopyLine[] }; offSystem: OffSystem }> {
  const [now, was] = await Promise.all([stringsOf(source), before ? stringsOf(before) : Promise.resolve<Strings>({ words: [], keys: [] })]);
  const off = offSystemOf(source);
  const had: OffSystem = before ? offSystemOf(before) : { colours: [], sizes: [] };
  return {
    strings: { words: now.words.filter((word) => !was.words.includes(word)), copy: await copyLines(folder, now.keys.filter((key) => !was.keys.includes(key))) },
    offSystem: { colours: off.colours.filter((one) => !had.colours.includes(one)), sizes: off.sizes.filter((one) => !had.sizes.includes(one)) },
  };
}


/**
 * The files a prototype started from, in the order they were laid down (the starter, the template's kits, the template itself; a later one wins): what a component is
 * compared with to say it was changed. A prototype's files that came from them, and ports of the website's components, are not its own work.
 */
async function startingPoints(folder: string, rel: string) {
  const template = await readFile(join(folder, ".studio", "new.json"), "utf8").then((json) => (JSON.parse(json) as { template?: string }).template, () => undefined);
  const kits = template
    ? await readFile(join(CONVENTIONS, "templates", template, "template.json"), "utf8").then((json) => (JSON.parse(json) as { kits?: string[] }).kits ?? [], () => [])
    : [];
  const roots = [join(CONVENTIONS, "starter"), ...kits.map((kit) => join(CONVENTIONS, "starter", "optional-stubs", kit)), ...(template ? [join(CONVENTIONS, "templates", template)] : [])];
  let found: string | null = null;
  for (const root of roots) if (existsSync(join(root, rel))) found = join(root, rel);
  return found;
}

/**
 * The component files of a prototype: those laid out as the website's are, and what the prototype made itself (on the canvas, or by forking one), which are kept together in
 * `src/components/forks` and so are in none of the website's folders.
 */
async function ownFiles(folder: string) {
  const found = await files(folder);
  for (const path of await walk(join(folder, "src", "components", "forks"))) {
    const name = path.match(/(\w+)\.tsx$/)?.[1];
    if (name && !found.has(name)) found.set(name, path);
  }
  return found;
}

/**
 * What a prototype keeps in `src/components/forks`: the components it made (on the canvas, or taken out of a page) and the copies it forked, with where each came from.
 * Each attempt at making one leaves its file, so what is listed is what is in use: drawn on the canvas, or used by other code in the prototype.
 */
async function madeHere(folder: string) {
  const records = await readFile(join(folder, ".studio", "forks.json"), "utf8").then((json) => JSON.parse(json) as Record<string, { folder: string; file: string; exportName: string; from?: { source?: string } }>, () => ({}));
  const canvas = await readFile(join(folder, ".studio", "canvas.json"), "utf8").then((json) => (JSON.parse(json) as { canvas?: { pieces?: { story?: string; kind?: string; label?: string }[] } }).canvas?.pieces ?? [], () => []);
  const drawn = new Map(canvas.filter((piece) => !piece.kind && piece.story).map((piece) => [piece.story as string, piece.label ?? ""] as const));
  const byPath = new Map<string, { name: string; here: boolean; drawn: boolean; label: string }>();
  for (const [id, record] of Object.entries(records)) {
    const source = record.from?.source ?? "";
    byPath.set(join(folder, "src", "components", "forks", record.folder, `${record.file}.tsx`), { name: record.exportName, here: source === "canvas" || source === "snapshot", drawn: drawn.has(id), label: drawn.get(id) ?? "" });
  }
  return byPath;
}

const sampled = new Map<string, { key: string; at: number; value: Record<string, Record<string, unknown>> }>();
/** The dummy content of each component, kept for half a minute while none of the files has changed: the types it is read from may sit in other files, so a longer wait could show a stale one. */
async function samplesFor(slug: string, folder: string, rows: ComponentRecord[]) {
  const stamps = await Promise.all(rows.map((one) => stat(join(folder, one.file)).then((s) => `${one.file}:${s.mtimeMs}`).catch(() => one.file)));
  const key = stamps.join("|");
  const kept = sampled.get(slug);
  if (kept && kept.key === key && Date.now() - kept.at < 30_000) return kept.value;
  const value = await sampleSeeds(folder, rows.map((one) => ({ name: one.name, file: one.file }))).catch(() => ({}) as Record<string, Record<string, unknown>>);
  sampled.set(slug, { key, at: Date.now(), value });
  return value;
}

export async function componentsOf(slug: string, chosen?: string[]): Promise<Components> {
  const folder = workingFolder(slug);
  const [own, production, kept] = await Promise.all([ownFiles(folder), files(PRODUCTION), madeHere(folder)]);
  // Which files use which component, so a made one that nothing draws or uses is left out.
  const usedBy = new Map<string, Set<string>>();
  const imports: { path: string; code: string }[] = [];
  for (const path of await walk(join(folder, "src"))) {
    if (/[\\/](?:studio-stage|screens)[\\/]/.test(path)) continue;
    const code = await text(path);
    // The list the stage is drawn from names every component listed here, so it says nothing of use.
    if (!/studio-own\.ts$/.test(path)) imports.push({ path, code });
    for (const name of usesOf(code)) usedBy.set(name, new Set([...(usedBy.get(name) ?? []), path]));
  }
  const out: ComponentRecord[] = [];
  const untouched = new Map<string, string>();
  for (const [name, path] of own) {
    // An exported constant (`GREY_BUTTON_CLASS`) is not a component.
    if (/^[A-Z0-9_]+$/.test(name)) continue;
    const made = kept.get(path);
    // A fork is used when the canvas draws it or other code imports it from its own folder (the name alone could be the website's component of that name).
    const forkDir = join("src", "components", "forks");
    if (path.includes(forkDir) && !made?.drawn && !imports.some((one) => one.path !== path && one.code.includes(`/forks/${basename(dirname(path))}/`))) continue;
    const source = await text(path);
    const rel = relative(folder, path);
    const start = made?.here ? null : await startingPoints(folder, rel);
    // One made here is new, whatever it is called: a frame called "Button" is not production's Button.
    const there = made?.here ? undefined : production.get(name);
    // What it is compared with: its starting file if it came with the prototype, else production's. A port (production's component with plain props where Storyblok
    // gave it a blok, saying so in its first comment) is not a change either.
    const against = start ?? there;
    if (provenanceOf(source)?.kind === "port" || (against && sameCode(await text(against), source))) {
      untouched.set(name, rel);
      continue;
    }
    const props = await propsOf(path, name).catch(() => []);
    const traits = traitsOf(source);
    out.push({
      name,
      ...(made?.label && made.label !== name ? { label: made.label } : {}),
      status: against ? "extended" : "new",
      interactive: traits.interactive,
      data: traits.data,
      file: rel,
      against: against ? (against === start ? "what it started from" : relative(PRODUCTION, against)) : undefined,
      props,
      diff: against ? diffProps(await propsOf(against, name).catch(() => []), props) : undefined,
      states: statesOf(props, traits.pseudo),
      uses: traits.uses,
      usedIn: imports.filter((one) => one.path !== path).flatMap((one) => usageOf(one.code, name).map((use) => ({ file: relative(folder, one.path), ...use }))).slice(0, 20),
      ...(await addedBy(source, against ? await text(against) : null, folder)),
    });
  }
  // What each can be drawn with on its own. Worked out from the types, which takes a moment, so it is kept while the files stand as they are.
  const samples = await samplesFor(slug, folder, out);
  for (const one of out) if (samples[one.name]) one.sample = samples[one.name];
  // The components the prototype draws and left alone: named in its files, and the website's or its own untouched ones.
  const named = new Set(usedBy.keys());
  const listed = new Set(out.map((one) => one.name));
  const used = [...named]
    .filter((name) => !listed.has(name) && (production.has(name) || untouched.has(name)))
    .map((name) => ({ name, file: untouched.get(name) ?? relative(PRODUCTION, production.get(name) as string) }));
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  const whole = { changed: out.sort(byName), used: used.sort(byName) };
  const control = chosen?.length ? await variantsControl(folder) : undefined;
  if (!chosen?.length || !control || chosen.length >= control.options.length) return whole;

  // The switching file says what each variant draws; what only the others draw, with what only they use, is left out.
  const uses: VariantUse[] = [];
  const switchers = imports.filter((one) => new RegExp(`useControl\\(\\s*["']${control.id}["']`).test(one.code));
  for (const one of switchers) uses.push(...((await variantUses(one.code, control.id, control.options.map((option) => option.value))) ?? []));
  if (!uses.length) return { ...whole, scope: { chosen, resolved: false, left: [] } };
  const { keep, leave } = splitByVariants(uses, chosen);
  const switchFiles = new Set(switchers.map((one) => one.path));
  const reach = async (seeds: Iterable<string>) => {
    const seen = new Set<string>();
    const queue = [...seeds];
    for (let name = queue.pop(); name; name = queue.pop()) {
      if (seen.has(name)) continue;
      seen.add(name);
      const path = own.get(name);
      if (path) queue.push(...usesOf(await text(path)));
    }
    return seen;
  };
  const [stays, other] = await Promise.all([reach(keep), reach(leave)]);
  const dropped = new Set([...other].filter((name) => !stays.has(name)));
  // Something a file outside the left-out components draws is not only theirs.
  const leftOutFiles = new Set([...dropped].flatMap((name) => (own.get(name) ? [own.get(name) as string] : [])));
  for (const name of [...dropped]) if ([...(usedBy.get(name) ?? [])].some((path) => !leftOutFiles.has(path) && !switchFiles.has(path))) dropped.delete(name);
  return {
    changed: whole.changed.filter((one) => !dropped.has(one.name)),
    used: whole.used.filter((one) => !dropped.has(one.name)),
    scope: { chosen, resolved: true, left: [...dropped].sort() },
  };
}

/**
 * Writes the list the prototype's stage draws a component alone from (`src/lib/studio-own.ts`): each component it changed, by name, loaded when asked for. Generated, so
 * nothing in the prototype's own code changes. Left as it is when it already says the same, so the dev server doesn't reload for nothing.
 */
export async function writeStageList(slug: string) {
  // The page that draws a component alone, and the registry it reads, are made by the helper when the project doesn't have them yet.
  await fetch(`http://127.0.0.1:${TERMINAL_PORT}/stage?slug=${slug}`, { method: "POST", headers: { Origin: `http://localhost:${STUDIO_PORT}` }, signal: AbortSignal.timeout(5000) })
    .then((response) => !response.ok && console.warn(`writing the stage for ${slug} failed: ${response.status}`))
    .catch((error: unknown) => console.warn(`writing the stage for ${slug} failed:`, error));
  const { changed } = await componentsOf(slug);
  const rows = changed.map((one) => `  ${JSON.stringify(one.name)}: () => import(${JSON.stringify("@/" + one.file.replace(/^src\//, "").replace(/\.tsx$/, ""))}),`);
  const next = `// Written by the studio: the components this prototype changes, so the stage can draw one alone.\nexport const own: Record<string, () => Promise<Record<string, unknown>>> = {\n${rows.join("\n")}\n};\n`;
  const file = join(workingFolder(slug), "src", "lib", "studio-own.ts");
  if ((await text(file)) !== next) {
    await mkdir(dirname(file), { recursive: true });
    await writeFile(file, next);
  }
}
