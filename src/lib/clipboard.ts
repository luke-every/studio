import { publicOrigin } from "@/lib/public-origin";

/**
 * Writes text that is still being made (a link from the server) to the clipboard from a tap: Safari only lets a page write it straight from one,
 * so it is handed a promise of the text, not the text.
 */
export function writeClipboard(text: Promise<string>) {
  return typeof ClipboardItem === "undefined"
    ? text.then((value) => navigator.clipboard.writeText(value))
    : navigator.clipboard.write([new ClipboardItem({ "text/plain": text.then((value) => new Blob([value], { type: "text/plain" })) })]);
}

/** One link, or a line each ("Name: link") for several. A path without a host gets the studio's address for other people (see public-origin.ts). */
export function linksText(links: { name: string; url: string }[]) {
  const full = (url: string) => (url.startsWith("/") ? `${publicOrigin()}${url}` : url);
  return links.length === 1 ? full(links[0].url) : links.map((one) => `${one.name}: ${full(one.url)}`).join("\n");
}
