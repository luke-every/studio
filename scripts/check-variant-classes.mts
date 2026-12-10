// Checks how a change made on one variant of a component made on the canvas is written: `npx tsx scripts/check-variant-classes.mts`.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { writeSourceEdits } from "../src/lib/registry/source-edits.ts";
import type { Edit } from "../src/lib/edits.ts";

const folder = mkdtempSync(join(tmpdir(), "variants-"));
const path = "src/components/forks/Badge/Badge.tsx";
const file = join(folder, path);
mkdirSync(join(file, ".."), { recursive: true });
writeFileSync(
  file,
  `export type BadgeVariant = "default" | "quiet";

export function Badge({ className = "", variant = "default" }: { className?: string; variant?: BadgeVariant }) {
  return (
    <div className={\`flex bg-foreground p-4 \${className}\`}>
      <p className="text-[40px]">hi</p>
    </div>
  );
}
`,
);
const colours = [{ name: "foreground", value: "#111111" }, { name: "white", value: "#ffffff" }];
const read = () => readFileSync(file, "utf8");
const locOf = (tag: string) => {
  const lines = read().split("\n");
  const line = lines.findIndex((one) => one.includes(`<${tag} `)) + 1;
  return `${path}:${line}:${lines[line - 1].indexOf(`<${tag}`) + 2}`;
};
const style = (tag: string, css: Record<string, string>, page: string): Edit => ({ kind: "style", selector: tag, css, loc: locOf(tag), page }) as Edit;

try {
  // On the quiet variant, the background: the shared class moves into the default's entry, and quiet takes the new one.
  let done = await writeSourceEdits(folder, [style("div", { "background-color": "#ffffff" }, "fork:badge#variant=quiet")], colours);
  assert.deepEqual(done.left, []);
  let now = read();
  assert.match(now, /const VARIANTS: Record<BadgeVariant, string> = \{\n {2}default: "bg-foreground",\n {2}quiet: "bg-white",\n\};\n\nexport function Badge/, now);
  assert.match(now, /<div className=\{`flex p-4 \$\{VARIANTS\[variant\]\} \$\{className\}`\}>/, now);

  // On the component's own drawing (the default), the words' size: a map for that element, the plain class list becoming a template.
  done = await writeSourceEdits(folder, [style("p", { "font-size": "24px" }, "fork:badge")], colours);
  assert.deepEqual(done.left, []);
  now = read();
  assert.match(now, /const P_VARIANTS: Record<BadgeVariant, string> = \{\n {2}default: "(text-2xl|text-\[24px\])( tracking-\[[^\]]+\])?",\n {2}quiet: "text-\[40px\]",\n\};/, now);
  assert.match(now, /<p className=\{`\$\{P_VARIANTS\[variant\]\}`\}>hi<\/p>/, now);

  // Quiet's padding: its entry takes it, the default's keeps the shared one, and nothing is shared that two classes would fight over.
  done = await writeSourceEdits(folder, [style("div", { "padding-top": "8px", "padding-bottom": "8px", "padding-left": "8px", "padding-right": "8px" }, "fork:badge#variant=quiet")], colours);
  assert.deepEqual(done.left, []);
  now = read();
  assert.match(now, /default: "bg-foreground p-4",\n {2}quiet: "bg-white p-2",/, now);
  assert.match(now, /<div className=\{`flex \$\{VARIANTS\[variant\]\} \$\{className\}`\}>/, now);

  // A change on the default only touches the default.
  done = await writeSourceEdits(folder, [style("div", { "background-color": "#ffffff" }, "fork:badge")], colours);
  now = read();
  assert.match(now, /default: "p-4 bg-white",\n {2}quiet: "bg-white p-2",/, now);

  // One side pair on the default, over a shorthand that sets all four: the shorthand is split, never left under the new classes.
  done = await writeSourceEdits(folder, [style("div", { "padding-left": "48px", "padding-right": "48px" }, "fork:badge")], colours);
  now = read();
  assert.match(now, /default: "py-4 bg-white px-12",/, now);
  assert.doesNotMatch(now, /default: "[^"]*\bp-4\b/, now);
  console.log("variant classes: ok");
} finally {
  rmSync(folder, { recursive: true, force: true });
}
