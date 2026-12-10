// Checks render-fork.mjs on a made-up prototype: a component made on the canvas that uses another, with props, a map of variants, template literals and `cn`.
// Run: node scripts/check-render-fork.mjs
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { renderMade } from "./render-fork.mjs";
import { snapshotSection } from "./extract-section.mjs";
import { addVariant, exposeText } from "./made-edits.mjs";

const dir = mkdtempSync(join(tmpdir(), "render-fork-"));
const write = (path, text) => {
  mkdirSync(join(dir, path, ".."), { recursive: true });
  writeFileSync(join(dir, path), text);
};
try {
  write(".studio/forks.json", JSON.stringify({
    badge: { folder: "Badge", file: "Badge", exportName: "Badge", from: { source: "canvas" } },
    card: { folder: "Card", file: "Card", exportName: "Card", from: { source: "canvas" } },
    other: { folder: "Other", file: "Other", exportName: "Other", from: { source: "project:x" } },
  }));
  write("src/lib/utils.ts", "export function cn(...a: string[]) { return a.join(' '); }\n");
  write("src/components/forks/Badge/Badge.tsx", `import { cn } from "@/lib/utils";

const VARIANTS = {
  primary: "bg-foreground text-background",
  quiet: "bg-surface text-foreground",
} as const;

export function Badge({ className = "", variant = "primary", label = "New" }: { className?: string; variant?: keyof typeof VARIANTS; label?: string }) {
  return (
    <span className={cn("rounded-full px-2", VARIANTS[variant], className)}>{label}</span>
  );
}
`);
  write("src/components/forks/Card/Card.tsx", `import { Badge } from "@/components/forks/Badge/Badge";

export function Card({ className = "", title = "Hello" }: { className?: string; title?: string }) {
  const tone = title === "Hello" ? "text-foreground" : "text-muted";
  return (
    <div className={\`flex flex-col gap-4 \${className}\`}>
      <p className={tone}>
        {title}
      </p>
      <Badge variant="quiet" className="self-start" />
      {/* A comment draws nothing */}
      {title !== "Hello" && <em>away</em>}
      <img src="/a.png" alt="" />
    </div>
  );
}
`);

  const card = await renderMade(dir, "card", (file) => `/font/${file}`);
  const html = card.html;
  assert.ok(html.startsWith('<div data-stage data-studio-page="fork:card" '), html);
  assert.ok(html.includes('style="display:block;width:max-content"><div data-studio-loc="src/components/forks/Card/Card.tsx:6:6" class="flex flex-col gap-4">'), html);
  assert.ok(html.includes('<p data-studio-loc="src/components/forks/Card/Card.tsx:7:8" class="text-foreground">Hello</p>'), html);
  // The badge: drawn from its own file where it is used, its root marked as an instance (where it is used, its name, its plain props), its classes merged.
  assert.ok(html.includes('<span data-studio-loc="src/components/forks/Card/Card.tsx:10:8" data-studio-component="Badge" data-studio-instance data-studio-props="{&quot;variant&quot;:&quot;quiet&quot;}" class="rounded-full px-2 bg-surface text-foreground self-start">New</span>'), html);
  assert.ok(html.includes('<img data-studio-loc="src/components/forks/Card/Card.tsx:13:8" src="/a.png" alt="">'), html);
  assert.ok(!html.includes("comment"), html);
  assert.deepEqual(card.files.sort(), ["src/components/forks/Badge/Badge.tsx", "src/components/forks/Card/Card.tsx"]);

  // Props given to an instance: the default is replaced, and what depends on it follows.
  const other = await renderMade(dir, "card", () => "", { title: "Bye" });
  assert.ok(other.html.includes('class="text-muted">Bye</p>'), other.html);
  assert.ok(other.html.includes('<em data-studio-loc="src/components/forks/Card/Card.tsx:12:30">away</em>'), other.html);
  assert.ok(!html.includes("<em"), html);

  // Drawn on its own, the badge's elements are its own: no instance mark, its own lines.
  const badge = await renderMade(dir, "badge", () => "", { variant: "primary" });
  assert.ok(badge.html.includes('<span data-studio-loc="src/components/forks/Badge/Badge.tsx:10:6" class="rounded-full px-2 bg-foreground text-background">New</span>'), badge.html);
  // Its props, as its panel shows them: the variant's options come from its type. The default variant is the component's own page; another is that variant's.
  assert.ok(badge.html.includes('data-studio-page="fork:badge"'), badge.html);
  const spec = JSON.parse(/data-studio-spec="([^"]*)"/.exec(badge.html)[1].replace(/&quot;/g, '"'));
  assert.deepEqual(spec.map((one) => [one.name, one.kind, one.options, one.value]), [["variant", "options", ["primary", "quiet"], "primary"], ["label", "string", undefined, "New"]]);
  const quiet = await renderMade(dir, "badge", () => "", { variant: "quiet" });
  assert.ok(quiet.html.includes('data-studio-page="fork:badge#variant=quiet"'), quiet.html);

  // A frame holding the badge, made a component: the badge is imported and used by name, the root takes the classes it is given, and it draws.
  const records = JSON.parse(readFileSync(join(dir, ".studio/forks.json"), "utf8"));
  const made = snapshotSection({ dir, loc: "", name: "Panel", markup: '<div className="flex gap-2">\n  <StudioFork id="badge" className="self-stretch" />\n</div>', records });
  const written = readFileSync(join(dir, "src/components/forks", made.record.folder, `${made.record.file}.tsx`), "utf8");
  assert.ok(written.includes('import { Badge } from "@/components/forks/Badge/Badge";'), written);
  assert.ok(written.includes("export function Panel({ className = \"\" }: { className?: string })"), written);
  assert.ok(written.includes("<div className={`flex gap-2 ${className}`}>"), written);
  assert.ok(written.includes('<Badge className="self-stretch" />'), written);
  writeFileSync(join(dir, ".studio/forks.json"), JSON.stringify({ ...records, [made.id]: made.record }));
  const panel = await renderMade(dir, made.id, () => "", { className: "w-full" });
  assert.ok(panel.html.includes('class="flex gap-2 w-full"'), panel.html);
  assert.ok(panel.html.includes('data-studio-component="Badge" data-studio-instance'), panel.html);
  assert.equal(snapshotSection({ dir, loc: "", name: "Gone", markup: '<div>\n  <StudioFork id="nope" />\n</div>', records }).error?.startsWith("A component inside it"), true);

  // Words typed over in an instance become a prop of the component, its old words the default; then a variant is added.
  write("src/components/forks/Pill/Pill.tsx", `export function Pill() {\n  return (\n    <p className="px-2">\n      Get started\n    </p>\n  );\n}\n`);
  const withPill = { ...JSON.parse(readFileSync(join(dir, ".studio/forks.json"), "utf8")), pill: { folder: "Pill", file: "Pill", exportName: "Pill", from: { source: "canvas" } } };
  writeFileSync(join(dir, ".studio/forks.json"), JSON.stringify(withPill));
  assert.deepEqual(exposeText(dir, "pill", "src/components/forks/Pill/Pill.tsx:3:6", "Get started"), { name: "getStarted" });
  let pill = readFileSync(join(dir, "src/components/forks/Pill/Pill.tsx"), "utf8");
  assert.ok(pill.includes('export function Pill({ getStarted = "Get started" }: { getStarted?: string }) {'), pill);
  assert.ok(pill.includes("{getStarted}"), pill);
  assert.deepEqual(exposeText(dir, "pill", "src/components/forks/Pill/Pill.tsx:3:6", "Get started"), { name: "getStarted" }, "already a prop: the same one");
  assert.ok((await renderMade(dir, "pill", () => "", { getStarted: "Go" })).html.includes(">Go</p>"));
  assert.deepEqual(addVariant(dir, "pill", "quiet"), { variants: ["default", "quiet"] });
  pill = readFileSync(join(dir, "src/components/forks/Pill/Pill.tsx"), "utf8");
  assert.ok(pill.startsWith('export type PillVariant = "default" | "quiet";\n\nexport function Pill({ getStarted = "Get started", variant = "default" }: { getStarted?: string; variant?: PillVariant }) {'), pill);
  assert.equal(addVariant(dir, "pill", "quiet").error, "There's already a variant called quiet.");
  // A map of classes by variant gains the new one, as the default looks.
  writeFileSync(join(dir, "src/components/forks/Pill/Pill.tsx"), pill.replace("export function", 'const VARIANTS: Record<PillVariant, string> = {\n  default: "bg-foreground",\n  quiet: "bg-white",\n};\n\nexport function'));
  assert.deepEqual(addVariant(dir, "pill", "loud"), { variants: ["default", "quiet", "loud"] });
  pill = readFileSync(join(dir, "src/components/forks/Pill/Pill.tsx"), "utf8");
  assert.ok(pill.includes('export type PillVariant = "default" | "quiet" | "loud";'), pill);
  assert.ok(pill.includes('  quiet: "bg-white",\n  loud: "bg-foreground",\n};'), pill);
  const pillSpec = JSON.parse(/data-studio-spec="([^"]*)"/.exec((await renderMade(dir, "pill", () => "")).html)[1].replace(/&quot;/g, '"'));
  assert.deepEqual(pillSpec.find((one) => one.name === "variant").options, ["default", "quiet", "loud"]);

  // Not made on the canvas: not drawn here.
  assert.equal(await renderMade(dir, "other", () => ""), null);
  console.log("render-fork: ok");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
