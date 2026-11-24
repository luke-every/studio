import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

/** What the colour page counts uses in: every script and stylesheet of the studio, by path from `src/`, except the files that define or draw the colours. */
const SKIP = new Set(["styles/tokens.css", "styles/theme.css", "app/globals.css"]);

export async function readSources(src: string) {
  const files = new Map<string, string>();
  const walk = async (folder: string, prefix: string) => {
    for (const entry of await readdir(folder, { withFileTypes: true })) {
      const path = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(join(folder, entry.name), path);
      else if (/\.(tsx?|css)$/.test(entry.name) && !SKIP.has(path) && !path.startsWith("lib/design-system/")) files.set(path, await readFile(join(folder, entry.name), "utf8"));
    }
  };
  await walk(src, "");
  return files;
}

const UTILITY = (name: string) => new RegExp(`\\b(?:bg|text|border|ring|outline|fill|stroke|from|to|via|divide|shadow|decoration|accent|caret|placeholder)-${name}(?![\\w-])`, "g");

/** How many times each colour is written in the components: as `var(--x)`, or as a Tailwind class that the theme maps to it (`bg-surface`). */
export function countUses(files: Map<string, string>, names: string[]) {
  const counts: Record<string, number> = {};
  const all = [...files.values()];
  for (const name of names) {
    const var_ = new RegExp(`var\\(${name}\\)`, "g");
    const utility = UTILITY(name.slice(2));
    counts[name] = all.reduce((sum, text) => sum + (text.match(var_)?.length ?? 0) + (text.match(utility)?.length ?? 0), 0);
  }
  return counts;
}
