import { jsxOf } from "@/lib/jsx-snapshot";
import { clamp, stateOf, type Box, type Reach, type Spot } from "@/lib/anchor";
import type { Anchor } from "@/lib/comments";
import { selectorFor } from "@/lib/edit-dom";
import type { Snapshot } from "@/lib/dom-snapshot";
import { nameOfElement, treeOfRoot } from "@/lib/page-tree";
import { readInstance } from "@/lib/detach-instance";
import { dragEnd, dragMove, dragStart } from "@/lib/drag-move";
import { describePart } from "@/lib/edit-part";
import { commonElement, sectionBox, uniqueTextNodes, unionBox } from "@/lib/section-box";

import type { FramePage } from "./frame-page";

/**
 * A static copy of a page (see lib/dom-snapshot.ts), answering the canvas's questions the way a live page does (see
 * `FramePage`), with no page to ask.
 *
 * What is under a point is worked out from the geometry recorded when the copy was read: every element's box in the
 * page's own pixels, and how they nest. Nothing is measured on the copy itself, so it makes no difference how far it is
 * scaled or where it sits on the canvas, and nothing here has to get past `pointer-events` or lift anything inert. The rules
 * are the page-side ones in `lib/anchor.ts` (`elementAt`, `topGroup`, `groupsIn`) and `lib/edit-part.ts` (`reachFrom`,
 * `hoverBox`), written over the recorded boxes; an element is the one whose copy carries `data-ix` with its number.
 *
 * Hovering and picking a part (for the edit panel) are answered. Placing a comment and the rest say they can't (null), which is
 * what a page with nothing at the point says: those still need the live page. A part is described from the copy's own elements,
 * with its pixels turned back into the page's (see `describePart`) and its tokens as read when it was copied.
 */
const MAX_GROUPS = 24;

/**
 * A copy's shadow root as the document the edit painter and the typing-over code look things up in. They only ever look an
 * element up by selector (`querySelector`) and put a style in the head, so that is all it answers, and everything it reaches is
 * inside the copy: nothing painted through it can land on the studio. A path from `body` starts at the copy's root instead.
 */
const documents = new WeakMap<ShadowRoot, Document>();
export function copyDocument(shadow: ShadowRoot): Document {
  // One for each copy, however often it is asked for: a drag in progress is kept by it (see `drag-move.ts`).
  const known = documents.get(shadow);
  if (known) return known;
  const made = {
    querySelector: (selector: string) => shadow.querySelector(selector.replace(/^body\b/, "[data-studio-root]")),
    body: shadow.host,
    head: shadow,
    createElement: (tag: string) => document.createElement(tag),
    // Reading the words of the copy (to find a line by its tag): from `body`, which is the host, it goes into the copy itself, not the host's own (empty) children.
    createTreeWalker: (root: Node, what?: number, filter?: NodeFilter | null) => document.createTreeWalker(root === shadow.host ? shadow : root, what, filter),
  } as unknown as Document;
  documents.set(shadow, made);
  return made;
}

/** An element's words as the live page would give them for an anchor's `text`: the copy's `x-pseudo` marks (generated content) aren't the page's own words. */
const wordsOf = (element: Element) => {
  const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
  let text = "";
  for (let node = walker.nextNode(); node; node = walker.nextNode()) if (!node.parentElement?.closest("x-pseudo")) text += node.textContent ?? "";
  return text.replace(/\s+/g, " ").trim().slice(0, 60);
};

/**
 * Where every element of a styled copy (see `Snapshot.css`) is at the width it is drawn at, in its own pixels: a copy that lays itself out has
 * no recorded boxes to go by, so they are read from it, once, and divided by however far the canvas has scaled it. A copy that is culled
 * (`visibility: hidden`, see the canvas) is shown for the moment it takes.
 */
export function measureCopy(shadow: ShadowRoot): { width: number; height: number; boxes: Map<number, number[]>; visible: Set<number> } {
  const host = shadow.host as HTMLElement;
  const held = host.style.visibility;
  host.style.visibility = "visible";
  try {
    const k = host.getBoundingClientRect().width / (host.offsetWidth || 1) || 1;
    const root = shadow.querySelector("[data-studio-root]");
    const origin = root?.getBoundingClientRect() ?? host.getBoundingClientRect();
    const boxes = new Map<number, number[]>();
    const visible = new Set<number>();
    for (const element of Array.from(shadow.querySelectorAll("[data-ix]"))) {
      const ix = Number(element.getAttribute("data-ix"));
      const rect = element.getBoundingClientRect();
      boxes.set(ix, [(rect.left - origin.left) / k, (rect.top - origin.top) / k, rect.width / k, rect.height / k]);
      if (getComputedStyle(element).visibility !== "hidden") visible.add(ix);
    }
    // The content's height, not the root's own: the root is as tall as the box it is drawn in, and the box grows to what the content needs.
    return { width: origin.width / k, height: Math.max(root?.scrollHeight ?? 0, origin.height / k), boxes, visible };
  } finally {
    host.style.visibility = held;
  }
}

/** Its address and what it was saying were recorded when it was read. What a flow screen is told apart by is its screen, which the canvas adds (`flowScreen`). */
export function copyPage(snapshot: Snapshot, shadow: ShadowRoot): FramePage {
  // A styled copy's boxes are its own (see `measureCopy`), read when first needed; the recorded ones were for the width it was read at.
  const g: typeof snapshot.geometry = snapshot.css ? { ...snapshot.geometry, boxes: new Float32Array(snapshot.geometry.boxes), drawn: new Uint8Array(snapshot.geometry.drawn), hittable: new Uint8Array(snapshot.geometry.hittable) } : snapshot.geometry;
  // A copy read before nested components were told has none.
  g.inner ??= new Int32Array(g.count).fill(-1);
  let fresh = !snapshot.css;
  let pageWidth = snapshot.width;
  let pageHeight = snapshot.height;
  const ensure = () => {
    if (fresh) return;
    fresh = true;
    const now = measureCopy(shadow);
    pageWidth = now.width;
    pageHeight = now.height;
    for (const [ix, b] of now.boxes) {
      if (ix >= g.count) continue;
      g.boxes.set(b, ix * 4);
      g.drawn[ix] = b[2] >= 8 && b[3] >= 8 ? 1 : 0;
      // Hidden at the width it was read, shown at this one (or the other way round).
      if (!now.visible.has(ix)) g.hittable[ix] = 0;
    }
  };
  // Measured when the page is idle, so hovering a copy for the first time during a pan doesn't make the browser lay out and read every element of it.
  if (snapshot.css) (window.requestIdleCallback ?? ((run: () => void) => setTimeout(run, 200)))(() => ensure());
  const box = (ix: number): Box => ({ left: g.boxes[ix * 4], top: g.boxes[ix * 4 + 1], width: g.boxes[ix * 4 + 2], height: g.boxes[ix * 4 + 3] });

  const children: number[][] = Array.from({ length: g.count }, () => []);
  for (let ix = 1; ix < g.count; ix++) if (g.parent[ix] >= 0) children[g.parent[ix]].push(ix);

  /** Whether `ancestor` is `ix` or holds it. */
  const holds = (ancestor: number, ix: number) => {
    for (let at = ix; at >= 0; at = g.parent[at]) if (at === ancestor) return true;
    return false;
  };

  /** The element at the very top of the stack at a point: the last in the document that holds it, as later elements are drawn over earlier ones. -1 when there is none. */
  const hit = (x: number, y: number) => {
    for (let ix = g.count - 1; ix >= 1; ix--) {
      if (!g.hittable[ix]) continue;
      const left = g.boxes[ix * 4];
      const top = g.boxes[ix * 4 + 1];
      if (x >= left && x < left + g.boxes[ix * 4 + 2] && y >= top && y < top + g.boxes[ix * 4 + 3]) return ix;
    }
    return -1;
  };

  /** The child of the page's root that holds an element: the section of the page it is part of. */
  const topGroup = (ix: number) => {
    if (ix === g.root || holds(ix, g.root)) return ix;
    let top = ix;
    while (g.parent[top] > 0 && g.parent[top] !== g.root) top = g.parent[top];
    return top;
  };

  /** The element a comment or a pick at a point would land on; -1 on the bare page. Not `deep`: the top-level group. */
  const elementAt = (x: number, y: number, deep = true) => {
    const found = hit(x, y);
    if (found < 0) return -1;
    // The page itself (its root, and the wrappers around it) is never an element to pick: it is the frame.
    if (children[g.root].length && holds(found, g.root)) return -1;
    return deep ? found : topGroup(found);
  };

  const indexOfSelector = (selector: string) => {
    try {
      const element = shadow.querySelector(selector.replace(/^body\b/, "[data-studio-root]"));
      return element ? Number(element.getAttribute("data-ix")) : -1;
    } catch {
      return -1;
    }
  };

  /** What a tap or hover beside or inside an element that is already selected lands on (see `reachFrom`); -1 when it isn't that. */
  const reachFrom = (found: number, from: { selector: string; into?: boolean } | undefined) => {
    const selected = from && found >= 0 ? indexOfSelector(from.selector) : -1;
    if (!from || found < 0 || selected < 0) return -1;
    if (holds(selected, found)) {
      if (!from.into) return selected;
      // On the element itself (its own words, or a gap), there is nothing deeper there.
      if (found === selected) return -1;
      let child = found;
      while (g.parent[child] >= 0 && g.parent[child] !== selected) child = g.parent[child];
      return child === selected ? -1 : child;
    }
    if (from.into) return -1;
    for (let group = g.parent[selected]; group > 0; group = g.parent[group]) {
      if (!holds(group, found)) continue;
      // In the gap between its children, the point is on the group itself: that is what is beside the selection.
      if (found === group) return group === g.root || holds(group, g.root) ? -1 : group;
      let beside = found;
      while (g.parent[beside] >= 0 && g.parent[beside] !== group) beside = g.parent[beside];
      // At the page's own wrapper it is the top-level group, which a click picks anyway.
      return beside === g.root || holds(beside, g.root) ? -1 : beside;
    }
    return -1;
  };

  /** The groups directly inside an element: a child that is the whole of its parent is looked through to what it holds. */
  const groupsIn = (ix: number, depth = 0): number[] => {
    const own = box(ix);
    const found: number[] = [];
    for (const child of children[ix]) {
      if (!g.drawn[child]) continue;
      const rect = box(child);
      if (rect.width < own.width * 0.98 || rect.height < own.height * 0.98) found.push(child);
      else if (depth < 3) found.push(...groupsIn(child, depth + 1));
    }
    return found;
  };

  /** An element's box, and with `groups` the boxes of what is directly inside it, each drawn only as far as its parent shows it. */
  const boxOf = (ix: number, groups = false): Box => {
    // Drawn as a component's when it is, or is inside, a design-system component (as `hoverBox` does on a live page).
    const component = g.inComponent[ix] >= 0 ? { component: true } : {};
    const { left, top, width, height } = box(ix);
    if (!groups) return { left, top, width, height, ...component };
    const inside = groupsIn(ix)
      .slice(0, MAX_GROUPS)
      .map((child) => {
        const rect = box(child);
        const l = Math.max(rect.left, left);
        const t = Math.max(rect.top, top);
        return { left: l, top: t, width: Math.min(rect.left + rect.width, left + width) - l, height: Math.min(rect.top + rect.height, top + height) - t };
      })
      .filter((one) => one.width >= 8 && one.height >= 8);
    return { left, top, width, height, children: inside, ...component };
  };

  /** A design-system component on the page is an instance, picked whole: a pick anywhere in it is the instance, with its props (not the elements of its master); with ⌘ (deep) a pick goes inside. */
  const wholeOf = (ix: number) => {
    // The outermost one: a component drawn inside another is part of it until ⌘ goes in.
    let top = ix;
    let at = ix;
    for (let steps = 0; at >= 0 && steps < 400; steps++) {
      const one = g.components[g.inComponent[at]];
      if (one) top = one.root;
      at = g.parent[at];
    }
    return top;
  };

  /** An element described for the panel: a component's root is the component (with its props), and what is inside one is marked as inside it. */
  const partFor = (ix: number) => {
    const element = shadow.querySelector(`[data-ix="${ix}"]`);
    if (!element) return null;
    const part = describePart(element, undefined, snapshot.tokens);
    const one = g.components[g.inComponent[ix]];
    const nested = g.components[g.inner[ix]];
    // One drawn by another is an instance of its own where it starts (its props are set by the one that drew it), and inside it below that.
    if (nested && nested.root === ix) return { ...part, component: { name: nested.name, props: nested.props, preview: false, within: one?.name } };
    if (one) return one.root === ix ? { ...part, component: { name: one.name, props: one.props, preview: false } } : { ...part, inside: (nested ?? one).name };
    return part;
  };

  /** The anchor a click at (x, y) in the page's own pixels would make on the live page, for the element `ix` (-1: the bare page). */
  const anchorOn = (ix: number, x: number, y: number): Anchor => {
    const element = ix >= 0 ? shadow.querySelector(`[data-ix="${ix}"]`) : null;
    const one = element ? box(ix) : null;
    return {
      screen: snapshot.path ?? "/",
      // Every key in the address the screen was loaded at is the studio's, so what is left is the hash.
      state: stateOf({ search: "", hash: snapshot.hash ?? "" }, () => true),
      page: snapshot.page ?? "",
      selector: element ? selectorFor(element) : null,
      text: element ? wordsOf(element) || undefined : undefined,
      x: one && one.width ? clamp((x - one.left) / one.width) : 0,
      y: one && one.height ? clamp((y - one.top) / one.height) : 0,
      fx: clamp(x / Math.max(1, pageWidth)),
      fy: clamp(y / Math.max(1, pageHeight)),
    };
  };

  const scope = copyDocument(shadow);
  return {
    scope,
    // The words are looked for in the copy; each one's box is that of the element that holds it, from the geometry recorded when the copy was read.
    findBox: (finds) => {
      ensure();
      const indexOf = (element: Element | null | undefined) => {
        const ix = Number(element?.closest("[data-ix]")?.getAttribute("data-ix"));
        return Number.isInteger(ix) && ix > 0 && g.boxes[ix * 4 + 2] ? ix : -1;
      };
      const nodes = uniqueTextNodes(document, shadow, finds);
      const words = unionBox(nodes.flatMap((node) => (indexOf(node.parentElement) >= 0 ? [box(indexOf(node.parentElement))] : [])));
      // The section itself is the element that holds every line found (itself, when there is one).
      const holder = nodes.length ? (nodes.length === 1 ? nodes[0].parentElement : commonElement(nodes)) : null;
      const ix = indexOf(holder);
      return sectionBox(ix >= 0 && ix !== g.root && !holds(ix, g.root) ? box(ix) : null, words, box(g.root).height);
    },
    // The box a click at (x, y) would outline: what it would pick, with its groups when asked (see `hoverBox`).
    boxAt: async (x, y, reach: Reach = {}) => {
      ensure();
      const found = elementAt(x, y);
      const beside = reachFrom(found, reach.from ? { selector: reach.from.selector, into: !!reach.from.into } : undefined);
      const element = beside >= 0 ? beside : reach.deep !== false ? found : elementAt(x, y, false);
      return element >= 0 ? boxOf(beside >= 0 || reach.deep !== false ? element : wholeOf(element), reach.groups) : null;
    },
    // The part a tap at (x, y) picks: what boxAt outlines there, described for the panel. `deep` reaches the bottom; otherwise the page's section.
    partAt: async (x, y, deep = true, from) => {
      ensure();
      const found = elementAt(x, y);
      const beside = reachFrom(found, from ? { selector: from.selector, into: !!from.into } : undefined);
      const ix = beside >= 0 ? beside : from?.into ? -1 : deep ? found : elementAt(x, y, false);
      return ix >= 0 ? partFor(beside >= 0 || from?.into || deep ? ix : wholeOf(ix)) : null;
    },
    tree: async () => {
      const root = shadow.querySelector("[data-studio-root]");
      if (!root) return null;
      const tree = treeOfRoot(root, nameOfElement, (element) => {
        const ix = Number(element.getAttribute("data-ix"));
        return !!g.drawn[ix] || element.children.length > 0;
      }, (element) => {
        // Named for the component it is the root of, as the copy was read (see `partFor`).
        const ix = Number(element.getAttribute("data-ix"));
        const nested = g.components[g.inner[ix]];
        if (nested && nested.root === ix) return nested.name;
        const one = g.components[g.inComponent[ix]];
        return one && one.root === ix ? one.name : null;
      });
      // A component's page: what holds it is marked, as the live page marks it (see `treeOf`), so its layers start at the component's own top element.
      const holder = root.querySelector("[data-stage]");
      const at = holder ? tree.selector.indexOf(selectorFor(holder)) : -1;
      if (at >= 0) tree.stage = at;
      return tree;
    },
    editTarget: async () => null,
    snapshot: async (selector) => {
      const element = scope.querySelector(selector);
      return element instanceof HTMLElement ? readInstance(element) : null;
    },
    dragStart: async (selector, x, y) => {
      if (!snapshot.css) return "This copy doesn't lay itself out, so its parts can't be moved here.";
      // Once put in its new order, the copy's own boxes are read again.
      return dragStart(scope, selector, x, y, { committed: () => { fresh = false; ensure(); } });
    },
    dragMove: (x, y) => dragMove(scope, x, y),
    dragEnd: async () => dragEnd(scope),
    boxOf: async (selector) => {
      ensure();
      const ix = indexOfSelector(selector);
      return ix >= 0 ? box(ix) : null;
    },
    // A static copy has nothing running behind it to read: no component, no props. What it draws is still there, and that is what can be taken.
    capture: async (selector) => {
      const ix = indexOfSelector(selector);
      const element = ix >= 0 ? shadow.querySelector(`[data-ix="${ix}"]`) : null;
      const markup = element ? jsxOf(element) : null;
      return markup ? { top: null, owners: [], markup } : null;
    },
    partOf: async (selector) => {
      const ix = indexOfSelector(selector);
      return ix >= 0 ? partFor(ix) : null;
    },
    partNow: (selector) => {
      const ix = indexOfSelector(selector);
      return ix >= 0 ? partFor(ix) : null;
    },
    fonts: async () => [],
    anchorAt: async (x, y) => {
      ensure();
      return anchorOn(elementAt(x, y), x, y);
    },
    anchorOf: async (selector) => {
      ensure();
      const ix = indexOfSelector(selector);
      if (ix < 0) return null;
      const one = box(ix);
      return anchorOn(ix, one.left + one.width / 2, one.top + one.height / 2);
    },
    scrollAt: () => {},
    // Where comments and notes are: the element an anchor names, found in the copy, at the same place in it as when it was left, as long as nothing is drawn over it there.
    // Nothing is measured on the copy, so it makes no difference how far it is scaled (see the note at the top).
    spots: (anchors) => {
      ensure();
      const found: Record<string, Spot> = {};
      for (const [key, anchor] of Object.entries(anchors)) {
        // A comment left on another page of the prototype isn't on this one (the live page says the same by its path). One left on a screen of a flow is on that screen, whatever address it was made at.
        if (snapshot.path !== undefined && !anchor.flowScreen && anchor.screen !== snapshot.path) continue;
        if (!anchor.selector) {
          found[key] = { x: anchor.fx * pageWidth, y: anchor.fy * pageHeight };
          continue;
        }
        const ix = indexOfSelector(anchor.selector);
        if (ix < 0) continue;
        // Still saying what it said (as a live page asks, see `elementOf`): screens of a flow share their markup, and it is the words that tell one's element from another's.
        const element = shadow.querySelector(`[data-ix="${ix}"]`);
        if (anchor.text && element && wordsOf(element) !== anchor.text) continue;
        const one = box(ix);
        if (!one.width && !one.height) continue;
        const spot = { x: one.left + anchor.x * one.width, y: one.top + anchor.y * one.height };
        const top = hit(spot.x, spot.y);
        if (top >= 0 && (holds(ix, top) || holds(top, ix))) found[key] = spot;
      }
      return found;
    },
    reveal: (_anchor, done) => {
      done(false);
      return () => {};
    },
  };
}
