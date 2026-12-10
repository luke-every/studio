import { askOf } from "@/components/prototype/frame-page";
import type { ExportSetting } from "@/lib/canvas-saved";
import { rasterise } from "@/lib/raster";

const MIME = { png: "image/png", webp: "image/webp", jpeg: "image/jpeg" } as const;
const EXTENSIONS: Record<string, string> = { "image/png": "png", "image/webp": "webp", "image/jpeg": "jpg" };

/** `2x` is a multiple of the layer's size, `1500w` and `500h` fix one side and keep the shape. Anything else is not a size. */
export function parseSize(text: string): { kind: "x" | "w" | "h"; value: number } | null {
  const found = text.trim().toLowerCase().match(/^(\d*\.?\d+)\s*(x|w|h)$/);
  const value = found ? Number(found[1]) : 0;
  return found && value > 0 && value <= 16384 ? { kind: found[2] as "x" | "w" | "h", value } : null;
}

const fileName = (name: string, size: NonNullable<ReturnType<typeof parseSize>>, extension: string) => `${name.replace(/[^\w -]+/g, "").trim() || "layer"}${size.kind === "x" ? (size.value === 1 ? "" : `@${size.value}x`) : `@${size.value}${size.kind}`}.${extension}`;

type Rect = { x: number; y: number; width: number; height: number };

/** A frame's page as a picture: read from here when it is on the studio's own address, and asked of the page itself (see `comment-bridge.ts`) when it is on another, where it can't be looked into. */
async function pictureOfFrame(frame: HTMLIFrameElement, ratio: number, swaps: Map<string, string>): Promise<string | null> {
  const [width, height] = [frame.clientWidth, frame.clientHeight];
  const doc = frame.contentDocument;
  if (doc?.body) {
    try {
      return (await rasterise(doc.documentElement, { width, height, pixelRatio: ratio, swaps })).toDataURL("image/png");
    } catch {
      // Fall through to asking it.
    }
  }
  return askOf<string | null>(frame.contentWindow, { what: "raster", ratio }, 15_000, null);
}

/**
 * Flattens, in a copy, what a picture of the DOM can't draw: a frame becomes the picture of its page, a canvas its pixels, a shadow root plain children.
 * `live` and `copy` are walked together, so each frame is paired with its own copy; the pictures are asked for at once and put in when they arrive.
 */
function flatten(live: Element, copy: Element, ratioFor: (frame: HTMLIFrameElement) => number, swaps: Map<string, string>, jobs: Promise<void>[]) {
  if (live instanceof HTMLIFrameElement) {
    jobs.push(
      pictureOfFrame(live, ratioFor(live), swaps).then((url) => {
        const image = document.createElement("img");
        image.style.cssText = (copy as HTMLElement).style.cssText;
        image.className = copy.className;
        image.style.width = `${live.clientWidth}px`;
        image.style.height = `${live.clientHeight}px`;
        if (url) image.src = url;
        copy.replaceWith(image);
      }),
    );
    return;
  }
  if (live instanceof HTMLCanvasElement) {
    try {
      const image = document.createElement("img");
      image.style.cssText = (copy as HTMLElement).style.cssText;
      image.src = live.toDataURL("image/png");
      copy.replaceWith(image);
    } catch {
      // Tainted: it stays the empty box a copy of a canvas is.
    }
    return;
  }
  const root = (live as HTMLElement).shadowRoot;
  if (root) {
    const sheets = (root.adoptedStyleSheets ?? []).map((sheet) => Array.from(sheet.cssRules, (rule) => rule.cssText).join("\n")).join("\n");
    if (sheets) copy.append(Object.assign(document.createElement("style"), { textContent: sheets }));
    for (const child of Array.from(root.children)) {
      const made = child.cloneNode(true) as Element;
      copy.append(made);
      flatten(child, made, ratioFor, swaps, jobs);
    }
  }
  // Taken before any is swapped for another, so the two lists line up.
  const [from, to] = [Array.from(live.children), Array.from(copy.children)];
  from.forEach((child, index) => to[index] && flatten(child, to[index], ratioFor, swaps, jobs));
}

/** In a copy, each picture the canvas keeps shrunk (an `<img>`, a fill) becomes the original, where there is one (see `canvas-originals.ts`). */
function swapInOriginals(root: HTMLElement, swaps: Map<string, string>) {
  if (!swaps.size) return;
  for (const element of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    if (element instanceof HTMLImageElement && swaps.has(element.src)) element.src = swaps.get(element.src)!;
    let fill = element.style.backgroundImage;
    if (!fill.includes("data:")) continue;
    for (const [data, original] of swaps) fill = fill.split(data).join(original);
    element.style.backgroundImage = fill;
  }
}

/** A list of CSS values, split at the commas that are not inside brackets. */
const listOf = (text: string) => {
  const parts: string[] = [];
  let depth = 0;
  let start = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === "(") depth++;
    else if (text[at] === ")") depth--;
    else if (text[at] === "," && !depth) {
      parts.push(text.slice(start, at).trim());
      start = at + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter(Boolean);
};
const FITS: Record<string, string> = { cover: "cover", contain: "contain", "100% 100%": "fill" };

/**
 * In a copy, a picture drawn as a CSS background (a frame's picture fill) becomes a real `<img>` laid in the same place. The drawing code shrinks a background
 * to the size it is shown at (in CSS pixels) before it scales it up, so an export at 3× of a 500px frame holding a 1500px picture came out as the 500px picture,
 * stretched; an `<img>` is drawn from the picture's own pixels. The layers keep their order, colours and gradients stay backgrounds, and a tiled picture too.
 */
function pictureBackgroundsAsImages(root: HTMLElement) {
  for (const element of Array.from(root.querySelectorAll<HTMLElement>("*"))) {
    const layers = listOf(element.style.backgroundImage);
    if (!layers.some((layer) => layer.startsWith("url("))) continue;
    const [sizes, positions, repeats] = [listOf(element.style.backgroundSize), listOf(element.style.backgroundPosition), listOf(element.style.backgroundRepeat)];
    const pick = (list: string[], at: number) => list[at % Math.max(list.length, 1)];
    // The last layer is the bottom one, and so the first thing in the element.
    const made = layers.map((layer, at) => {
      const address = layer.match(/^url\((['"]?)(.*)\1\)$/)?.[2];
      const fit = FITS[pick(sizes, at) ?? ""];
      let node: HTMLElement;
      if (address && fit) {
        node = document.createElement("img");
        (node as HTMLImageElement).src = address;
        node.style.objectFit = fit;
      } else {
        node = document.createElement("div");
        node.style.backgroundImage = layer;
        node.style.backgroundSize = pick(sizes, at) ?? "auto";
        node.style.backgroundPosition = pick(positions, at) ?? "0 0";
        node.style.backgroundRepeat = pick(repeats, at) ?? "no-repeat";
      }
      node.style.cssText += ";position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;pointer-events:none";
      return node;
    });
    element.prepend(...made.reverse());
    element.style.backgroundImage = "none";
    if (getComputedStyle(element).position === "static") element.style.position = "relative";
  }
}

/**
 * Draws what is in `rect` (in the world's own units, `unit` pixels to a unit) at the size the setting asks for, and saves it as a file. Only what is in that
 * box is taken, copied out of the world into a stage out of sight and flattened there (see `flatten`), so the camera, the selection and the rest of the canvas
 * are never part of it and nothing on the canvas is touched. What lies in the box comes out, not only the layer: its children are in it, and so is anything behind it.
 */
export async function exportLayer(world: HTMLElement, rect: Rect, unit: number, name: string, setting: ExportSetting, swaps = new Map<string, string>()) {
  const size = parseSize(setting.size);
  if (!size) throw new Error("Not a size.");
  const blob = await drawLayer(world, rect, unit, setting, swaps);
  // A browser that can't write the format (Safari has no WebP) hands back a PNG: the file says what it is.
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = fileName(name, size, EXTENSIONS[blob.type] ?? "png");
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
}

/** What `exportLayer` saves, as a picture to send somewhere else (a prototype's thumbnail). */
export async function drawLayer(world: HTMLElement, rect: Rect, unit: number, setting: ExportSetting, swaps = new Map<string, string>()): Promise<Blob> {
  const size = parseSize(setting.size);
  if (!size) throw new Error("Not a size.");
  const scale = size.kind === "x" ? size.value : size.kind === "w" ? size.value / (rect.width * unit) : size.value / (rect.height * unit);
  const perUnit = scale * unit;
  // Where the world is on screen, to say which of its layers are in the box.
  const camera = new DOMMatrix(getComputedStyle(world).transform);
  const origin = world.getBoundingClientRect();
  const inBox = (element: Element) => {
    const box = element.getBoundingClientRect();
    const [left, top] = [(box.left - origin.left) / camera.a, (box.top - origin.top) / camera.a];
    return box.width > 0 && left < rect.x + rect.width && left + box.width / camera.a > rect.x && top < rect.y + rect.height && top + box.height / camera.a > rect.y;
  };
  const stage = document.createElement("div");
  stage.setAttribute("aria-hidden", "true");
  stage.style.cssText = `position:absolute;left:-100000px;top:0;width:${rect.width}px;height:${rect.height}px;overflow:hidden;pointer-events:none`;
  const inner = document.createElement("div");
  inner.style.cssText = `position:absolute;left:${-rect.x}px;top:${-rect.y}px;width:0;height:0`;
  stage.append(inner);
  const jobs: Promise<void>[] = [];
  // What a frame is to the picture: its size on screen, over the camera's scale, over its own, is how much it is shrunk by; the picture is made as large as it will be seen.
  const ratioFor = (frame: HTMLIFrameElement) => (perUnit * frame.getBoundingClientRect().width) / camera.a / Math.max(frame.clientWidth, 1);
  for (const layer of Array.from(world.children)) {
    if (!inBox(layer)) continue;
    const copy = layer.cloneNode(true) as HTMLElement;
    // The selection's line is on the layer itself.
    copy.style.outline = "none";
    copy.style.pointerEvents = "none";
    inner.append(copy);
    flatten(layer, copy, ratioFor, swaps, jobs);
  }
  let drawn: HTMLCanvasElement;
  try {
    document.body.append(stage);
    swapInOriginals(inner, swaps);
    pictureBackgroundsAsImages(inner);
    await Promise.all(jobs);
    drawn = await rasterise(stage, { width: rect.width, height: rect.height, pixelRatio: perUnit });
  } finally {
    stage.remove();
  }
  let target = drawn;
  if (setting.format === "jpeg") {
    // JPEG has no transparency: it goes onto white rather than black.
    target = document.createElement("canvas");
    target.width = drawn.width;
    target.height = drawn.height;
    const context = target.getContext("2d");
    if (context) {
      context.fillStyle = "#ffffff";
      context.fillRect(0, 0, target.width, target.height);
      context.drawImage(drawn, 0, 0);
    }
  }
  const blob = await new Promise<Blob | null>((done) => target.toBlob(done, MIME[setting.format], setting.quality / 100));
  if (!blob) throw new Error("No picture.");
  return blob;
}
