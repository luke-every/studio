/**
 * What Claude is about to change, as the studio hears it: the file and what Claude is doing to it, and where the element
 * around the change is written, as the page marks it in development (`data-studio-loc`: `src/…/File.tsx:57:8`; see
 * `scripts/studio-hook.mjs`). `loc` is absent for a new file, or code that is not markup, which has nothing on the page to point at.
 */
export type EditHint = { loc?: string };
export type Editing = EditHint & { file: string; verb: "Editing" | "Writing" };

/**
 * The element a hint is about, or null: the one marked with where it is written, and shown. One component drawn in several
 * places is pointed at where it is first shown. Looked at once per edit, never on a timer.
 */
export function targetOf(doc: Document, hint: EditHint): Element | null {
  if (!hint.loc || !doc.body) return null;
  return (
    [...doc.body.querySelectorAll(`[data-studio-loc="${hint.loc}"]`)].find((element) => {
      const rect = element.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }) ?? null
  );
}
