import "server-only";

import { applyContent, contentFileSchema, opSchema, type ContentLine } from "@/lib/content";

import { announceContent } from "./push";
import { isStoreConfigured, readStoreFileShared, updateStoreFile } from "./store";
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

export async function readContent(slug: string, version: string) {
  return readable(await readStoreFileShared(pathFor(slug, version)));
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
