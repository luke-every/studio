/**
 * What Claude is about to change, as far as the page can tell: the words and classes in the code it is replacing, and
 * whether the edit adds to them (`after` / `before`) or changes them (`in`). `place` is null for a whole new file, which has
 * nothing on the page to point at. `climb` is how many elements up an anchor's closing tags say the edit is
 * (the end of a section, not the last button in it). Worked out by `scripts/studio-hook.mjs` from the edit's own text.
 */
export type EditHint = { place: "in" | "after" | "before" | null; texts: string[]; classes: string[]; climb: number };
/** An edit as the studio hears it: the hint, the file, and what Claude is doing to it. */
export type Editing = EditHint & { file: string; verb: "Editing" | "Writing" };

const squash = (text: string) => text.replace(/\s+/g, " ").trim();
/** An element's own words, not its children's. */
const ownWords = (element: Element) => squash([...element.childNodes].filter((node) => node.nodeType === Node.TEXT_NODE).map((node) => node.textContent ?? "").join(" "));
const shown = (element: Element) => {
  const rect = element.getBoundingClientRect();
  return rect.width > 0 && rect.height > 0;
};

/**
 * The element a hint is about, or null. Looked for by its words first, then by its classes. If more than one fits,
 * it is null: pointing at the wrong thing is worse than pointing at nothing. Looked at once per edit, never on a timer.
 */
export function targetOf(doc: Document, hint: EditHint): Element | null {
  if (!doc.body) return null;
  const all = [...doc.body.querySelectorAll("*")].filter(shown);
  const tokens = hint.classes.map((classes) => classes.split(/\s+/).filter(Boolean)).filter((list) => list.length);
  const withClasses = (list: Element[]) => (tokens.length ? list.filter((element) => tokens.some((own) => own.every((name) => element.classList.contains(name)))) : list);
  let found: Element[] = [];
  for (const text of hint.texts) {
    const words = squash(text);
    const matches = all.filter((element) => ownWords(element).includes(words));
    found = matches.length > 1 ? withClasses(matches) : matches;
    if (found.length) break;
  }
  if (!found.length) {
    for (const own of tokens) {
      found = all.filter((element) => own.every((name) => element.classList.contains(name)));
      if (found.length) break;
    }
  }
  if (found.length !== 1) return null;
  let element = found[0];
  for (let up = 0; up < hint.climb && element.parentElement && element.parentElement !== doc.body; up++) element = element.parentElement;
  return element;
}
