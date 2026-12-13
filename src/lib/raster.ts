import { largestOf } from "@/lib/export-images";

/** Safari's canvas is the smallest of the browsers': 16384 pixels on a side. */
const MOST = 16384;

/**
 * One element of a document as a canvas, `pixelRatio` pixels to each of its own, with nothing behind it. The one place the studio draws DOM as a picture, in
 * the studio's page and inside a prototype's (see `comment-bridge.ts`), so both go the same way. It paints onto a canvas itself rather than through an SVG
 * `foreignObject`, which Safari draws blank, and it reads the colours a stylesheet writes today (oklch, color-mix). The ratio is held to what a canvas can be,
 * and a picture with nothing drawn in it is an error, not a file.
 */
export async function rasterise(node: HTMLElement, { width, height, pixelRatio, swaps }: { width: number; height: number; pixelRatio: number; /** Pictures kept shrunk, by their stored address, and what to draw in their place. */ swaps?: Map<string, string> }) {
  const base = node.ownerDocument.baseURI;
  // Loaded when a picture is first drawn, not with every page that could draw one.
  const { default: html2canvas } = await import("html2canvas-pro");
  const canvas = await html2canvas(node, {
    width,
    height,
    scale: Math.min(pixelRatio, MOST / Math.max(width, height, 1)),
    backgroundColor: null,
    useCORS: true,
    logging: false,
    // A page picks each picture for the size it is shown at (a `srcset`, an image service's 1x and 2x), so asking for more pixels would only stretch the small one: in the copy being drawn, each takes the largest it offers.
    onclone: (copy) => {
      if (swaps?.size) {
        for (const image of Array.from(copy.querySelectorAll("img"))) if (swaps.has(image.src)) image.src = swaps.get(image.src)!;
      }
      if (pixelRatio <= 1) return;
      for (const image of Array.from(copy.querySelectorAll("img"))) {
        const offered = [image.getAttribute("srcset"), ...Array.from(image.parentElement?.tagName === "PICTURE" ? image.parentElement.querySelectorAll("source") : [], (source) => source.getAttribute("srcset"))].map((set) => largestOf(set ?? "")).filter(Boolean);
        const best = offered[0] ?? "";
        if (!best) continue;
        image.removeAttribute("srcset");
        image.removeAttribute("sizes");
        image.loading = "eager";
        image.src = new URL(best, base).href;
      }
    },
  });
  const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
  // Stops at the first pixel with anything in it, so a picture is only read through whole when it is empty.
  if (pixels && !pixels.some((value, index) => index % 4 === 3 && value > 0)) throw new Error("Nothing was drawn.");
  return canvas;
}
