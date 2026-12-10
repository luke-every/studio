import { TERMINAL_HOST } from "@/lib/terminal";

/**
 * Changes the canvas asks of a component made on it, written into its file by the helper (see scripts/made-edits.mjs): words typed over in an instance made
 * one of its props, and a variant added. Its drawings are drawn again when the file changes, as for any other change to it.
 */
async function ask<T>(path: "expose" | "variant" | "delete", slug: string, body: Record<string, string>): Promise<T | { error: string }> {
  try {
    const response = await fetch(`http://${TERMINAL_HOST}/made/${path}?slug=${encodeURIComponent(slug)}`, { method: "POST", body: JSON.stringify(body) });
    return (await response.json()) as T | { error: string };
  } catch {
    return { error: "The studio's helper isn't running, so the code wasn't changed. Restart Studio, then try again." };
  }
}

/** The words of the element written at `loc` made a prop of the component `id` (they are its default): the prop's name, to give the instance its own words. */
export const exposeWords = (slug: string, id: string, loc: string, words: string) => ask<{ name: string }>("expose", slug, { id, loc, words });

/** A variant called `name` added to the component `id`, starting as its default looks: the variants it has now. */
export const addVariant = (slug: string, id: string, name: string) => ask<{ variants: string[] }>("variant", slug, { id, name });

/** The component `id` deleted: its folder to the Trash, its record gone. Refused while another component uses it. */
export const deleteMade = (slug: string, id: string) => ask<{ deleted: string }>("delete", slug, { id });
