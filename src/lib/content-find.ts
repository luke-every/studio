import { copyIn, copyOf, selectorFor, textOf } from "@/lib/edit-dom";

/**
 * Finding a line of the copy file on the page. A pushed build tags the words of each line with its number (see `copyIn` in edit-dom.ts), so
 * a line written in the document, which has never been pointed at on the page, is found by that tag.
 */
export type Place = { selector: string; node?: number };

/** Whether an element is drawn at all, which it is not when it or a box around it is `display: none` (a block kept for another screen size, say). One that is only out of view (a sheet below the page, a closed panel that is not `none`) is still drawn, and still the line's place. */
function drawn(element: Element) {
  const view = element.ownerDocument.defaultView;
  if (!view) return true;
  for (let up: Element | null = element; up; up = up.parentElement) if (view.getComputedStyle(up).display === "none") return false;
  return true;
}

/** Where each of the wanted lines is in this document now: the whole element when its words are exactly the line, else the one piece of text among others. */
export function tagsIn(doc: Document, wanted: ReadonlySet<number>): Map<number, Place> {
  const found = new Map<number, Place>();
  if (!doc.body || !wanted.size) return found;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const text = node.textContent ?? "";
    // Every tag has a word joiner: most text is passed over at once.
    if (!text.includes("⁠")) continue;
    const parent = node.parentElement;
    if (!parent || !drawn(parent)) continue;
    const whole = copyOf(parent);
    if (whole !== null) {
      if (wanted.has(whole) && !found.has(whole)) found.set(whole, { selector: selectorFor(parent) });
      continue;
    }
    const piece = copyIn(text);
    if (piece !== null && wanted.has(piece) && !found.has(piece)) found.set(piece, { selector: selectorFor(parent), node: [...parent.childNodes].indexOf(node as ChildNode) });
  }
  return found;
}

/** For a page built without tags: the first element whose words are exactly each line's original words. Less sure than a tag (the same words twice find the first). */
export function wordsIn(doc: Document, wanted: Map<number, string>): Map<number, Place> {
  const found = new Map<number, Place>();
  if (!doc.body || !wanted.size) return found;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const parent = node.parentElement;
    if (!parent || /^(SCRIPT|STYLE|NOSCRIPT)$/.test(parent.tagName) || !drawn(parent)) continue;
    const words = textOf(parent)?.trim();
    if (!words) continue;
    for (const [line, was] of wanted) if (words === was && !found.has(line)) found.set(line, { selector: selectorFor(parent) });
  }
  return found;
}

type At = { line: number | null; selector: string; node?: number; was?: string };

/**
 * Answers where a line is: where it was pointed at when it has been, else where its tag is now (and where it was last found, for a line whose
 * tag is gone because a suggestion is drawn over it). `extra` are lines to find besides those in `lines`. A page that can't be read (`doc` null) finds none.
 * Reading every tag walks the whole page, so unless `rescan`, only a line not found before is looked for: what was found stands until the next full look.
 */
export function placer(doc: Document | null, lines: At[], cache: Map<number, Place>, extra: (number | null)[] = [], rescan = true) {
  const open = new Set<number>();
  const want = (line: number | null) => line !== null && (rescan || !cache.has(line)) && open.add(line);
  for (const one of lines) if (!one.selector) want(one.line);
  for (const line of extra) want(line);
  if (doc) {
    tagsIn(doc, open).forEach((place, line) => cache.set(line, place));
    // No tag in this page (not built by /push with tags): fall back to the words themselves.
    const untagged = new Map<number, string>();
    for (const one of lines) if (!one.selector && one.line !== null && open.has(one.line) && !cache.has(one.line) && one.was?.trim()) untagged.set(one.line, one.was.trim());
    wordsIn(doc, untagged).forEach((place, line) => cache.set(line, place));
  }
  return (at: At): Place | null => (at.selector ? { selector: at.selector, node: at.node } : at.line !== null ? (cache.get(at.line) ?? null) : null);
}
