import { readdir, readFile } from "node:fs/promises";
import { PRODUCTION, WEBSITE_REPO } from "@/lib/paths.mjs";
import { join } from "node:path";

import { readThemes, swatchOf } from "@/lib/design-system/colour";
import { STUDIO_CANVAS as CANVAS, STUDIO_COMPONENTS } from "@/lib/design-system/components";
import { propsOf } from "@/lib/design-system/props";

import { workingFolder } from "./local-prototypes";

/**
 * The design system of a live version, read from its folder: its components are the files in `src/components/shared/`
 * (and `modals/` in it) the icons in `src/components/icons/` and the site's pieces in `src/components/website/` (the kit's header, footer and the like), and a component's props are its `Props` type, read
 * with the TypeScript compiler without running anything.
 */
export type { PropSpec } from "@/lib/design-system/props";

const DIRS = [join("src", "components", "shared"), join("src", "components", "shared", "modals"), join("src", "components", "icons"), join("src", "components", "website")];

/** The folders searched all the way down: a site section is a component however deep in them it is kept. */
const DEEP = [join("src", "components", "shared"), join("src", "components", "website")];

export async function walk(folder: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    const path = join(folder, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(path)));
    else if (/\.tsx$/.test(entry.name) && !/\.(stories|test|spec)\.tsx$/.test(entry.name)) out.push(path);
  }
  return out;
}

export async function files(folder: string) {
  const found = new Map<string, string>();
  for (const dir of DIRS) {
    for (const file of await readdir(join(folder, dir)).catch(() => [] as string[])) {
      const match = file.match(/^(\w+)\.tsx$/);
      if (match && !found.has(match[1])) found.set(match[1], join(folder, dir, file));
    }
  }
  for (const dir of DEEP) {
    for (const path of await walk(join(folder, dir))) {
      const file = path.match(/(\w+)\.tsx$/)?.[1];
      if (file && !found.has(file)) found.set(file, path);
      // What a file exports counts under its own name too (a file can hold a component of another name).
      const text = await readFile(path, "utf8").catch(() => "");
      for (const [, name] of text.matchAll(/^export (?:default )?(?:function|const) ([A-Z]\w*)/gm)) if (!found.has(name)) found.set(name, path);
    }
  }
  return found;
}

const STUDIO_CANVAS = CANVAS;

/**
 * The studio's own colours, from its stylesheets: each role by name, then the primitives they are made of. A colour chosen from these is the token itself (`css` is
 * `var(--accent)`, which the canvas draws in the studio's own page, so it follows the theme and the token), not a copy of the colour it comes to; `value` is only for a swatch.
 * Read from this working folder, so only the local studio has them.
 */
async function studioTokens() {
  const styles = join(process.cwd(), "src", "styles");
  const [tokens, theme] = await Promise.all([readFile(join(styles, "tokens.css"), "utf8"), readFile(join(styles, "theme.css"), "utf8")]);
  const { light, primitiveNames, roleNames } = readThemes(tokens, theme);
  const colours: { name: string; value: string; css?: string }[] = [];
  for (const name of [...roleNames, ...primitiveNames]) {
    const now = swatchOf(name, light);
    if (now) colours.push({ name: name.slice(2), value: now.css, css: `var(${name})` });
  }
  return colours;
}

/**
 * The colour tokens of a version's design system: the `--color-*` in the `@theme` of its `globals.css`, in the live
 * version's folder or else the production repository's clone. The page can't say them itself: `@theme inline` puts a
 * token's colour straight into the classes that use it and defines no variable to read. `var()`s are followed through `:root`.
 */
export async function designTokens(slug: string) {
  // The design system's own canvas is about the studio, not a prototype or the production site: its colours are the studio's.
  if (slug === STUDIO_CANVAS) return studioTokens();
  const folders: string[] = [];
  try {
    folders.push(workingFolder(slug));
  } catch {
    // Not on this machine: the production design system stands in.
  }
  folders.push(PRODUCTION, WEBSITE_REPO);
  for (const folder of folders) {
    for (const app of [join("src", "app"), "app"]) {
      const css = await readFile(join(folder, app, "globals.css"), "utf8").catch(() => null);
      if (css === null) continue;
      const roots = new Map([...css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map((match) => [match[1], match[2].trim()]));
      const colours: { name: string; value: string }[] = [];
      for (const block of css.matchAll(/@theme[^{]*\{([\s\S]*?)\n\}/g)) {
        for (const [, name, raw] of block[1].matchAll(/--color-([\w-]+)\s*:\s*([^;]+);/g)) {
          let value = raw.trim();
          for (let i = 0; i < 4 && value.startsWith("var("); i++) value = roots.get(value.match(/var\((--[\w-]+)/)?.[1] ?? "") ?? value;
          if (!value.startsWith("var(") && !colours.some((item) => item.name === name)) colours.push({ name, value });
        }
      }
      if (colours.length) return colours;
    }
  }
  return [];
}

/** The names of a live version's design-system components and, when one is asked for, its props. */
export async function designSystem(slug: string, name?: string) {
  // The studio's own canvas places the studio's own components, each read from its file.
  if (slug === STUDIO_CANVAS) {
    const own = name ? STUDIO_COMPONENTS.find((one) => one.label === name) : undefined;
    return { names: STUDIO_COMPONENTS.map((one) => one.label), props: own && name ? await propsOf(join(process.cwd(), own.file), name) : [] };
  }
  // A prototype's components are its own folder's and the website's, which it imports through the path overlay and so does not have a copy of: both are known by name.
  const found = new Map([...(await files(PRODUCTION)), ...(await files(workingFolder(slug)))]);
  const path = name ? found.get(name) : undefined;
  return { names: [...found.keys()], props: path && name ? await propsOf(path, name) : [] };
}
