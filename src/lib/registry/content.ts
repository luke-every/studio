import { sectionsInOrder } from "@/lib/copy-order";
import "server-only";

import { applyContent, contentFileSchema, opSchema, type ContentLine } from "@/lib/content";
import { parseCopy } from "@/lib/copy-doc-build";
import { getPrototype } from "@/lib/registry";

import { fetchPrototypeFile } from "./github";
import { announceContent } from "./push";
import { isStoreConfigured, readStoreFile, readStoreFileShared, updateStoreFile } from "./store";
import { VERSION_PATTERN, versionSegment } from "./version";
import { named } from "./write";

/**
 * A version's suggested wording, one file beside the registry (see `src/lib/content.ts`): read-modify-write like comments, which is
 * fine for a handful of people suggesting by hand. Only pushed versions have one; nothing here touches a version's own files.
 */

function pathFor(slug: string, version: string) {
  // These come from the browser and become a path, so they are checked here.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !VERSION_PATTERN.test(version)) throw new Error("That isn't a prototype version.");
  return `content/${slug}/${versionSegment(version)}.json`;
}

/** A line this copy of the studio can't read is left out of what is shown; saving never does this (see `changeContent`). */
function readable(text: string | null): ContentLine[] {
  const items: unknown = text ? JSON.parse(text) : [];
  return Array.isArray(items) ? items.flatMap((item) => { const line = contentFileSchema.element.safeParse(item); return line.success ? [line.data] : []; }) : [];
}

/** `fresh` reads what is stored now, not what was shared across tabs a moment ago: for deciding something from it. */
export async function readContent(slug: string, version: string, fresh = false) {
  return readable(await (fresh ? readStoreFile(pathFor(slug, version)) : readStoreFileShared(pathFor(slug, version))));
}

/** Applies one change from whatever the file holds now, retrying on a fresh copy if somebody else saved first (see `updateStoreFile`). Returns the lines as they are kept. */
export async function changeContent(slug: string, version: string, input: unknown, by: string) {
  const op = opSchema.safeParse(input);
  if (!op.success) throw new Error("That suggestion couldn't be kept.");
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  const who = named(by).name;
  let result: ContentLine[] = [];
  const at = new Date().toISOString();
  await updateStoreFile(pathFor(slug, version), (text) => {
    // Stops, rather than dropping it, on a line it can't read: so one is never written away.
    const lines = applyContent(text ? contentFileSchema.parse(JSON.parse(text)) : [], op.data, who, at);
    result = lines;
    return { content: JSON.stringify(lines), message: `Content: ${op.data.kind}${"line" in op.data ? ` on line ${op.data.line}` : ""} of ${slug} ${version}` };
  });
  // Handing in is told to the others, once, with how many changes it was.
  if (op.data.kind === "submit") {
    const count = result.filter((line) => line.options.some((option) => option.by === who && option.sent === at) || line.notes.some((note) => note.by === who && note.sent === at)).length;
    if (count) await announceContent({ slug, version, by: who, count, at });
  }
  return result;
}

/** A section of a version's copy file: its lines, each with its key in the file, its number (the key Content mode keeps a line under) and the words as the version has them. */
export type CopySection = { name: string; /** The Storyblok component the section is, by its own name. */ component?: string; blurb: string; entries: { key: string; index: number; what: string; value: string }[] };

const scopePath = (slug: string, version: string) => pathFor(slug, version).replace(/\.json$/, ".scope.json");

/**
 * Which lines of the copy file a copywriter writes, chosen when the link is made: kept beside the version's suggestions, and read by the document, which
 * lists only these. None kept means every line. `fresh` reads what is stored now, not what was shared a moment ago.
 */
async function readScope(slug: string, version: string, fresh = false): Promise<string[] | null> {
  const text = await (fresh ? readStoreFile(scopePath(slug, version)) : readStoreFileShared(scopePath(slug, version)));
  try {
    const keys: unknown = text ? (JSON.parse(text) as { keys?: unknown }).keys : null;
    return Array.isArray(keys) ? keys.filter((key): key is string => typeof key === "string") : null;
  } catch {
    return null;
  }
}

/**
 * Every line of a pushed version's copy file, read from the copy saved beside it (`_source/`). Null when the version carries none: it wasn't pushed
 * with its source, or its words aren't in a COPY object. Only read, never written.
 */
export async function readCopyFile(slug: string, version: string): Promise<CopySection[] | null> {
  pathFor(slug, version);
  const file = await fetchPrototypeFile(slug, versionSegment(version), ["_source", "src", "lib", "copy.ts"], null).catch(() => null);
  if (!file) return null;
  try {
    return (await parseCopy(await file.text())).map((group) => ({ name: group.name, ...(group.component ? { component: group.component } : {}), blurb: group.blurb, entries: group.entries.map(({ key, index, what, value }) => ({ key, index, what, value })) }));
  } catch {
    return null;
  }
}

/** The lines a copywriter writes, as the document lists them: those chosen when the link was made (every line when none were), in the file's order, and only the sections that have any. */
export async function readCopyLines(slug: string, version: string): Promise<CopySection[] | null> {
  const [all, keys] = await Promise.all([readCopyFile(slug, version), readScope(slug, version)]);
  if (!all || !keys?.length) return all;
  const wanted = new Set(keys);
  return sectionsInOrder(all.map((group) => ({ ...group, entries: group.entries.filter((entry) => wanted.has(entry.key)) })).filter((group) => group.entries.length), keys);
}

/** The latest pushed version: the one a copywriter writes on. What is suggested is kept for one version, so the link pins it; a link that followed the latest would lose it from sight at the next push. */
export async function pushedVersion(slug: string) {
  const prototype = await getPrototype(slug);
  const version = prototype && [prototype.current, ...prototype.versions].find((one) => one && !one.live && one.url);
  if (!version) throw new Error("Push a version first: the copywriter writes on a pushed one.");
  return version;
}

/** What the person sending a prototype to a copywriter chooses from: every line of the pushed version, and the lines chosen last time. */
export async function copyChoices(slug: string) {
  const version = await pushedVersion(slug);
  const sections = await readCopyFile(slug, version.key);
  if (!sections) throw new Error("This version was pushed without its source, so its words can't be listed.");
  return { sections, saved: await readScope(slug, version.key, true) };
}

/** Keeps the chosen lines (those the version has) for the copywriters of the latest pushed version, and says which version and lines they are. Sending again changes the lines for everyone writing on it. */
export async function chooseCopyLines(slug: string, keys: unknown) {
  if (!Array.isArray(keys) || keys.length > 5000) throw new Error("Choose at least one line.");
  const version = await pushedVersion(slug);
  const sections = await readCopyFile(slug, version.key);
  if (!sections) throw new Error("This version was pushed without its source, so its words can't be listed.");
  const present = new Set(sections.flatMap((group) => group.entries.map((entry) => entry.key)));
  const kept = [...new Set(keys.filter((key): key is string => typeof key === "string" && present.has(key)))];
  if (!kept.length) throw new Error("Choose at least one line.");
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(scopePath(slug, version.key), () => ({ content: JSON.stringify({ keys: kept }), message: `Content: lines for the copywriter of ${slug} ${version.key}` }));
  return { version, keys: kept };
}
