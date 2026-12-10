// Checks render-fork.mjs on a made-up prototype: a component made on the canvas that uses another, with props, a map of variants, template literals and `cn`.
// Run: node scripts/check-render-fork.mjs
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import assert from "node:assert/strict";
import { renderMade } from "./render-fork.mjs";
import { snapshotSection } from "./extract-section.mjs";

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
  assert.ok(html.startsWith('<div data-stage style="display:block"><div data-studio-loc="src/components/forks/Card/Card.tsx:6:6" class="flex flex-col gap-4">'), html);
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

  // Not made on the canvas: not drawn here.
  assert.equal(await renderMade(dir, "other", () => ""), null);
  console.log("render-fork: ok");
} finally {
  rmSync(dir, { recursive: true, force: true });
}
