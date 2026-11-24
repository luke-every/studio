/**
 * Where each of the studio's type sizes is used: how many elements carry it, on what kind of element, and a few real words set in it. Read from the code with the
 * TypeScript compiler (the same one that reads a component's props), so a class inside a template or beside others is found as the browser would find it. A size
 * only counts as written plainly (`text-12`), not under a breakpoint (`lg:text-12`): that is another place to look, not another use. A step is named by its size in pixels.
 */
export const STEPS = ["11", "12", "14", "16", "18", "20", "24", "32", "48"] as const;
export type Step = (typeof STEPS)[number];

export type StepUsage = {
  /** Elements that carry the size. */
  uses: number;
  /** By kind of element: `h1`, `p`, `button`, or `other` for the rest. */
  byTag: Record<string, number>;
  /** Real words set in it, from different files. */
  examples: { text: string; file: string }[];
};

const KINDS = new Set(["h1", "h2", "h3", "h4", "h5", "h6", "p", "button", "a", "label", "input", "textarea", "select"]);
const CLASS = new RegExp(`(?:^|[\\s"'\`{(])text-(${STEPS.join("|")})(?![\\w-])`, "g");

export async function readTypeUsage(files: Map<string, string>): Promise<Record<Step, StepUsage>> {
  const mod = await import("typescript");
  // Node gives the compiler as `default`, a bundler as the module itself.
  const ts = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const usage = Object.fromEntries(STEPS.map((step) => [step, { uses: 0, byTag: {}, examples: [] } as StepUsage])) as Record<Step, StepUsage>;

  for (const [path, text] of files) {
    if (!path.endsWith(".tsx")) continue;
    const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    const visit = (node: import("typescript").Node) => {
      const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
      if (opening) {
        const attribute = opening.attributes.properties.find((one) => ts.isJsxAttribute(one) && one.name.getText() === "className");
        const written = attribute ? attribute.getText() : "";
        const tag = opening.tagName.getText();
        const kind = KINDS.has(tag) ? tag : "other";
        const found = new Set<Step>();
        for (const match of written.matchAll(CLASS)) found.add(match[1] as Step);
        if (found.size) {
          const words = ts.isJsxElement(node)
            ? node.children
                .filter(ts.isJsxText)
                .map((child) => child.text.replace(/\s+/g, " ").trim())
                .find((one) => one.length >= 3 && one.length <= 60 && /[A-Za-z]{3}/.test(one))
            : undefined;
          for (const step of found) {
            const row = usage[step];
            row.uses += 1;
            row.byTag[kind] = (row.byTag[kind] ?? 0) + 1;
            if (words && row.examples.length < 3 && !row.examples.some((one) => one.file === path || one.text === words)) row.examples.push({ text: words, file: path });
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  return usage;
}
