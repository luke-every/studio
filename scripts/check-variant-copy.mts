// Makes variants of a copy of a real prototype and type-checks it before and after:
//   npx tsx scripts/check-variant-copy.mts [prototype slug, default lp-of-protein]
// The prototype is copied into a folder of its own beside the workspace (its tsconfig reaches ../../every-website-main), so nothing of the real one is written.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { join } from "node:path";

import { makeVariant, pristine, withGroup } from "../src/lib/variant-copy.ts";

// withGroup: groups put inside a new one, before images; a language file with none is left alone.
const copy = `import { tagged } from "@/lib/studio-copy";\nexport const COPY = tagged({\n  // The top.\n  hero: {\n    headline: "Hi",\n  },\n  faq: { q: "Why?" },\n  images: {\n    a: "/a.png",\n  },\n});\n`;
const grouped = withGroup(copy, "copy.ts", "variant2", { keys: ["hero", "faq"] })!;
assert.ok(grouped.includes('  variant2: {\n    // The top.\n    hero: {\n      headline: "Hi",\n    },\n    faq: { q: "Why?" },\n  },\n  images: {'));
assert.equal(withGroup(`export const COPY_DE: Record<string, unknown> = {};`, "copy.de.ts", "variant2", { keys: ["hero"] }), null);
assert.match(withGroup(`export const COPY = {\n  a: { b: "x" },\n  variant2: { a: { b: "y" } }\n};`, "c.ts", "variant3", { rename: "variant2" })!, /variant2: \{ a: \{ b: "y" \} \},\n  variant3: \{ a: \{ b: "y" \} \}\n\}/);
assert.throws(() => withGroup(copy, "copy.ts", "hero", { keys: ["faq"] }), /already has a group/);

// pristine: the page back as it was, refusing what a variant can't be made from.
assert.throws(() => pristine(`export default function P() { return null; }`), /server/);
assert.throws(() => pristine(`"use client";\nexport default async function P() { return null; }`), /async/);
assert.throws(() => pristine(`"use client";\nexport default () => null;`), /named function/);
assert.equal(pristine(`"use client";\nexport default function P() { return null; }`).name, "P");

const slug = process.argv[2] ?? "lp-of-protein";
const workspace = join(process.env.HOME!, "Library/Studio/workspace");
const from = join(workspace, "prototypes", slug);
const home = join(workspace, "variant-check");
const folder = join(home, slug);
rmSync(home, { recursive: true, force: true });
mkdirSync(folder, { recursive: true });
for (const one of ["src", "public", "package.json", "tsconfig.json", "next-env.d.ts"]) if (existsSync(join(from, one))) cpSync(join(from, one), join(folder, one), { recursive: true });
symlinkSync(join(from, "node_modules"), join(folder, "node_modules"));

const tsc = () => {
  const run = spawnSync(join(folder, "node_modules/.bin/tsc"), ["--noEmit", "-p", "tsconfig.json", "--incremental", "false"], { cwd: folder, encoding: "utf8" });
  return run.stdout.split("\n").filter((line) => /error TS/.test(line));
};
const before = tsc();
console.log("type errors before:", before.length);

const production = join(workspace, "every-website-main");
const one = await makeVariant(folder, production, "original");
console.log("made", one.id, one.key, one.files.length, "files");
const two = await makeVariant(folder, production, one.id, "Taller hero");
console.log("made", two.id, two.label, two.files.length, "files");

const page = readFileSync(join(folder, "src/app/page.tsx"), "utf8");
assert.match(page, /^function \w+\(/m, "the original function is no longer the default export");
assert.equal((page.match(/studio:variants:start/g) ?? []).length, 1);
assert.match(page, /"variant-2".*"variant-3"/);
const studio = JSON.parse(readFileSync(join(folder, "public/studio.json"), "utf8"));
const control = studio.controls.find((item: { id: string }) => item.id === "frame");
assert.deepEqual(control.options.map((item: { value: string }) => item.value), ["original", "variant-2", "variant-3"]);
assert.equal(control.options[2].label, "Taller hero");
assert.equal(control.variants, true);
assert.match(readFileSync(join(folder, "src/lib/copy.ts"), "utf8"), /variant2: \{[\s\S]*variant3: \{/);
// The copies point at copies, and nothing of the original was written.
const copied = readFileSync(join(folder, "src/variants/variant-3/page.tsx"), "utf8");
assert.match(copied, /@\/variants\/variant-3\//);
assert.doesNotMatch(copied, /@\/variants\/variant-2\//);
const words = readFileSync(join(folder, "src/variants/variant-3/lib/lp-protein-sample.ts"), "utf8");
assert.match(words, /COPY\.variant3\.hero/, "the words are read from the variant's own group");
assert.doesNotMatch(words, /COPY\.(variant2|hero)\./);
assert.match(copied, /@\/variants\/variant-3\/lib\/lp-protein-sample/);
for (const file of ["src/components", "src/lib/copy.ts"]) assert.ok(existsSync(join(from, file)));
assert.equal(readFileSync(join(from, "src/app/page.tsx"), "utf8").includes("studio:variants"), false, "the real prototype was not touched");

const after = tsc();
console.log("type errors after:", after.length);
const fresh = after.filter((line) => !before.includes(line));
if (fresh.length) console.log(fresh.slice(0, 10).join("\n"));
assert.equal(fresh.length, 0, "the variants added type errors");
console.log("variant-copy: ok");
