import { humanise, type Snapshot } from "./storyblok.ts";

/**
 * Which of a page's components are known to Storyblok and have a block on the story, and which are new. The component map (`component-map.json` in
 * team-conventions) says, for each Storyblok component, what code draws it and which of its fields are copy. A page's components, in order, are paired
 * with the story's blocks of the same component, in order: the second pillars on the page with the second pillars block on the story. A pair needs
 * nothing from anybody. What doesn't pair, and what changed in the schema, is listed for somebody to approve. Plain functions, so it is checked
 * without a network (scripts/check-storyblok.mjs).
 */

export type MapComponent = { copyFields: string[]; exports?: string[] };
export type ComponentMap = { components: Record<string, MapComponent>; templateTags?: string[] };

export type StoryBlock = { component: string; uid: string; label: string; /** How many blocks it sits inside: 0 for the page's own. A block inside another (a button in the hero, a market's subscribe section) is only paired, never reported as unused. */ depth: number };

export type Need = {
  kind: "new-component" | "no-block" | "block-only-in-story" | "field-added" | "field-removed";
  /** The component as Storyblok names it, or the page's tag for a new one. */
  component: string;
  /** What it is, in words, and what to do. */
  note: string;
  /** The tag the page draws it with, to show it. */
  tag: string;
};
export type Ready = { component: string; label: string; uid: string; fields: number; /** The tag the page draws it with, to show it. */ tag: string };
export type PairingReport = { ready: Ready[]; needs: Need[] };

/** The components that live in a global story, not on a page's own, and those that only hold others. Neither is paired. */
const GLOBAL = new Set(["Header", "Footer"]);
const WRAPPERS = new Set(["market_specific_component", "ab_component", "ab_component_specific", "reference_component"]);

type Json = unknown;
const isObject = (value: Json): value is Record<string, Json> => typeof value === "object" && value !== null && !Array.isArray(value);

/** The blocks a story holds, in the order it holds them, at any depth: the page's own components, not the small parts inside them (`subcomponent_…`). */
export function storyBlocks(content: Json): StoryBlock[] {
  const found: StoryBlock[] = [];
  const walk = (node: Json, root: boolean, depth: number) => {
    if (Array.isArray(node)) return node.forEach((item) => walk(item, false, depth));
    if (!isObject(node)) return;
    const component = typeof node.component === "string" ? node.component : null;
    const uid = typeof node._uid === "string" ? node._uid : null;
    if (!root && component && uid && !component.startsWith("subcomponent_")) {
      const name = ["title", "headline", "name", "eyebrow"].map((field) => (typeof node[field] === "string" ? (node[field] as string).trim() : "")).find(Boolean);
      found.push({ component, uid, depth, label: name ? `${humanise(component)} (${name.slice(0, 40)})` : humanise(component) });
    }
    const inside = !root && component && uid && !component.startsWith("subcomponent_") ? depth + 1 : depth;
    for (const [key, value] of Object.entries(node)) if (typeof value === "object" && value !== null && !/__i18n__/.test(key)) walk(value, false, inside);
  };
  walk(content, true, 0);
  return found;
}

/** A page's tags, in order, with where each was imported from: what the page is made of. */
export async function pageTags(source: string): Promise<{ tag: string; from?: string; wraps?: boolean }[]> {
  const ts = await import("typescript");
  const file = ts.createSourceFile("page.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const from = new Map<string, string>();
  for (const statement of file.statements) {
    if (!ts.isImportDeclaration(statement) || !ts.isStringLiteral(statement.moduleSpecifier)) continue;
    const clause = statement.importClause;
    if (clause?.name) from.set(clause.name.text, statement.moduleSpecifier.text);
    if (clause?.namedBindings && ts.isNamedImports(clause.namedBindings)) for (const one of clause.namedBindings.elements) from.set(one.name.text, statement.moduleSpecifier.text);
  }
  const tags: { tag: string; from?: string; wraps?: boolean }[] = [];
  const visit = (node: import("typescript").Node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(file);
      // A tag with other components inside it holds the page together (a variant of the prototype, a layout); it isn't a section of it.
      const wraps = ts.isJsxOpeningElement(node) && ts.isJsxElement(node.parent) && node.parent.children.some((child) => ts.isJsxElement(child) || ts.isJsxSelfClosingElement(child));
      if (/^[A-Z]\w*$/.test(tag)) tags.push({ tag, from: from.get(tag), wraps });
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return tags;
}

export function checkPairing(input: { tags: { tag: string; from?: string; wraps?: boolean }[]; story: StoryBlock[]; map: ComponentMap; snapshot: Snapshot | null }): PairingReport {
  const { map, snapshot } = input;
  const known = new Map<string, string>();
  for (const [name, one] of Object.entries(map.components)) for (const tag of one.exports ?? []) known.set(tag, name);
  const seenInTemplates = new Set(map.templateTags ?? []);

  const needs: Need[] = [];
  const page: { component: string; tag: string }[] = [];
  for (const { tag, from, wraps } of input.tags) {
    if (wraps) continue;
    const component = known.get(tag);
    if (component) page.push({ component, tag });
    // A section of the website's own that no template uses and the map doesn't know: a new design.
    else if (from?.startsWith("@/components/") && !seenInTemplates.has(tag)) needs.push({ kind: "new-component", component: tag, note: `Not in Storyblok yet, so its words stay out`, tag });
  }

  const onPage = page.filter((one) => !GLOBAL.has(one.component));
  const inStory = input.story.filter((block) => !GLOBAL.has(block.component) && !WRAPPERS.has(block.component));
  const taken = new Map<string, number>();
  const ready: Ready[] = [];
  const paired = new Set<string>();
  for (const { component, tag } of onPage) {
    const place = taken.get(component) ?? 0;
    taken.set(component, place + 1);
    const block = inStory.filter((one) => one.component === component)[place];
    if (block) {
      paired.add(component);
      ready.push({ component, label: block.label, uid: block.uid, fields: map.components[component]?.copyFields.length ?? 0, tag });
    } else needs.push({ kind: "no-block", component, note: `The story has no block for it yet, so its words stay out`, tag });
  }
  // Blocks the story has that the page doesn't use (by component, so the count matters).
  const used = new Map<string, number>();
  for (const { component } of onPage) used.set(component, (used.get(component) ?? 0) + 1);
  const left = new Map<string, number>();
  for (const block of inStory) {
    const index = left.get(block.component) ?? 0;
    left.set(block.component, index + 1);
    if (block.depth === 0 && index >= (used.get(block.component) ?? 0) && map.components[block.component]) needs.push({ kind: "block-only-in-story", component: block.component, note: `On the story but not on the page`, tag: block.label });
  }

  // The schema moved since the map was made: a copy field Storyblok has that the map doesn't, or the other way round.
  for (const component of paired) {
    const mapped = new Set(map.components[component]?.copyFields ?? []);
    const live = snapshot?.components[component];
    if (!live) continue;
    const now = Object.entries(live).filter(([, one]) => one.flag !== "skip").map(([field]) => field);
    const added = now.filter((field) => !mapped.has(field));
    const removed = [...mapped].filter((field) => !(field in live));
    if (added.length) needs.push({ kind: "field-added", component, note: `${humanise(component)}: ${added.map(humanise).join(", ")} added in Storyblok`, tag: onPage.find((one) => one.component === component)?.tag ?? component });
    if (removed.length) needs.push({ kind: "field-removed", component, note: `${humanise(component)}: ${removed.map(humanise).join(", ")} no longer in Storyblok`, tag: onPage.find((one) => one.component === component)?.tag ?? component });
  }
  return { ready, needs };
}
