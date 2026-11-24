#!/usr/bin/env node
/**
 * Moves the studio's text sizes onto the chosen scale, by what the size is in pixels: `text-sm` was 12px and is now `text-12`. Run once, on the type-scale
 * branch; it changes nothing it can't name, and a size that was in no class is left for a person.
 *
 *   node scripts/type-scale.mjs --dry     what would change, and how often (writes nothing)
 *   node scripts/type-scale.mjs           changes the files
 *
 * Undo: `git checkout -- src` before it is committed, `git revert` after.
 *
 * Old step -> new (px): 2xs 10 -> 11, xs 11 -> 11, sm 12 -> 12, ui 14 -> 14, nav 15 -> 14, base 16 -> 16, md 17 -> 16, lg 18 -> 18, xl 20 -> 20, 2xl 26 -> 24, 3xl 36 -> 32.
 * The sizes in `tokens.css` and `globals.css` (where they are defined) and in `src/lib/design-system/` (which draws them) are changed by hand.
 */
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const MAP = { "2xs": "11", xs: "11", sm: "12", ui: "14", nav: "14", base: "16", md: "16", lg: "18", xl: "20", "2xl": "24", "3xl": "32" };
const KEYS = Object.keys(MAP).join("|");
const SKIP = new Set(["styles/tokens.css", "app/globals.css"]);
const dry = process.argv.includes("--dry");
const root = new URL("../src/", import.meta.url).pathname;

const files = [];
(function walk(folder, prefix) {
  for (const name of readdirSync(folder)) {
    const path = prefix ? `${prefix}/${name}` : name;
    if (statSync(join(folder, name)).isDirectory()) {
      if (path !== "lib/design-system") walk(join(folder, name), path);
    } else if (/\.(tsx?|css)$/.test(name) && !SKIP.has(path)) files.push(path);
  }
})(root, "");

const counts = new Map();
const note = (what) => counts.set(what, (counts.get(what) ?? 0) + 1);
const changed = new Map();

// Whole class names (with any variant before them: `lg:text-2xl`, `!text-sm`), a size taken from the token in an arbitrary value, and the token itself.
const RULES = [
  [new RegExp(`text-\\[length:var\\(--fs-(${KEYS})\\)\\]`, "g"), (_, key) => (note(`text-[length:var(--fs-${key})] -> text-${MAP[key]}`), `text-${MAP[key]}`)],
  [new RegExp(`(?<![A-Za-z0-9_-])text-(${KEYS})(?![A-Za-z0-9_-])`, "g"), (_, key) => (note(`text-${key} -> text-${MAP[key]}`), `text-${MAP[key]}`)],
  [new RegExp(`var\\(--fs-(${KEYS})\\)`, "g"), (_, key) => (note(`var(--fs-${key}) -> var(--fs-${MAP[key]})`), `var(--fs-${MAP[key]})`)],
];

for (const path of files) {
  const before = readFileSync(join(root, path), "utf8");
  let after = before;
  for (const [pattern, replace] of RULES) after = after.replace(pattern, replace);
  if (after !== before) {
    changed.set(path, true);
    if (!dry) writeFileSync(join(root, path), after);
  }
}

const rows = [...counts].sort((a, b) => b[1] - a[1]);
console.log(`${dry ? "Would change" : "Changed"} ${changed.size} files, ${rows.reduce((sum, [, n]) => sum + n, 0)} places:`);
for (const [what, n] of rows) console.log(`  ${String(n).padStart(4)}  ${what}`);
