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
