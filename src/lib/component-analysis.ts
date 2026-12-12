import type { PropSpec } from "@/lib/design-system/props";

/**
 * What can be told about a component from its source alone, with no files read and nothing run: what sort of thing it is, the other components it draws, the states its
 * code gives it, and how its props changed against another copy. Pure, so it can be checked on its own (`scripts/check-components.mts`); `registry/components.ts`
 * reads the files and puts the answers together.
 */
export type Pseudo = "hover" | "focus" | "active" | "disabled";
/** Two plain facts decide what is shown for a component: `interactive` (it has states to show) and `data` (it loads something, so the stand-ins are listed). */
export type Traits = { interactive: boolean; data: boolean; /** The components it draws that come from this project or the design system. */ uses: string[]; /** The states its styles give it (`hover:` and the like). */ pseudo: Pseudo[] };
export type PropChange = { name: string; before: PropSpec; after: PropSpec; /** What differs: `options`, `kind` or `optional`. */ what: ("options" | "kind" | "optional")[] };
export type PropsDiff = { added: PropSpec[]; removed: PropSpec[]; changed: PropChange[] };
export type ComponentState = { label: string; props: Record<string, string | boolean>; pseudo?: Pseudo };

/** The most states listed for one component: more than that is a matrix, not a list. */
export const MOST_STATES = 16;

/** Comments out of the way, so a word in one is not taken for code. */
const withoutComments = (source: string) => source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/^\s*\/\/.*$/gm, "");

const PSEUDO: [Pseudo, RegExp][] = [
  ["hover", /(?:^|[\s"'`:])(?:group-|peer-)?hover:/],
  ["focus", /(?:^|[\s"'`:])(?:group-|peer-)?focus(?:-visible|-within)?:/],
  ["active", /(?:^|[\s"'`:])active:/],
  ["disabled", /(?:^|[\s"'`:])disabled:|aria-disabled/],
];
const INTERACTIVE = /\b(?:useState|useReducer)\b|\bon(?:Click|Change|Submit|KeyDown|KeyUp|Input|PointerDown|Press|Toggle|Select)\s*=|<(?:button|input|select|textarea|form|details|summary)\b|role="(?:button|tab|switch|checkbox|menuitem|radio)"/;
const DATA = /\bfetch\(|\buse(?:Query|SWR|Swr|Suspense\w*)\w*\(|\bawait\s|\basync\s+function|from\s+["']@\/lib\/(?:api|shopify|storyblok|cart|products?)\b|\buse(?:Cart|Product|Shopify)\w*\(/;

/** The components a file draws: the capitalised names it imports from the project or the design system and then uses as an element. */
export function usesOf(source: string): string[] {
  const code = withoutComments(source);
  const found = new Set<string>();
  for (const match of code.matchAll(/import\s+(?:(\w+)\s*,?\s*)?(?:\{([^}]*)\})?\s*from\s*["'](?:@\/components\/|\.{1,2}\/)[^"']*["']/g)) {
    const names = [match[1], ...(match[2] ?? "").split(",").map((part) => part.split(/\s+as\s+/).pop()?.trim())];
    for (const name of names) if (name && /^[A-Z]/.test(name) && new RegExp(`<${name}[\\s/>]`).test(code)) found.add(name);
  }
  return [...found];
}

export function traitsOf(source: string): Traits {
  const code = withoutComments(source);
  const pseudo = PSEUDO.filter(([, test]) => test.test(code)).map(([name]) => name);
  return { interactive: INTERACTIVE.test(code) || pseudo.length > 0, data: DATA.test(code), uses: usesOf(source), pseudo };
}

/** The states its code gives it: each option of a prop, each switch turned on, and the states its styles name. One change from the default at a time, never every combination. */
export function statesOf(props: PropSpec[], pseudo: Pseudo[]): ComponentState[] {
  const states: ComponentState[] = [];
  for (const prop of props) {
    if (prop.kind === "options" && (prop.options?.length ?? 0) > 1) for (const option of prop.options ?? []) states.push({ label: `${prop.name}: ${option}`, props: { [prop.name]: option } });
    else if (prop.kind === "boolean") states.push({ label: prop.name, props: { [prop.name]: true } });
  }
  for (const name of pseudo) states.push({ label: name[0].toUpperCase() + name.slice(1), props: {}, pseudo: name });
  return states.slice(0, MOST_STATES);
}

/** How one copy's props differ from another's, by name. */
export function diffProps(before: PropSpec[], after: PropSpec[]): PropsDiff {
  const was = new Map(before.map((prop) => [prop.name, prop]));
  const now = new Map(after.map((prop) => [prop.name, prop]));
  const changed: PropChange[] = [];
  for (const [name, next] of now) {
    const prev = was.get(name);
    if (!prev) continue;
    const what: PropChange["what"] = [];
    if (prev.kind !== next.kind) what.push("kind");
    if (JSON.stringify(prev.options ?? []) !== JSON.stringify(next.options ?? [])) what.push("options");
    if (prev.optional !== next.optional) what.push("optional");
    if (what.length) changed.push({ name, before: prev, after: next, what });
  }
  return { added: after.filter((prop) => !was.has(prop.name)), removed: before.filter((prop) => !now.has(prop.name)), changed };
}

/** Whether a diff says anything. */
export const diffIsEmpty = (diff: PropsDiff) => !diff.added.length && !diff.removed.length && !diff.changed.length;

/** Whether two copies of a component are the same code: whitespace is not a change, and nor are the words between tags (copy is the designer's to edit, not a component's change). */
export const sameCode = (a: string, b: string) => {
  const bare = (source: string) => source.replace(/>([^<>{}]+)</g, "><").replace(/\s+/g, " ").trim();
  return bare(a) === bare(b);
};

/** The words a component puts in front of people: those written in it, and the lines of `copy.ts` it reads (by key, as `product_hero_v2.cta[0].title`). */
export type Strings = { words: string[]; keys: string[] };

const INVISIBLE = /[\u200b-\u200f\u2060-\u2064\ufeff]/g;

/**
 * Read from the code's own syntax, so a type that happens to sit between two angle brackets is not taken for words: text between tags, a string written as an element's content,
 * the attributes people read or hear (`alt`, `title`, `placeholder`, `aria-label`, `label`), and each `COPY.…` it reads, as far as the key is written out (a key made at run time stops there).
 */
export async function stringsOf(source: string): Promise<Strings> {
  const mod = await import("typescript");
  const ts = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const file = ts.createSourceFile("component.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const words: string[] = [];
  const keys: string[] = [];
  const add = (text: string) => {
    const clean = text.replace(INVISIBLE, "").replace(/\s+/g, " ").trim();
    if (clean && /[\p{L}\p{N}]/u.test(clean) && !words.includes(clean)) words.push(clean);
  };
  const READ = new Set(["alt", "title", "placeholder", "aria-label", "label"]);
  // `a.b[0].c` read from the outside in, down to the name it starts at.
  const pathOf = (node: import("typescript").Expression): string | null => {
    const parts: string[] = [];
    let at: import("typescript").Expression = node;
    for (;;) {
      if (ts.isPropertyAccessExpression(at)) {
        parts.unshift(`.${at.name.text}`);
        at = at.expression;
      } else if (ts.isElementAccessExpression(at)) {
        const arg = at.argumentExpression;
        // Made at run time: what is written after it can't be told, so the key is what comes before.
        if (ts.isNumericLiteral(arg)) parts.unshift(`[${arg.text}]`);
        else if (ts.isStringLiteralLike(arg)) parts.unshift(`.${arg.text}`);
        else parts.length = 0;
        at = at.expression;
      } else break;
    }
    return ts.isIdentifier(at) && at.text === "COPY" ? parts.join("").replace(/^\./, "") : null;
  };
  const visit = (node: import("typescript").Node) => {
    if (ts.isJsxText(node)) add(node.text);
    else if (ts.isJsxAttribute(node) && READ.has(node.name.getText(file)) && node.initializer && ts.isStringLiteral(node.initializer)) add(node.initializer.text);
    else if (ts.isJsxExpression(node) && node.expression && ts.isStringLiteralLike(node.expression)) add(node.expression.text);
    if (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
      const key = pathOf(node);
      if (key !== null) {
        if (key && !keys.includes(key)) keys.push(key);
        return;
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return { words, keys };
}

/** Values written outside the system's scale: a colour that is not a token, and a size that is not a step of the scale. */
export type OffSystem = { colours: string[]; sizes: string[] };

export function offSystemOf(source: string): OffSystem {
  const code = withoutComments(source);
  const unique = (list: string[]) => [...new Set(list)].slice(0, 40);
  return {
    colours: unique([
      ...[...code.matchAll(/[\w:/-]*-\[(?:#[0-9a-fA-F]{3,8}|(?:rgba?|hsla?|lab|oklab|oklch)\([^\]]*\))\]/g)].map((match) => match[0]),
      ...[...code.matchAll(/["'`](#[0-9a-fA-F]{6,8})["'`]/g)].map((match) => match[1]),
    ]),
    // Type (text size, line height, letter spacing) is read as a text layer against the styles, so it is not listed here too.
    sizes: unique([...code.matchAll(/[\w:/-]*-\[-?[\d.]+(?:px|rem)\]/g)].map((match) => match[0]).filter((one) => !/^(?:[a-z0-9-]+:)*(?:text|leading|tracking)-\[/.test(one))),
  };
}

/** Where a component is drawn: the file and line, and the element it comes after, as the code is written (each element opening on a line of its own, indented by depth). */
export type Usage = { line: number; after?: string };

export function usageOf(source: string, name: string): Usage[] {
  // Comments blanked, not removed, so lines stay where they are.
  const lines = source.replace(/\/\*[\s\S]*?\*\//g, (comment) => comment.replace(/[^\n]/g, " ")).split("\n");
  const indent = (line: string) => line.length - line.trimStart().length;
  const found: Usage[] = [];
  lines.forEach((line, at) => {
    if (!new RegExp(`^\\s*<${name}[\\s/>]`).test(line)) return;
    const depth = indent(line);
    let after: string | undefined;
    for (let up = at - 1; up >= 0; up--) {
      const text = lines[up];
      if (!text.trim()) continue;
      // A line less deep than this one is what holds it: nothing came before it here.
      if (indent(text) < depth) break;
      if (indent(text) === depth) {
        const opening = /^\s*<([A-Za-z][\w.]*)[\s/>]/.exec(text);
        if (opening) {
          after = opening[1];
          break;
        }
      }
    }
    found.push({ line: at + 1, ...(after ? { after } : {}) });
  });
  return found;
}

/** One line of a comparison between two versions of a file: added, removed, or kept for context; a gap stands for lines left out between changes. */
export type DiffLine = { kind: "add" | "del" | "same" | "gap"; text: string; /** The line's number in the newer file. */ line?: number };

/** The lines that differ between two texts, each change with a little around it. Too long to compare line by line, it says so in one gap. */
export function lineDiff(before: string, after: string, context = 2): DiffLine[] {
  const a = before.split("\n");
  const b = after.split("\n");
  if (a.length > 1500 || b.length > 1500) return [{ kind: "gap", text: "Too long to compare line by line" }];
  const longest: number[][] = Array.from({ length: a.length + 1 }, () => new Array<number>(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--) for (let j = b.length - 1; j >= 0; j--) longest[i][j] = a[i] === b[j] ? longest[i + 1][j + 1] + 1 : Math.max(longest[i + 1][j], longest[i][j + 1]);
  const all: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) all.push({ kind: "same", text: a[i++], line: ++j });
    else if (longest[i + 1][j] >= longest[i][j + 1]) all.push({ kind: "del", text: a[i++] });
    else all.push({ kind: "add", text: b[j], line: ++j });
  }
  while (i < a.length) all.push({ kind: "del", text: a[i++] });
  while (j < b.length) all.push({ kind: "add", text: b[j], line: ++j });
  const near = all.map((one, at) => one.kind !== "same" || all.slice(Math.max(0, at - context), at + context + 1).some((other) => other.kind !== "same"));
  const out: DiffLine[] = [];
  let skipped = false;
  all.forEach((one, at) => {
    if (!near[at]) {
      skipped = true;
      return;
    }
    if (skipped && out.length) out.push({ kind: "gap", text: "" });
    skipped = false;
    out.push(one);
  });
  return out;
}
