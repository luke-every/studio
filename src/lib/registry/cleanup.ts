import "server-only";

import { readdir, readFile, rename, stat, writeFile } from "node:fs/promises";
import { join, relative, sep } from "node:path";

import { applyFixes, fixOf, scanSource, type Finding, type Fix } from "@/lib/cleanup-scan";

import { PRODUCTION } from "@/lib/paths.mjs";

import { PROTOTYPE_TYPE_STYLES } from "@/lib/design-system/prototype-type-styles";

import { designTokens } from "./design-system";
import { installTypeStyles } from "./type-styles-install";
import { liveOrigin, readStudioFile, updateStudioFile, workingFolder } from "./local-prototypes";
import { recordWrite } from "./written-history";

/**
 * Cleanup for a prototype on this machine: its own files read for values typed in where its design system has a name (see `cleanup-scan.ts`), what the person has said to
 * keep left out, and the fixes they chose written back as one step that can be undone (see `written-history.ts`).
 *
 * Not looked at: what the studio put in to run the prototype (its stage and screens pages, its layout), tests and stories. Production's own files are not in the folder.
 */
const SKIPPED_DIRS = new Set(["node_modules", "studio-stage", "screens"]);
const SKIPPED_FILES = /(\.(test|stories)\.tsx?|\.d\.ts|^layout\.tsx|^screen-providers\.tsx)$/;
const BIGGEST = 400_000;

async function filesOf(folder: string, root = folder): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (entry.isDirectory()) {
      if (!SKIPPED_DIRS.has(entry.name) && !entry.name.startsWith(".")) found.push(...(await filesOf(join(folder, entry.name), root)));
    } else if (/\.tsx?$/.test(entry.name) && !SKIPPED_FILES.test(entry.name)) found.push(relative(root, join(folder, entry.name)).split(sep).join("/"));
  }
  return found;
}

/**
 * What the designer wrote. A template copies the website's own files into the prototype all at once, and what is in them is the developers' code, not drift. So a file the
 * website also has is looked at only once it has been saved after that copy (the most common save time of the folder's files, and an hour), and then only for classes
 * the website's file doesn't have; a file the website doesn't have is all the designer's.
 */
async function copiedAt(folder: string, files: string[]): Promise<number> {
  const counts = new Map<number, number>();
  for (const file of files) {
    const minute = Math.floor(((await stat(join(folder, file)).catch(() => null))?.mtimeMs ?? 0) / 60_000);
    counts.set(minute, (counts.get(minute) ?? 0) + 1);
  }
  const [common] = [...counts].sort((a, b) => b[1] - a[1])[0] ?? [0];
  return (common + 60) * 60_000;
}

async function ownFindings(folder: string, copied: number, file: string, source: string, found: Finding[]): Promise<Finding[]> {
  const theirs = await readFile(join(PRODUCTION, file), "utf8").catch(() => null);
  if (theirs === null) return found;
  if (((await stat(join(folder, file)).catch(() => null))?.mtimeMs ?? 0) <= copied) return [];
  return found.filter((one) => !theirs.includes(one.token));
}

const keptOf = async (slug: string): Promise<Set<string>> => {
  try {
    const list = JSON.parse((await readStudioFile(slug, "cleanup-kept.json")) ?? "[]");
    return new Set(Array.isArray(list) ? list.filter((one): one is string => typeof one === "string") : []);
  } catch {
    return new Set();
  }
};

/** Every finding in the prototype's own files, but what was kept: and how many were. */
export async function scanPrototype(slug: string): Promise<{ findings: Finding[]; kept: number }> {
  const folder = workingFolder(slug);
  const colours = await designTokens(slug);
  const kept = await keptOf(slug);
  const findings: Finding[] = [];
  const files = await filesOf(join(folder, "src"), folder);
  const copied = await copiedAt(folder, files);
  for (const file of files) {
    const source = await readFile(join(folder, file), "utf8").catch(() => "");
    if (source.length > BIGGEST) continue;
    findings.push(...(await ownFindings(folder, copied, file, source, scanSource(source, file, colours))));
  }
  const open = findings.filter((one) => !kept.has(one.id));
  return { findings: open, kept: findings.length - open.length };
}

/** Findings the person said are as they mean them: they are not found again. */
export async function keepFindings(slug: string, ids: string[]) {
  const wanted = ids.filter((one) => typeof one === "string" && one.length < 400);
  await updateStudioFile(slug, "cleanup-kept.json", (text) => {
    let now: string[] = [];
    try {
      const parsed = JSON.parse(text ?? "[]");
      now = Array.isArray(parsed) ? parsed : [];
    } catch {
      now = [];
    }
    return { content: JSON.stringify([...new Set([...now, ...wanted])], null, 2) };
  });
  return { kept: wanted.length };
}

/**
 * Writes the fixes chosen, each as `option` of the finding `id` (0 is the first it offers). The files are read again and scanned again, so what is written is what is there
 * now and what the scan offers: nothing the browser sends is put into a file. A finding that is no longer there, or whose text has changed, is left and said.
 */
export async function applyCleanup(slug: string, chosen: { id: string; option: number }[]) {
  const folder = workingFolder(slug);
  const colours = await designTokens(slug);
  const wanted = new Map(chosen.map((one) => [one.id, one.option]));
  const byFile = new Map<string, { finding: Finding; fix: Fix }[]>();
  const names = await filesOf(join(folder, "src"), folder);
  const copied = await copiedAt(folder, names);
  for (const file of names) {
    const source = await readFile(join(folder, file), "utf8").catch(() => "");
    for (const finding of await ownFindings(folder, copied, file, source, scanSource(source, file, colours))) {
      const option = wanted.get(finding.id);
      const fix = option === undefined ? null : fixOf(source, finding, option);
      if (fix) byFile.set(file, [...(byFile.get(file) ?? []), { finding, fix }]);
    }
  }
  const files: { path: string; before: string; after: string }[] = [];
  const applied: string[] = [];
  for (const [file, list] of byFile) {
    const before = await readFile(join(folder, file), "utf8");
    const done = applyFixes(before, list.map((one) => one.fix));
    if (!done.applied.length) continue;
    // Written whole and then moved into place, so a file is never left half written.
    await writeFile(`${join(folder, file)}.tmp`, done.text);
    await rename(`${join(folder, file)}.tmp`, join(folder, file));
    files.push({ path: file, before, after: done.text });
    applied.push(...done.applied.map((at) => list[at].finding.id));
  }
  // A type style is a class the prototype's stylesheet has to define: it is put there before what uses it is drawn.
  if (files.some((one) => PROTOTYPE_TYPE_STYLES.some((style) => one.after.includes(style.id)))) await installTypeStyles(folder);
  await recordWrite(folder, files);
  return { applied, left: chosen.filter((one) => !applied.includes(one.id)).map((one) => one.id) };
}

const PAGES_FOR_MS = 60_000;
const pageCache = new Map<string, { at: number; pages: Map<string, Set<string>> }>();

/** The routes the prototype has: a folder of `src/app` with a page in it, route groups and dynamic parts left out (there is no one address for those). */
async function routesOf(folder: string, at = join(folder, "src", "app"), route = ""): Promise<string[]> {
  const entries = await readdir(at, { withFileTypes: true }).catch(() => []);
  const here = entries.some((one) => one.isFile() && /^page\.(tsx|jsx|ts|js)$/.test(one.name)) ? [route || "/"] : [];
  const below = await Promise.all(
    entries
      .filter((one) => one.isDirectory() && !/[[@]/.test(one.name) && !one.name.startsWith("_") && one.name !== "api")
      .map((one) => routesOf(folder, join(at, one.name), /^\(.*\)$/.test(one.name) ? route : `${route}/${one.name}`)),
  );
  return [...here, ...below.flat()];
}

/**
 * The page of the running prototype an element is drawn on, found by asking each of its pages for its markup (every element of the prototype's own files carries where it
 * is written, as `data-studio-loc`): the cleanup opens that page, then rings the element. Null when no page draws it as it first loads (it is in something that opens, or
 * in what no page uses), or when the prototype isn't running. What each page held is kept a minute, so going down the list asks once.
 */
export async function pageOfElement(slug: string, loc: string): Promise<string | null> {
  if (!/^src\/[\w./()[\]@-]+\.tsx:\d+:\d+$/.test(loc)) return null;
  const origin = await liveOrigin(slug);
  if (!origin) return null;
  let known = pageCache.get(slug);
  if (!known || Date.now() - known.at > PAGES_FOR_MS) {
    const pages = new Map<string, Set<string>>();
    for (const route of await routesOf(workingFolder(slug))) {
      const html = await fetch(`${origin}${route}`, { signal: AbortSignal.timeout(30_000), cache: "no-store" }).then((one) => (one.ok ? one.text() : "")).catch(() => "");
      pages.set(route, new Set([...html.matchAll(/data-studio-loc="([^"]+)"/g)].map((one) => one[1])));
    }
    known = { at: Date.now(), pages };
    pageCache.set(slug, known);
  }
  const drawn = [...known.pages].filter(([, locs]) => locs.has(loc)).map(([route]) => route);
  return drawn.sort((a, b) => a.length - b.length)[0] ?? null;
}
