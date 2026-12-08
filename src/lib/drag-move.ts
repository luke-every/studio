import { partIn } from "@/lib/edit-part";

/**
 * Dragging an element to another place among its siblings, drawn inside the page itself (a live version's page runs this through the bridge, a page the studio can
 * read has it called directly). Nothing in the page's own markup is touched while it is dragged: the element follows the pointer with an inline `translate`, and the
 * siblings glide out of its way and into their new places with Web Animations that sit over their layout, so the page's own code never sees a change. What comes
 * back when it is let go is a move: which element, which sibling it now sits beside, and on which side. That is what is written to the code; once the code
 * is reloaded (the siblings' order in the page changes) the drawn places are dropped, because the page itself is then in that order.
 */
export type DragMove = { selector: string; loc: string; over: string; after: boolean };
export type DragEnd = DragMove | { why: string } | null;

type Rect = { left: number; top: number; width: number; height: number };
type Slot = { el: HTMLElement; box: Rect; loc: string };
type Drag = {
  selector: string;
  slots: Slot[];
  from: number;
  target: number;
  startX: number;
  startY: number;
  /** How far the pointer has come from where it started. */
  dx: number;
  dy: number;
  /** What the dragged element's own inline style was, to put back. */
  was: { translate: string; zIndex: string; pointerEvents: string; transition: string; willChange: string };
  anims: Animation[];
  /** After it was let go: the observer that notices the page drawing the new order, and what to do when the edit is gone without that. */
  watch?: MutationObserver;
  timer?: number;
  seen?: boolean;
  /** A static copy on the canvas (see `copy-page.ts`) rather than a page that reloads its own code: when the code is written, the copy's elements are put in the new order themselves. */
  copy?: { committed: () => void };
  /** How far the page is scaled where it is drawn: boxes are read in screen pixels and moved in the page's own. */
  k: number;
  /** Where it was dropped, once it was. */
  beside?: { el: HTMLElement; after: boolean };
};

const drags = new WeakMap<Document, Drag>();
const GLIDE_MS = 200;
const EASE = "cubic-bezier(0.2, 0, 0, 1)";
/** How long the drawn places are kept when the edit has gone and the page hasn't changed: it was refused, so they go back. */
const REFUSED_MS = 1500;

const rectOf = (el: Element, k: number): Rect => {
  const box = el.getBoundingClientRect();
  return { left: box.left / k, top: box.top / k, width: box.width / k, height: box.height / k };
};
const reduced = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Where each element of `order` (indexes into the slots as they were) stands once they are in that order. A row or a column is laid out again with its own gaps; anything else
 * (wrapping, a grid) gives each place to whichever element comes to it.
 */
function places(slots: Slot[], order: number[]): Rect[] {
  const first = slots[0].box;
  // A row when one horizontal line crosses all of them (they needn't be the same height), a column when one vertical line does.
  const row = Math.max(...slots.map((slot) => slot.box.top)) < Math.min(...slots.map((slot) => slot.box.top + slot.box.height));
  const column = Math.max(...slots.map((slot) => slot.box.left)) < Math.min(...slots.map((slot) => slot.box.left + slot.box.width));
  if (!row && !column) return order.map((_, at) => ({ ...slots[order[at]].box, left: slots[at].box.left, top: slots[at].box.top }));
  let at = row ? first.left : first.top;
  return order.map((index, k) => {
    const mine = slots[index].box;
    const placed = row ? { ...mine, left: at } : { ...mine, top: at };
    const gap = k < slots.length - 1 ? (row ? slots[k + 1].box.left - (slots[k].box.left + slots[k].box.width) : slots[k + 1].box.top - (slots[k].box.top + slots[k].box.height)) : 0;
    at += (row ? mine.width : mine.height) + gap;
    return placed;
  });
}

/** The slots with the dragged one taken out and put back at `target`. */
const orderWith = (count: number, from: number, target: number) => {
  const rest = Array.from({ length: count }, (_, index) => index).filter((index) => index !== from);
  rest.splice(target, 0, from);
  return rest;
};

/** Lets an element be drawn where it is told, from wherever it is drawn now. */
function glide(drag: Drag, el: HTMLElement, to: string) {
  const now = getComputedStyle(el).transform;
  const animation = el.animate([{ transform: now === "none" ? "translate(0px, 0px)" : now }, { transform: to }], { duration: reduced() ? 0 : GLIDE_MS, easing: EASE, fill: "forwards" });
  drag.anims.push(animation);
  return animation;
}

/** Draws every sibling in the order it would have with the dragged element at `target`. */
function arrange(doc: Document, drag: Drag, target: number, moveDragged: boolean) {
  const order = orderWith(drag.slots.length, drag.from, target);
  const where = places(drag.slots, order);
  const before = drag.anims.splice(0);
  order.forEach((index, k) => {
    if (index === drag.from && !moveDragged) return;
    const slot = drag.slots[index];
    glide(drag, slot.el, `translate(${where[k].left - slot.box.left}px, ${where[k].top - slot.box.top}px)`);
  });
  // Each new glide starts from where the last one had got to; the old ones are only taken away once the new ones are in place.
  for (const animation of before) animation.cancel();
  return { order, where };
}

/** Starts dragging the element a selector names. Returns why it can't be moved, or null when it is being dragged. */
export function dragStart(doc: Document, selector: string, x: number, y: number, copy?: { committed: () => void }): string | null {
  dragSettle(doc, true);
  const el = partIn(doc, selector);
  if (!(el instanceof HTMLElement) || !el.parentElement) return "That part can't be found on the page any more.";
  const siblings = [...el.parentElement.children].filter((one): one is HTMLElement => {
    if (!(one instanceof HTMLElement)) return false;
    const style = getComputedStyle(one);
    return style.display !== "none" && style.position !== "absolute" && style.position !== "fixed";
  });
  if (siblings.length < 2) return "There is nothing beside it to move it among.";
  if (siblings.some((one) => !one.getAttribute("data-studio-loc"))) return "Some of what is beside it comes from shared components, which aren't written in this project's own files, so it can't be reordered here.";
  const parent = el.parentElement;
  const k = parent.getBoundingClientRect().width / (parent.offsetWidth || 1) || 1;
  const slots = siblings.map((one) => ({ el: one, box: rectOf(one, k), loc: one.getAttribute("data-studio-loc")! }));
  const from = siblings.indexOf(el);
  if (from < 0) return "That part is out of the flow of the page, so it can't be moved among the others.";
  const was = { translate: el.style.translate, zIndex: el.style.zIndex, pointerEvents: el.style.pointerEvents, transition: el.style.transition, willChange: el.style.willChange };
  el.style.transition = "none";
  el.style.zIndex = "2147483000";
  el.style.pointerEvents = "none";
  el.style.willChange = "translate";
  drags.set(doc, { selector, slots, from, target: from, startX: x, startY: y, dx: 0, dy: 0, was, anims: [], copy, k });
  return null;
}

/** The pointer is at (x, y): the element goes with it, and the others make room. */
export function dragMove(doc: Document, x: number, y: number) {
  const drag = drags.get(doc);
  if (!drag || drag.watch) return;
  const mine = drag.slots[drag.from];
  [drag.dx, drag.dy] = [x - drag.startX, y - drag.startY];
  mine.el.style.translate = `${drag.dx}px ${drag.dy}px`;
  const centre = { x: mine.box.left + mine.box.width / 2 + x - drag.startX, y: mine.box.top + mine.box.height / 2 + y - drag.startY };
  // The place it would take if it were dropped at each position: the nearest one is where it goes.
  let best = drag.target;
  let nearest = Infinity;
  for (let target = 0; target < drag.slots.length; target++) {
    const order = orderWith(drag.slots.length, drag.from, target);
    const at = places(drag.slots, order)[order.indexOf(drag.from)];
    const away = Math.hypot(at.left + at.width / 2 - centre.x, at.top + at.height / 2 - centre.y);
    if (away < nearest) [best, nearest] = [target, away];
  }
  if (best === drag.target) return;
  drag.target = best;
  arrange(doc, drag, best, false);
}

/** Puts everything back in place, with a glide or at once. */
function release(doc: Document, drag: Drag, glideBack: boolean) {
  drag.watch?.disconnect();
  window.clearTimeout(drag.timer);
  const mine = drag.slots[drag.from].el;
  Object.assign(mine.style, drag.was);
  if (!glideBack || reduced()) {
    for (const animation of drag.anims) animation.cancel();
  } else {
    for (const slot of drag.slots) {
      const animation = glide(drag, slot.el, "translate(0px, 0px)");
      animation.onfinish = () => animation.cancel();
    }
    for (const animation of drag.anims.slice(0, -drag.slots.length)) animation.cancel();
  }
  drags.delete(doc);
}

/** The pointer is let go. The move that makes (null when it ended where it began), with the places held until the code has them. */
export function dragEnd(doc: Document): DragEnd {
  const drag = drags.get(doc);
  if (!drag || drag.watch) return null;
  const mine = drag.slots[drag.from];
  const duration = reduced() ? 0 : GLIDE_MS;
  // The element's own translate hands over to a glide to its place, so there is one thing moving it.
  mine.el.style.translate = "";
  const goingFrom = `translate(${drag.dx}px, ${drag.dy}px)`;
  if (drag.target === drag.from) {
    release(doc, drag, false);
    mine.el.animate([{ transform: goingFrom }, { transform: "translate(0px, 0px)" }], { duration, easing: EASE });
    return null;
  }
  const { order, where } = arrange(doc, drag, drag.target, false);
  const k = order.indexOf(drag.from);
  drag.anims.push(mine.el.animate([{ transform: goingFrom }, { transform: `translate(${where[k].left - mine.box.left}px, ${where[k].top - mine.box.top}px)` }], { duration, easing: EASE, fill: "forwards" }));
  Object.assign(mine.el.style, { zIndex: drag.was.zIndex, pointerEvents: drag.was.pointerEvents, transition: drag.was.transition, willChange: drag.was.willChange });

  const neighbour = drag.slots[k > 0 ? order[k - 1] : order[1]];
  // The page changing its own order (its code was written and reloaded) is what ends the drawn places.
  drag.watch = new MutationObserver(() => release(doc, drag, false));
  drag.watch.observe(mine.el.parentElement!, { childList: true });
  drag.beside = { el: neighbour.el, after: k > 0 };
  // A copy waits for the write to be said to have happened (`dragFinish`); a page that reloads itself ends the places by changing its own order.
  drag.timer = window.setTimeout(() => release(doc, drag, true), drag.copy ? REFUSED_MS * 10 : REFUSED_MS * 2);
  return { selector: drag.selector, loc: mine.loc, over: neighbour.loc, after: k > 0 };
}

/**
 * Told, with every drawing of the page's edits, whether a move is among them. A move that was handed to the edits and is no longer among them has been written
 * (the page reloads in its new order, which ends the drawn places) or refused (nothing changes, and after a moment the places go back).
 */
export function dragNote(doc: Document, moving: boolean) {
  const drag = drags.get(doc);
  if (!drag?.watch || drag.copy) return;
  if (moving) {
    drag.seen = true;
    return;
  }
  if (!drag.seen) return;
  window.clearTimeout(drag.timer);
  drag.timer = window.setTimeout(() => release(doc, drag, true), REFUSED_MS);
}

/** Drops whatever was drawn for a drag, at once. */
export function dragSettle(doc: Document, now = false) {
  const drag = drags.get(doc);
  if (drag && (now || !drag.watch)) release(doc, drag, false);
}

/**
 * Said once the save of a move is over: `written` when it is in the code, or why not. A copy then puts its elements in the new order (it has no code of its own to reload);
 * what was refused goes back with a glide. A page that reloads itself needs nothing here: it changes its own order.
 */
export function dragFinish(doc: Document, written: boolean) {
  const drag = drags.get(doc);
  if (!drag?.watch) return;
  if (!written) return release(doc, drag, true);
  if (!drag.copy || !drag.beside) return;
  const mine = drag.slots[drag.from].el;
  drag.watch.disconnect();
  if (drag.beside.after) drag.beside.el.after(mine);
  else drag.beside.el.before(mine);
  release(doc, drag, false);
  drag.copy.committed();
}
