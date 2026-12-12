import { flow, type Box, type Layout } from "./canvas-layout.ts";
import type { CanvasFrame, FillLayer, FrameExtras, Piece, Sizing } from "./canvas-saved.ts";
import { parseFilters, parseGradients, parseShadows, rotationOf, splitTop, hasFilters } from "./css-look.ts";
import { styleOf as typeStyleOf, typeStylesNow } from "./design-system/type-styles.ts";

/**
 * Detach instance: a component drawn on the canvas as itself, taken apart into the layers it is made of: a frame for each element (so it is grouped as the real code is),
 * the words as text layers, and an icon as a picture. Read from what the browser has drawn, so it is exactly the component as it looks, in whatever props it has.
 *
 * Colours and type stay linked to the studio's tokens: a layer is given `var(--accent)`, not the colour it comes to, so a change to the token changes the layer. The
 * token is the one the component's own classes name (`bg-accent`, `text-14`), not a guess from the colour; and a component in the other theme keeps it (`theme`).
 *
 * Two halves. `readInstance` reads the page (a DOM, so only in the browser) into a plain tree in the component's own pixels; `toLayers` turns that tree into canvas layers,
 * and is pure, so it is checked without a browser (scripts/check-design-system.mjs). An auto layout is only kept where it puts the layers exactly where the browser had them
 * (`layoutFrom`): where it can't, the layers keep the places they were drawn at, and look the same.
 */

export type Look = { fill?: string; /** The token the fill is, when the component names one: `--accent`. */ fillVar?: string; stroke?: string; strokeVar?: string; strokeWidth?: number; radius?: number; opacity?: number; /** A picture behind the frame (a CSS background image), as data and how it sits. */ image?: { data: string; mode: "fill" | "fit" | "stretch" | "tile" }; /** It cuts off what is in it at its edge (`overflow` other than visible), as a rounded picture inside a rounded box is. */ clip?: boolean; extras?: RawExtras };
export type Detached =
  | { kind: "frame"; name: string; x: number; y: number; width: number; height: number; look: Look; z?: number; layout?: Layout; sizing?: Sizing; children: Detached[] }
  | { kind: "text"; /** The font stack as the page set it, and whether it was italic: drawn in the same face when the studio has it (a copy brings its own `@font-face` rules). */ fontFace?: string; italic?: boolean; text: string; x: number; y: number; width: number; height: number; size: number; weight: number; color: string; colorVar?: string; /** The typography style it is, when it is exactly one (`body-14`): all of its size, weight, line height and spacing are then the style's. */ typeStyle?: string; /** The tokens the size, the line height and the spacing are: `--fs-14`, `--leading-normal`, `--tracking-tight`. */ sizeVar?: string; leadingVar?: string; trackingVar?: string; lineHeight: number; letterSpacing: number; align?: "center" | "right"; family?: "diatype" | "marist"; wrap?: number; /** `underline` or `line-through`, and a `text-shadow` as CSS. */ decoration?: string; shadow?: string }
  | { kind: "icon"; name: string; x: number; y: number; width: number; height: number; png: string; /** How the picture sits in its box (an icon is fitted; a photo fills it). */ mode?: "fill" | "fit" | "stretch" | "tile"; radius?: number; opacity?: number; extras?: RawExtras; z?: number };

// ---- Tokens, from the classes a component names them with

/** Whether a name is one of the studio's tokens (`--accent`): the page has it. */
export type IsToken = (name: string) => boolean;

/**
 * The token a colour utility names: `bg-accent` is `--accent`, `text-accent-foreground` is `--accent-foreground`, `border-border` is `--border`, `bg-[var(--control-hover)]` is
 * `--control-hover`. A colour with an opacity (`bg-accent/50`), one under a state (`hover:bg-…`) and a size (`text-14`) are not it. `prefix` is `bg`, `text` or `border`.
 */
export function tokenOfClasses(classes: string[], prefix: "bg" | "text" | "border", isToken: IsToken): string | undefined {
  for (const name of classes) {
    if (name.includes(":")) continue;
    const arbitrary = name.match(new RegExp(`^${prefix}-\\[var\\((--[\\w-]+)\\)\\]$`));
    if (arbitrary && isToken(arbitrary[1])) return arbitrary[1];
    const named = name.match(new RegExp(`^${prefix}-([a-z][a-z0-9-]*)$`));
    if (named && isToken(`--${named[1]}`)) return `--${named[1]}`;
  }
  return undefined;
}

/** The size token a class names: `text-14` is `--fs-14` (when the page has it, and it is that size). */
export function sizeTokenOfClasses(classes: string[], isToken: IsToken): string | undefined {
  for (const name of classes) {
    const match = name.match(/^text-(\d+)$/);
    if (match && isToken(`--fs-${match[1]}`)) return `--fs-${match[1]}`;
  }
  return undefined;
}

/** A token a class names for one property, written as `tracking-[var(--tracking-tight)]` or, for the studio's own names, `tracking-tight`. */
export function namedTokenOfClasses(classes: string[], property: "tracking" | "leading", isToken: IsToken): string | undefined {
  for (const name of classes) {
    if (name.includes(":")) continue;
    const arbitrary = name.match(new RegExp(`^${property}-\\[var\\((--${property}-[\\w-]+)\\)\\]$`));
    if (arbitrary && isToken(arbitrary[1])) return arbitrary[1];
    const named = name.match(new RegExp(`^${property}-([a-z]+)$`));
    if (named && isToken(`--${property}-${named[1]}`)) return `--${property}-${named[1]}`;
  }
  return undefined;
}

// ---- Auto layout: only where it reproduces what was drawn

/** What the browser says of a flex container, as plain values. */
export type FlexFacts = {
  display: string;
  direction: string;
  wrap: string;
  gap: number;
  alignItems: string;
  justify: string;
  padding: { top: number; right: number; bottom: number; left: number };
  /** Something in it is positioned on its own (a spinner over the words): the rest is not laid out around it. */
  hasAbsolute: boolean;
  /** For a grid: how many columns it has and the gap between its rows (`gap` is the one between columns). */
  grid?: { columns: number; rowGap: number };
};

const near = (a: number, b: number, by = 1) => Math.abs(a - b) <= by;

/** The auto layout that puts `kids` where they are (and whether the frame hugs them), or none. Boxes are in pixels, from the frame's top left. */
export function layoutFrom(facts: FlexFacts, frame: { width: number; height: number }, kids: Box[]): { layout: Layout; sizing: Sizing } | undefined {
  const { top, right, bottom, left } = facts.padding;
  if (facts.hasAbsolute || !kids.length || !near(left, right, 0.5) || !near(top, bottom, 0.5)) return undefined;
  // A grid, or a row that wraps (read as the grid its rows make): the canvas's grid sizes each column by its widest box and each row by its tallest, so it is kept only where
  // that puts every box exactly where the browser did.
  if (/grid/.test(facts.display) || (/flex/.test(facts.display) && facts.wrap !== "nowrap" && !facts.direction.startsWith("column"))) {
    const rowsOf = new Set(kids.map((kid) => Math.round(kid.y + kid.height / 2)));
    const columns = facts.grid?.columns ?? Math.max(1, Math.round(kids.length / Math.max(1, rowsOf.size)));
    const gridLayout: Layout = {
      direction: "grid",
      columns,
      gap: Math.round(facts.gap * 100) / 100,
      rowGap: Math.round((facts.grid?.rowGap ?? facts.gap) * 100) / 100,
      align: /^(center)$/.test(facts.alignItems) ? "center" : /^(flex-end|end)$/.test(facts.alignItems) ? "end" : "start",
      padding: 0,
      paddingX: left,
      paddingY: top,
    };
    const laid = flow(kids, gridLayout);
    if (!kids.every((kid) => near(laid.positions[kid.id].x, kid.x) && near(laid.positions[kid.id].y, kid.y))) return undefined;
    return { layout: gridLayout, sizing: { width: near(laid.width, frame.width) ? "hug" : "fixed", height: near(laid.height, frame.height) ? "hug" : "fixed" } };
  }
  if (!/flex/.test(facts.display) || facts.wrap !== "nowrap" || /reverse/.test(facts.direction)) return undefined;
  const row = !facts.direction.startsWith("column");
  const layout: Layout = {
    direction: row ? "row" : "column",
    gap: Math.round(facts.gap * 100) / 100,
    align: /^(center)$/.test(facts.alignItems) ? "center" : /^(flex-end|end)$/.test(facts.alignItems) ? "end" : "start",
    padding: 0,
    paddingX: left,
    paddingY: top,
    ...(facts.justify === "space-between" ? { justify: "between" as const } : facts.justify === "center" ? { justify: "center" as const } : /^(flex-end|end)$/.test(facts.justify) ? { justify: "end" as const } : {}),
  };
  // Hugging a side is when what is in it, laid out, is that size; otherwise the frame has its own size and they are laid out in it.
  const hug = flow(kids, layout);
  const [hugWidth, hugHeight] = [near(hug.width, frame.width), near(hug.height, frame.height)];
  const [mainHug, crossHug] = row ? [hugWidth, hugHeight] : [hugHeight, hugWidth];
  const [padMain, padCross] = row ? [left, top] : [top, left];
  const inner = { main: (row ? frame.width : frame.height) - padMain * 2, cross: (row ? frame.height : frame.width) - padCross * 2 };
  const placed = flow(kids, layout, { cross: crossHug ? 0 : inner.cross, main: mainHug ? undefined : inner.main });
  if (!kids.every((kid) => near(placed.positions[kid.id].x, kid.x) && near(placed.positions[kid.id].y, kid.y))) return undefined;
  return { layout, sizing: { width: hugWidth ? "hug" : "fixed", height: hugHeight ? "hug" : "fixed" } };
}

// ---- A tree of layers into the canvas's own

type Made = { frames: CanvasFrame[]; pieces: { piece: Piece; x: number; y: number }[]; root: string };

/**
 * The canvas's layers for a tree. `origin` is where its top left goes on the canvas; sizes are halved (`scale`, the canvas draws everything at half) except the words,
 * which keep their own size as a text does. `picture` keeps an icon's picture and says its name. Frames come before what is in them, so they are drawn under it.
 */
export function toLayers(tree: Detached, origin: { x: number; y: number }, options: { scale: number; parent?: string; name?: string; /** The component was in the other theme from the page: its layers are too, so its tokens come to what they did there. */ theme?: "light" | "dark"; id: (prefix: string) => string; picture: (png: string) => string }): Made {
  const { scale, theme } = options;
  const linked = (value: string | undefined, token: string | undefined) => (token ? `var(${token})` : value);
  const frames: CanvasFrame[] = [];
  const pieces: Made["pieces"] = [];
  const place = (node: Detached, parent: string | undefined, name?: string): string | undefined => {
    const [x, y] = [origin.x + node.x * scale, origin.y + node.y * scale];
    if (node.kind === "text") {
      const props: Piece["props"] = {
        text: node.text,
        size: Math.round(node.size * 100) / 100,
        weight: node.weight,
        color: linked(node.color, node.colorVar) ?? node.color,
        lineHeight: Math.round(node.lineHeight),
        letterSpacing: Math.round(node.letterSpacing * 100) / 100,
        ...(node.typeStyle ? { typeStyle: node.typeStyle } : {}),
        ...(node.sizeVar ? { sizeVar: node.sizeVar } : {}),
        ...(node.leadingVar ? { leadingVar: node.leadingVar } : {}),
        ...(node.trackingVar ? { trackingVar: node.trackingVar } : {}),
        ...(theme ? { theme } : {}),
        ...(node.family ? { family: node.family } : {}),
        ...(node.fontFace ? { fontFace: node.fontFace } : {}),
        ...(node.italic ? { italic: true } : {}),
        ...(node.decoration ? { decoration: node.decoration } : {}),
        ...(node.shadow ? { textShadow: node.shadow } : {}),
        ...(node.align ? { align: node.align } : {}),
        ...(node.wrap ? { w: node.wrap } : {}),
      };
      pieces.push({ piece: { id: options.id("piece"), kind: "text", story: "", label: node.text.slice(0, 40), ...(parent ? { parent } : {}), props, width: node.wrap ?? Math.ceil(node.width), height: Math.ceil(node.height) }, x, y });
      return undefined;
    }
    const id = options.id("frame");
    if (node.kind === "icon") {
      frames.push({ id, name: node.name, x, y, width: node.width * scale, height: node.height * scale, ...(parent ? { parent } : {}), fill: "transparent", ...(node.png ? { fillImage: { name: options.picture(node.png), mode: node.mode ?? "fit" } } : {}), ...(node.radius ? { radius: node.radius * scale } : {}), ...(node.opacity !== undefined ? { opacity: node.opacity } : {}), ...(layerLook(node.extras, scale).extras ? { extras: layerLook(node.extras, scale).extras } : {}), ...(theme ? { theme } : {}) });
      return id;
    }
    const { look } = node;
    const { extras, gradients } = layerLook(look.extras, scale);
    frames.push({
      id,
      name: name ?? node.name,
      x,
      y,
      width: node.width * scale,
      height: node.height * scale,
      ...(parent ? { parent } : {}),
      fill: linked(look.fill, look.fillVar) ?? "transparent",
      // A picture behind it goes over its colour, as the browser draws a background image over a background colour.
      ...(look.image || gradients.length
        ? { fills: [...gradients, ...(look.image ? [{ kind: "image" as const, name: options.picture(look.image.data), mode: look.image.mode }] : []), { kind: "solid" as const, color: linked(look.fill, look.fillVar) ?? "transparent" }] }
        : {}),
      ...(theme ? { theme } : {}),
      ...(look.radius ? { radius: look.radius * scale } : {}),
      ...(look.clip ? { clip: true } : {}),
      ...(extras ? { extras } : {}),
      ...(look.stroke ? { stroke: linked(look.stroke, look.strokeVar), strokeWidth: (look.strokeWidth ?? 1) * scale } : {}),
      ...(look.opacity !== undefined ? { opacity: look.opacity } : {}),
      ...(node.layout ? { layout: node.layout } : {}),
      ...(node.sizing ? { sizing: node.sizing } : {}),
    });
    for (const child of node.children) place(child, id);
    return id;
  };
  const root = place(tree, options.parent, options.name) ?? "";
  return { frames, pieces, root };
}

// ---- Looks the canvas takes as CSS

/** A CSS value with every pixel length scaled (shadows, gradients, blurs): the canvas draws a page at a fraction of its size. */
export const scaleCss = (value: string, scale: number) => value.replace(/(-?\d*\.?\d+)px/g, (_, number: string) => `${Math.round(parseFloat(number) * scale * 100) / 100}px`);

/** The gradient layers of a computed `background-image`, kept together as CSS; the pictures in it are read on their own. */
export const gradientsOf = (backgroundImage: string) => splitTop(backgroundImage).filter((layer) => /^(repeating-)?(linear|radial|conic)-gradient\(/.test(layer)).join(", ");

/** A computed `transform` as the four numbers that turn and scale (about the middle), or none when it is a plain move, or in three dimensions. */
export function matrixOf(transform: string): [number, number, number, number] | undefined {
  const match = /^matrix\(([^)]+)\)$/.exec(transform.trim());
  if (!match) return undefined;
  const [a, b, c, d] = match[1].split(",").map(parseFloat);
  if (![a, b, c, d].every(Number.isFinite) || (near(a, 1, 0.0005) && near(b, 0, 0.0005) && near(c, 0, 0.0005) && near(d, 1, 0.0005))) return undefined;
  return [a, b, c, d];
}

/** What a page says of an element that the canvas keeps in `FrameExtras` and the fills: as the browser reports it, in the page's pixels. */
export type RawExtras = {
  corners?: [number, number, number, number];
  shadow?: string;
  gradient?: string;
  blend?: string;
  filter?: string;
  backdrop?: string;
  matrix?: [number, number, number, number];
  border?: { widths: [number, number, number, number]; style: string; color: string };
};

/** A page's extras as the canvas keeps them, in its own units: the gradients it can say become fills (top first), the shadows and filters structured, the rest as CSS. */
export function layerLook(raw: RawExtras | undefined, scale: number): { extras?: FrameExtras; gradients: FillLayer[] } {
  if (!raw) return { gradients: [] };
  const { fills, raw: left } = parseGradients(raw.gradient ?? "");
  const shadows = parseShadows(raw.shadow ?? "").map((one) => ({ ...one, x: one.x * scale, y: one.y * scale, blur: one.blur * scale, spread: one.spread * scale }));
  const scaled = (filters: ReturnType<typeof parseFilters>) => (filters.blur ? { ...filters, blur: filters.blur * scale } : filters);
  const filter = scaled(parseFilters(raw.filter ?? ""));
  const backdrop = scaled(parseFilters(raw.backdrop ?? ""));
  const turn = raw.matrix ? rotationOf(raw.matrix) : undefined;
  const extras: FrameExtras = {
    ...(raw.corners ? { corners: raw.corners.map((corner) => corner * scale) as FrameExtras["corners"] } : {}),
    ...(shadows.length ? { shadows } : {}),
    ...(left ? { gradient: scaleCss(left, scale) } : {}),
    ...(raw.blend ? { blend: raw.blend } : {}),
    ...(hasFilters(filter) ? { filter } : {}),
    ...(hasFilters(backdrop) ? { backdrop } : {}),
    ...(raw.matrix ? (turn !== null && turn !== undefined ? { rotation: turn } : { matrix: raw.matrix }) : {}),
    ...(raw.border ? { border: { color: raw.border.color, style: (["dashed", "dotted"].includes(raw.border.style) ? raw.border.style : "solid") as "solid" | "dashed" | "dotted", widths: raw.border.widths.map((width) => width * scale) as [number, number, number, number] } } : {}),
  };
  return { gradients: fills, ...(Object.keys(extras).length ? { extras } : {}) };
}

// ---- The page into a tree (in the browser)

const clear = (color: string) => !color || color === "transparent" || /^rgba\(\s*\d+,\s*\d+,\s*\d+,\s*0\s*\)$/.test(color);

/** An icon is a picture: its svg drawn at twice its size, in the colour the text around it has, as a PNG (the canvas keeps pictures of those kinds). */
async function pictureOfSvg(svg: SVGSVGElement, width: number, height: number): Promise<string | null> {
  const clone = svg.cloneNode(true) as SVGSVGElement;
  // What the page's stylesheet gave it is written on it, as it is no longer in the page.
  const from = [svg, ...svg.querySelectorAll("*")];
  const to = [clone, ...clone.querySelectorAll("*")];
  from.forEach((node, at) => {
    const css = getComputedStyle(node);
    const target = to[at] as SVGElement;
    for (const [attribute, value] of [["fill", css.fill], ["stroke", css.stroke], ["stroke-width", css.strokeWidth], ["stroke-linecap", css.strokeLinecap], ["stroke-linejoin", css.strokeLinejoin], ["opacity", css.opacity]] as const) if (value) target.setAttribute(attribute, value);
  });
  clone.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  clone.setAttribute("width", String(width));
  clone.setAttribute("height", String(height));
  try {
    const image = new Image();
    image.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(new XMLSerializer().serializeToString(clone))}`;
    await image.decode();
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.ceil(width * 2));
    canvas.height = Math.max(1, Math.ceil(height * 2));
    canvas.getContext("2d")?.drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/png");
  } catch {
    return null;
  }
}

/**
 * A picture's own bytes, as data: exactly what the page shows, with no re-drawing, so it is quick and nothing is lost. A data address is it already. Another address is fetched,
 * and where its host won't let a page read it (the usual case for a dev server on another port) the studio fetches it for us (`/api/export-images`). A picture
 * over 600KB is shrunk (to 1600 on its longest side, as WebP) so the canvas and its cloud copy stay light; null when it can't be read.
 */
async function pictureOfImage(src: string): Promise<string | null> {
  if (!src || /^(about|javascript):/.test(src)) return null;
  const fetched = async (address: string) => {
    const response = await fetch(address).catch(() => null);
    return response?.ok ? await response.blob() : null;
  };
  let blob = await fetched(src);
  if (!blob && /^https?:/.test(src)) blob = await fetched(`/api/export-images?src=${encodeURIComponent(src)}`);
  if (!blob || !blob.type.startsWith("image/")) return null;
  if (blob.size > 600_000 && !/svg|gif/.test(blob.type)) {
    try {
      const bitmap = await createImageBitmap(blob);
      const ratio = Math.min(1, 1600 / Math.max(bitmap.width, bitmap.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.max(1, Math.round(bitmap.width * ratio));
      canvas.height = Math.max(1, Math.round(bitmap.height * ratio));
      canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      blob = (await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.88))) ?? blob;
    } catch {
      // Kept as it was.
    }
  }
  return new Promise<string | null>((done) => {
    const reader = new FileReader();
    reader.onload = () => done(String(reader.result));
    reader.onerror = () => done(null);
    reader.readAsDataURL(blob!);
  });
}

/** The tree of layers a component is made of, as the browser has drawn it, in the component's own pixels from the top left of `root`; and the theme it was in, when it was not the page's. */
export async function readInstance(root: HTMLElement, options: { /** Link colours and type to the tokens the classes name (on by default). Off to take every value literally. */ linked?: boolean } = {}): Promise<{ tree: Detached; theme?: "light" | "dark" }> {
  const linked = options.linked !== false;
  const origin = root.getBoundingClientRect();
  const page = getComputedStyle(document.documentElement);
  const styles = linked ? typeStylesNow() : [];
  const isToken: IsToken = (name) => linked && page.getPropertyValue(name).trim() !== "";
  const classesOf = (element: Element) => (element.getAttribute("class") ?? "").split(/\s+/).filter(Boolean);
  // A token's value as a number: `0.875rem` is 14 (pixels), `1.5` is 1.5, `-0.01em` is -0.01.
  const valueOf = (name: string) => {
    const text = page.getPropertyValue(name).trim();
    return text.endsWith("rem") ? parseFloat(text) * 16 : parseFloat(text);
  };
  /** The elements from this one up to the component's root: what a size, a colour or a spacing is inherited through. */
  const up = (element: Element) => {
    const chain: Element[] = [];
    for (let at: Element | null = element; at; at = at.parentElement) {
      chain.push(at);
      if (at === root) break;
    }
    return chain;
  };
  // How big a pixel of the component is on screen: the canvas's zoom, and the half it draws everything at.
  const k = root.offsetWidth ? origin.width / root.offsetWidth : 1;
  const relative = (rect: DOMRect) => ({ x: (rect.left - origin.left) / k, y: (rect.top - origin.top) / k, width: rect.width / k, height: rect.height / k });

  /** The words of a text node, or (`given`) of a field, whose value is not a node: its words and the room they have, in the component's pixels. */
  const readText = (node: Text | null, owner: Element, given?: { text: string; box: { x: number; y: number; width: number; height: number }; faded?: boolean }): Detached | null => {
    const text = (given?.text ?? node?.textContent ?? "").replace(/\s+/g, " ").trim();
    let lines = 1;
    let box = given?.box ?? { x: 0, y: 0, width: 0, height: 0 };
    if (!given) {
      const range = document.createRange();
      range.selectNodeContents(node!);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
      if (!rects.length) return null;
      lines = new Set(rects.map((rect) => Math.round(rect.top))).size;
      box = relative(range.getBoundingClientRect());
    }
    if (!text) return null;
    const css = getComputedStyle(owner);
    const size = parseFloat(css.fontSize) || 16;
    const lineHeight = css.lineHeight.endsWith("px") ? parseFloat(css.lineHeight) : box.height / lines;
    // The layer is as tall as its lines are, the words in the middle of each, as the browser set them.
    const height = lineHeight * lines;
    const top = box.y - (height - box.height) / 2;
    const spacing = css.letterSpacing === "normal" ? 0 : parseFloat(css.letterSpacing) || 0;
    const chain = up(owner).map(classesOf);
    const nearest = <T,>(find: (classes: string[]) => T | undefined) => chain.map(find).find((found) => found !== undefined);
    const weight = parseInt(css.fontWeight, 10) || 400;
    // Exactly one of the typography styles: size, weight, line height and spacing together.
    const typeStyle = typeStyleOf(styles, { size, weight, lineHeight: (lineHeight / size) * 100, letterSpacing: (spacing / size) * 100 });
    const sizeVar = nearest((classes) => sizeTokenOfClasses(classes, isToken));
    const leading = nearest((classes) => namedTokenOfClasses(classes, "leading", isToken)) ?? (isToken("--leading-normal") ? "--leading-normal" : undefined);
    const tracking = nearest((classes) => namedTokenOfClasses(classes, "tracking", isToken)) ?? (isToken("--tracking-normal") ? "--tracking-normal" : undefined);
    return {
      kind: "text",
      text: css.textTransform === "uppercase" ? text.toUpperCase() : css.textTransform === "lowercase" ? text.toLowerCase() : css.textTransform === "capitalize" ? text.replace(/(^|\s)(\S)/g, (_, space: string, letter: string) => space + letter.toUpperCase()) : text,
      x: box.x,
      y: top,
      width: box.width,
      height,
      size,
      weight: parseInt(css.fontWeight, 10) || 400,
      color: given?.faded ? `color-mix(in srgb, ${css.color} 50%, transparent)` : css.color,
      fontFace: css.fontFamily,
      ...(/underline|line-through/.test(css.textDecorationLine) ? { decoration: css.textDecorationLine.replace(/overline/, "").trim() } : {}),
      ...(css.textShadow && css.textShadow !== "none" ? { shadow: css.textShadow } : {}),
      ...(css.fontStyle === "italic" ? { italic: true } : {}),
      // Linked where the token the classes name is what was drawn: a link that doesn't come to the same would change how it looks.
      ...(!given?.faded && nearest((classes) => tokenOfClasses(classes, "text", isToken)) ? { colorVar: nearest((classes) => tokenOfClasses(classes, "text", isToken)) } : {}),
      ...(sizeVar && Math.abs(valueOf(sizeVar) - size) < 0.5 ? { sizeVar } : {}),
      ...(leading && Math.abs(valueOf(leading) - lineHeight / size) < 0.02 ? { leadingVar: leading } : {}),
      ...(tracking && Math.abs(valueOf(tracking) - spacing / size) < 0.002 ? { trackingVar: tracking } : {}),
      ...(typeStyle ? { typeStyle } : {}),
      lineHeight: (lineHeight / size) * 100,
      letterSpacing: (spacing / size) * 100,
      ...(css.textAlign === "center" || css.textAlign === "right" ? { align: css.textAlign as "center" | "right" } : {}),
      ...(/diatype/i.test(css.fontFamily) ? { family: "diatype" as const } : /marist/i.test(css.fontFamily) ? { family: "marist" as const } : {}),
      ...(lines > 1 ? { wrap: Math.ceil(box.width) + 1 } : {}),
    };
  };

  /** The four corners (top left, top right, bottom right, bottom left) in pixels: a percentage is of the box, and none is more than half a side. */
  const cornersOf = (css: CSSStyleDeclaration, width: number, height: number) => {
    const px = (value: string) => {
      const number = parseFloat(value) || 0;
      return Math.min(value.trim().endsWith("%") ? (number / 100) * Math.min(width, height) : number, width / 2, height / 2);
    };
    return [css.borderTopLeftRadius, css.borderTopRightRadius, css.borderBottomRightRadius, css.borderBottomLeftRadius].map(px) as [number, number, number, number];
  };
  /** The largest corner: the one the panel shows, and all four where they are alike. */
  const radiusOf = (css: CSSStyleDeclaration, width: number, height: number) => Math.max(...cornersOf(css, width, height));

  /** What the canvas has no field for, as CSS: unlike corners, shadows, gradients, how it blends and is filtered, a turn, a border that is dashed or on some sides only. */
  const extrasOf = (css: CSSStyleDeclaration, width: number, height: number, turn?: RawExtras["matrix"]): RawExtras | undefined => {
    const corners = cornersOf(css, width, height);
    const widths = [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth].map(parseFloat) as [number, number, number, number];
    const sides = [css.borderTopStyle, css.borderRightStyle, css.borderBottomStyle, css.borderLeftStyle];
    const shown = widths.map((width, at) => (sides[at] !== "none" && sides[at] !== "hidden" ? width : 0)) as [number, number, number, number];
    const colour = [css.borderTopColor, css.borderRightColor, css.borderBottomColor, css.borderLeftColor].find((color, at) => shown[at] > 0 && !clear(color));
    const evenSolid = shown[0] > 0 && shown.every((one) => one === shown[0]) && sides.every((one) => one === "solid");
    const gradient = gradientsOf(css.backgroundImage);
    const backdrop = css.backdropFilter && css.backdropFilter !== "none" ? css.backdropFilter : "";
    const extras: RawExtras = {
      ...(corners.some((corner) => Math.abs(corner - corners[0]) > 0.01) ? { corners } : {}),
      ...(css.boxShadow && css.boxShadow !== "none" ? { shadow: css.boxShadow } : {}),
      ...(gradient ? { gradient } : {}),
      ...(css.mixBlendMode && css.mixBlendMode !== "normal" ? { blend: css.mixBlendMode } : {}),
      ...(css.filter && css.filter !== "none" ? { filter: css.filter } : {}),
      ...(backdrop ? { backdrop } : {}),
      ...(turn ? { matrix: turn } : {}),
      ...(colour && !evenSolid ? { border: { widths: shown, style: sides.find((one, at) => shown[at] > 0) ?? "solid", color: colour } } : {}),
    };
    return Object.keys(extras).length ? extras : undefined;
  };

  const walk = async (element: Element, label?: string): Promise<Detached | null> => {
    const css = getComputedStyle(element);
    if (css.display === "none" || css.visibility === "hidden") return null;
    let box = relative(element.getBoundingClientRect());
    if (!box.width || !box.height) return null;
    // Turned or scaled, a box with nothing but itself in it is drawn at its own size, about its middle, as it is on the page; what has things in it keeps the room it takes up.
    const turn = matrixOf(css.transform);
    const own = element as HTMLElement;
    if (turn && own.offsetWidth && own.offsetHeight && (element.tagName === "IMG" || !element.childNodes.length)) {
      box = { x: box.x + box.width / 2 - own.offsetWidth / 2, y: box.y + box.height / 2 - own.offsetHeight / 2, width: own.offsetWidth, height: own.offsetHeight };
    }
    const z = css.zIndex !== "auto" && Number.isFinite(parseInt(css.zIndex, 10)) ? parseInt(css.zIndex, 10) : undefined;
    if (element.tagName.toLowerCase() === "svg") {
      const png = await pictureOfSvg(element as SVGSVGElement, box.width, box.height);
      return png ? { kind: "icon", name: "Icon", ...box, png, ...(z !== undefined ? { z } : {}) } : null;
    }
    if (element.tagName === "IMG") {
      const img = element as HTMLImageElement;
      const fit = css.objectFit === "cover" ? "fill" : css.objectFit === "contain" || css.objectFit === "scale-down" ? "fit" : "stretch";
      const data = await pictureOfImage(img.currentSrc || img.src);
      const radius = radiusOf(css, box.width, box.height);
      // A picture that can't be read is an empty frame of its size, so the layout still holds.
      const extras = extrasOf(css, box.width, box.height, turn);
      return { kind: "icon", name: img.alt?.trim() || "Image", ...box, png: data ?? "", mode: fit, radius, ...(parseFloat(css.opacity) < 1 ? { opacity: parseFloat(css.opacity) } : {}), ...(extras ? { extras } : {}), ...(z !== undefined ? { z } : {}) };
    }
    // Everything inside is read at once, so the pictures are fetched side by side and not one after another; the order they were in is kept.
    const hasAbsolute = Array.from(element.children).some((child) => ["absolute", "fixed"].includes(getComputedStyle(child).position));
    const read = await Promise.all(
      Array.from(element.childNodes).map((node) => {
        if (node.nodeType === Node.TEXT_NODE) return Promise.resolve(readText(node as Text, element));
        // Not `instanceof`: an element of a page in a frame is not an instance of this window's Element.
        if (node.nodeType === Node.ELEMENT_NODE) return walk(node as Element);
        return Promise.resolve(null);
      }),
    );
    const children = read.filter((one): one is Detached => !!one);
    // A field's words are its value, not a node of the page: drawn as the text they are.
    const tag = element.tagName.toLowerCase();
    if (tag === "textarea" || tag === "select" || (tag === "input" && !/^(checkbox|radio|range|file|color|hidden|image)$/.test((element as HTMLInputElement).type))) {
      const field = element as HTMLInputElement;
      const value = tag === "select" ? ((element as unknown as HTMLSelectElement).selectedOptions[0]?.text ?? "") : field.value;
      const shown = value || field.placeholder || "";
      const edge = (side: "Top" | "Right" | "Bottom" | "Left") => (parseFloat(css[`border${side}Width`]) || 0) + (parseFloat(css[`padding${side}`]) || 0);
      const size = parseFloat(css.fontSize) || 16;
      const line = css.lineHeight.endsWith("px") ? parseFloat(css.lineHeight) : size * 1.25;
      const words = readText(null, element, {
        text: shown,
        faded: !value,
        box: { x: box.x + edge("Left"), y: tag === "textarea" ? box.y + edge("Top") : box.y + (box.height - line) / 2, width: Math.max(0, box.width - edge("Left") - edge("Right")), height: line },
      });
      if (words) children.push(words);
    }
    const borders = [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth].map(parseFloat);
    const even = borders[0] > 0 && borders.every((width) => width === borders[0]) && [css.borderTopStyle, css.borderRightStyle, css.borderBottomStyle, css.borderLeftStyle].every((style) => style === "solid") && !clear(css.borderTopColor);
    const radius = radiusOf(css, box.width, box.height);
    const classes = classesOf(element);
    const fillVar = clear(css.backgroundColor) ? undefined : tokenOfClasses(classes, "bg", isToken);
    const strokeVar = even ? tokenOfClasses(classes, "border", isToken) : undefined;
    const back = /url\(["']?([^"')]+)["']?\)/.exec(css.backgroundImage);
    const backed = back ? await pictureOfImage(back[1]) : null;
    const backMode = css.backgroundRepeat !== "no-repeat" && css.backgroundRepeat !== "repeat-x repeat-y" && css.backgroundRepeat.includes("repeat") ? "tile" : css.backgroundSize === "contain" ? "fit" : css.backgroundSize === "100% 100%" ? "stretch" : "fill";
    const extras = extrasOf(css, box.width, box.height, turn);
    const look: Look = {
      ...(backed ? { image: { data: backed, mode: backMode as "fill" | "fit" | "stretch" | "tile" } } : {}),
      ...(clear(css.backgroundColor) ? {} : { fill: css.backgroundColor }),
      ...(fillVar ? { fillVar } : {}),
      ...(even ? { stroke: css.borderTopColor, strokeWidth: borders[0] } : {}),
      ...(strokeVar ? { strokeVar } : {}),
      ...(radius > 0 ? { radius } : {}),
      ...(css.overflowX !== "visible" || css.overflowY !== "visible" ? { clip: true } : {}),
      ...(parseFloat(css.opacity) < 1 ? { opacity: parseFloat(css.opacity) } : {}),
      ...(extras ? { extras } : {}),
    };
    // An element that is only its words (a `<p>`, a `<span>`), drawing nothing of its own and with no room round them, is a text layer, as in Figma: not a frame with a
    // text in it, which would be written back as a box with the words placed absolutely inside. The component's own top element is always a frame.
    const padded = ["Top", "Right", "Bottom", "Left"].some((side) => (parseFloat(css[`padding${side}` as "paddingTop"]) || 0) > 0 || (parseFloat(css[`border${side}Width` as "borderTopWidth"]) || 0) > 0);
    if (element !== root && children.length === 1 && children[0].kind === "text" && !Object.keys(look).length && !padded) return children[0];
    // Where the layers are in the frame, from its own top left.
    const inside: Box[] = children.map((child, at) => ({ id: String(at), x: child.x - box.x, y: child.y - box.y, width: child.width, height: child.height }));
    const arranged = layoutFrom(
      {
        display: css.display,
        direction: css.flexDirection,
        wrap: css.flexWrap,
        gap: parseFloat(css.flexDirection.startsWith("column") && !/grid/.test(css.display) ? css.rowGap : css.columnGap) || 0,
        alignItems: css.alignItems,
        justify: css.justifyContent,
        padding: { top: parseFloat(css.paddingTop), right: parseFloat(css.paddingRight), bottom: parseFloat(css.paddingBottom), left: parseFloat(css.paddingLeft) },
        hasAbsolute,
        ...(/grid/.test(css.display) ? { grid: { columns: css.gridTemplateColumns.split(/\s+/).filter((track) => track && track !== "none").length || 1, rowGap: parseFloat(css.rowGap) || 0 } } : {}),
      },
      box,
      inside,
    );
    // Stacked as the page stacked them (a higher `z-index` over a lower), where an auto layout isn't holding them in their order.
    if (!arranged && children.some((child) => child.kind !== "text" && child.z)) {
      const order = new Map(children.map((child, at) => [child, at]));
      children.sort((a, b) => ((a.kind === "text" ? 0 : (a.z ?? 0)) - (b.kind === "text" ? 0 : (b.z ?? 0))) || order.get(a)! - order.get(b)!);
    }
    return { kind: "frame", name: label ?? element.tagName.toLowerCase(), ...box, look, ...(z !== undefined ? { z } : {}), ...(arranged ?? {}), children };
  };

  const tree = (await walk(root)) ?? { kind: "frame" as const, name: "Component", x: 0, y: 0, width: root.offsetWidth, height: root.offsetHeight, look: {}, children: [] };
  // On the element the component is drawn in (see `ComponentBox`), not the page's own: a component with none follows the page, and so do its layers.
  const themed = root.parentElement?.getAttribute("data-theme");
  return { tree, ...(themed === "light" || themed === "dark" ? { theme: themed } : {}) };
}

/**
 * A tree read from a prototype, with its links to tokens made safe for the studio: a link stays only where the studio's own token comes to exactly what the page drew (a
 * colour that is the same colour, a size that is the same size), so a layer is linked wherever that is true and still identical wherever it isn't. The page that was read
 * (a prototype on another address, in its own window) knew its own tokens, not the studio's, so this is checked here, where the layers will be drawn. The typography
 * style is found the same way, from the numbers.
 */
export function settleLinks(tree: Detached): Detached {
  const page = getComputedStyle(document.documentElement);
  const probe = document.createElement("span");
  probe.style.cssText = "position:fixed;visibility:hidden;pointer-events:none";
  document.body.appendChild(probe);
  const colourOf = (token: string) => {
    probe.style.color = "";
    probe.style.color = `var(${token})`;
    return getComputedStyle(probe).color;
  };
  const valueOf = (name: string) => {
    const text = page.getPropertyValue(name).trim();
    return text.endsWith("rem") ? parseFloat(text) * 16 : parseFloat(text);
  };
  const styles = typeStylesNow();
  const same = (token: string | undefined, drawn: string | undefined) => (token && drawn && colourOf(token) === drawn ? token : undefined);
  const near = (token: string | undefined, value: number, within: number) => (token && Math.abs(valueOf(token) - value) < within ? token : undefined);
  const settle = (node: Detached): Detached => {
    if (node.kind === "text") {
      const typeStyle = typeStyleOf(styles, { size: node.size, weight: node.weight, lineHeight: node.lineHeight, letterSpacing: node.letterSpacing });
      const { colorVar, sizeVar, leadingVar, trackingVar, typeStyle: _was, ...rest } = node;
      void _was;
      return {
        ...rest,
        ...(same(colorVar, node.color) ? { colorVar } : {}),
        ...(near(sizeVar, node.size, 0.5) ? { sizeVar } : {}),
        ...(near(leadingVar, node.lineHeight / 100, 0.02) ? { leadingVar } : {}),
        ...(near(trackingVar, node.letterSpacing / 100, 0.002) ? { trackingVar } : {}),
        ...(typeStyle ? { typeStyle } : {}),
      };
    }
    if (node.kind === "frame") {
      const { fillVar, strokeVar, ...look } = node.look;
      return { ...node, look: { ...look, ...(same(fillVar, look.fill) ? { fillVar } : {}), ...(same(strokeVar, look.stroke) ? { strokeVar } : {}) }, children: node.children.map(settle) };
    }
    return node;
  };
  try {
    return settle(tree);
  } finally {
    probe.remove();
  }
}
