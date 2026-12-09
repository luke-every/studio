import "server-only";

import { keysOnPage, sectionsInOrder } from "@/lib/copy-order";
import { applyContent, contentFileSchema, opSchema, type ContentLine } from "@/lib/content";
import { parseCopy } from "@/lib/copy-doc-build";
import { isLanguage } from "@/lib/languages";
import { getAt, parseLanguage, placeOfKey } from "./language-files";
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

function pathFor(slug: string, version: string, language = "en") {
  // These come from the browser and become a path, so they are checked here.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || !VERSION_PATTERN.test(version)) throw new Error("That isn't a prototype version.");
  if (!isLanguage(language)) throw new Error("That isn't a language.");
  // Words suggested for another language are kept in a file of their own, so each language is reviewed and taken on its own.
  return `content/${slug}/${versionSegment(version)}${language === "en" ? "" : `.${language}`}.json`;
}

/** A line this copy of the studio can't read is left out of what is shown; saving never does this (see `changeContent`). */
function readable(text: string | null): ContentLine[] {
  const items: unknown = text ? JSON.parse(text) : [];
  return Array.isArray(items) ? items.flatMap((item) => { const line = contentFileSchema.element.safeParse(item); return line.success ? [line.data] : []; }) : [];
}

/** `fresh` reads what is stored now, not what was shared across tabs a moment ago: for deciding something from it. */
export async function readContent(slug: string, version: string, fresh = false, language = "en") {
  const path = pathFor(slug, version, language);
  return readable(await (fresh ? readStoreFile(path) : readStoreFileShared(path)));
}

/** Applies one change from whatever the file holds now, retrying on a fresh copy if somebody else saved first (see `updateStoreFile`). Returns the lines as they are kept. */
export async function changeContent(slug: string, version: string, input: unknown, by: string, language = "en") {
  const op = opSchema.safeParse(input);
  if (!op.success) throw new Error("That suggestion couldn't be kept.");
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  const who = named(by).name;
  let result: ContentLine[] = [];
  const at = new Date().toISOString();
  await updateStoreFile(pathFor(slug, version, language), (text) => {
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
export type CopySection = { name: string; /** A few of the section's lines, which a link to it on the canvas finds it by (see `Group.find`). */ find?: string[]; /** The Storyblok component the section is, by its own name. */ component?: string; blurb: string; entries: { key: string; index: number; what: string; value: string; /** In a request for translations: what the language says now ("" where it has no line yet, so English is what shows). */ other?: string }[] };

const scopePath = (slug: string, version: string) => pathFor(slug, version).replace(/\.json$/, ".scope.json");
/** The lines the version's copy document shows to everybody who reads it, chosen by the person looking after the copy. Kept apart from the lines a copywriter was asked for. */
const docScopePath = (slug: string, version: string) => pathFor(slug, version).replace(/\.json$/, ".doc.json");

/**
 * Which lines of the copy file a copywriter writes, chosen when the link is made: kept beside the version's suggestions, and read by the document, which
 * lists only these. None kept means every line. `fresh` reads what is stored now, not what was shared a moment ago.
 */
async function readScope(slug: string, version: string, fresh = false, path = scopePath): Promise<string[] | null> {
  const text = await (fresh ? readStoreFile(path(slug, version)) : readStoreFileShared(path(slug, version)));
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
    return (await parseCopy(await file.text())).map((group) => ({ name: group.name, ...(group.component ? { component: group.component } : {}), blurb: group.blurb, find: group.find, entries: group.entries.map(({ key, index, what, value }) => ({ key, index, what, value })) }));
  } catch {
    return null;
  }
}

/** The numbers of the copy lines in the order the page draws them, as the push worked them out and kept with the version; null for a version pushed before it did. */
async function readPageOrder(slug: string, version: string): Promise<number[] | null> {
  const file = await fetchPrototypeFile(slug, versionSegment(version), ["copy-order.json"], null).catch(() => null);
  try {
    const lines: unknown = file ? ((await file.json()) as { lines?: unknown }).lines : null;
    return Array.isArray(lines) ? lines.filter((line): line is number => Number.isInteger(line)) : null;
  } catch {
    return null;
  }
}

/** The sections as the page draws them, top to bottom; the file's order when the page's is not known. */
const onPageOrder = (sections: CopySection[], seen: number[] | null) => (seen?.length ? sectionsInOrder(sections, keysOnPage(sections, seen)) : sections);

/** Every line of the copy, as the document lists them, in the file's order: the document is the one place all the copy is, whichever lines were sent for writing. */
export async function readCopyLines(slug: string, version: string, language = "en", scoped: "asked" | "doc" = "doc"): Promise<CopySection[] | null> {
  const english = await readCopyFile(slug, version);
  // For a language, each line also carries what that language's file says, read from the copy saved with the version.
  let all = english;
  if (english && language !== "en" && isLanguage(language)) {
    const file = await fetchPrototypeFile(slug, versionSegment(version), ["_source", "src", "lib", `copy.${language}.ts`], null).catch(() => null);
    const tree = file ? await parseLanguage(await file.text(), language) : {};
    all = english.map((group) => ({ ...group, entries: group.entries.map((entry) => ({ ...entry, other: getAt(tree, placeOfKey(entry.key)) ?? "" })) }));
  }
  const ordered = all && onPageOrder(all, await readPageOrder(slug, version));
  // A copywriter's document is the lines they were asked for and no others; anybody else's is the lines chosen for the document, all of them until some are. None kept means every line.
  const asked = await readScope(slug, version, false, scoped === "asked" ? scopePath : docScopePath);
  return asked && ordered ? ordered.map((group) => ({ ...group, entries: group.entries.filter((entry) => asked.includes(entry.key)) })).filter((group) => group.entries.length) : ordered;
}

/** The latest pushed version: the one a copywriter writes on. What is suggested is kept for one version, so the link pins it; a link that followed the latest would lose it from sight at the next push. */
export async function pushedVersion(slug: string) {
  const prototype = await getPrototype(slug);
  const version = prototype && [prototype.current, ...prototype.versions].find((one) => one && !one.live && one.url);
  if (!version) throw new Error("Push a version first: the copywriter writes on a pushed one.");
  return version;
}

/** What the person sending a prototype to a copywriter chooses from: every line of the pushed version, the lines chosen last time, and where the version is served, to read which lines each of its variations shows. */
export async function copyChoices(slug: string) {
  const version = await pushedVersion(slug);
  const sections = await readCopyFile(slug, version.key);
  if (!sections) throw new Error("This version was pushed without its source, so its words can't be listed.");
  return { sections, saved: await readScope(slug, version.key, true), url: version.url as string };
}

/** What to choose from for the copy document's lines: every line of the version, and the lines it shows now (null: all of them). */
export async function docLineChoices(slug: string, version: string) {
  const sections = await readCopyFile(slug, version);
  if (!sections) throw new Error("This version was pushed without its source, so its words can't be listed.");
  return { sections, saved: await readScope(slug, version, true, docScopePath) };
}

/** Keeps which lines the version's copy document shows; null shows them all. */
export async function chooseDocLines(slug: string, version: string, keys: string[] | null) {
  if (keys !== null && (!Array.isArray(keys) || keys.length > 5000 || !keys.length)) throw new Error("Choose at least one line.");
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(docScopePath(slug, version), () => ({ content: JSON.stringify({ keys }), message: `Content: lines in the copy doc of ${slug} ${version}` }));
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
