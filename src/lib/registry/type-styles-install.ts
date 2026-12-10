import "server-only";

import { readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { withTypeStyles } from "@/lib/design-system/prototype-type-styles";

/**
 * Puts the type styles' classes (`heading-h2`, `body-sm-medium`, …) in a prototype's stylesheet, so a text that names one is drawn in it. The block sits below whatever the
 * file imports, between markers, and is replaced as a whole each time: a change to a style is one change here, and nothing the prototype wrote for itself is touched. The
 * website defines the same classes in its own stylesheet, which is what a handoff leaves to the developers.
 */
export async function installTypeStyles(folder: string) {
  const file = join(folder, "src", "app", "globals.css");
  const sheet = await readFile(file, "utf8").catch(() => null);
  // A prototype with no stylesheet of its own at that place has nowhere for them: its text keeps the values it was given.
  if (sheet === null) return false;
  const next = withTypeStyles(sheet);
  if (next === sheet) return true;
  await writeFile(`${file}.tmp`, next);
  await rename(`${file}.tmp`, file);
  return true;
}
