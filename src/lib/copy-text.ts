/**
 * A line of the copy file as the document holds it, and back. A line is plain words, with line breaks and `{placeholders}`; in the editor a
 * break is a break node and a placeholder is one chip that can't be typed into, so it can't be broken. Pure, so both directions are checked
 * without an editor (scripts/check-copy-text.mjs).
 */
export type Inline = { type: "text"; text: string } | { type: "hardBreak" } | { type: "placeholder"; attrs: { token: string } };

/** The editor's content for some words. */
export function inlineOf(text: string): Inline[] {
  const out: Inline[] = [];
  text.split("\n").forEach((line, row) => {
    if (row) out.push({ type: "hardBreak" });
    line.split(/(\{[^{}]+\})/).forEach((part) => {
      if (!part) return;
      out.push(/^\{[^{}]+\}$/.test(part) ? { type: "placeholder", attrs: { token: part } } : { type: "text", text: part });
    });
  });
  return out;
}

/** The words some editor content holds. */
export function textOfInline(content: Inline[]): string {
  return content.map((one) => (one.type === "text" ? one.text : one.type === "hardBreak" ? "\n" : one.attrs.token)).join("");
}
