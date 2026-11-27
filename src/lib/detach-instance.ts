import { flow, type Box, type Layout } from "./canvas-layout.ts";
import type { CanvasFrame, Piece, Sizing } from "./canvas-saved.ts";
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

export type Look = { fill?: string; /** The token the fill is, when the component names one: `--accent`. */ fillVar?: string; stroke?: string; strokeVar?: string; strokeWidth?: number; radius?: number; opacity?: number };
export type Detached =
  | { kind: "frame"; name: string; x: number; y: number; width: number; height: number; look: Look; layout?: Layout; sizing?: Sizing; children: Detached[] }
  | { kind: "text"; text: string; x: number; y: number; width: number; height: number; size: number; weight: number; color: string; colorVar?: string; /** The typography style it is, when it is exactly one (`body-14`): all of its size, weight, line height and spacing are then the style's. */ typeStyle?: string; /** The tokens the size, the line height and the spacing are: `--fs-14`, `--leading-normal`, `--tracking-tight`. */ sizeVar?: string; leadingVar?: string; trackingVar?: string; lineHeight: number; letterSpacing: number; align?: "center" | "right"; family?: "diatype"; wrap?: number }
  | { kind: "icon"; name: string; x: number; y: number; width: number; height: number; png: string };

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
};

const near = (a: number, b: number, by = 1) => Math.abs(a - b) <= by;

/** The auto layout that puts `kids` where they are (and whether the frame hugs them), or none. Boxes are in pixels, from the frame's top left. */
export function layoutFrom(facts: FlexFacts, frame: { width: number; height: number }, kids: Box[]): { layout: Layout; sizing: Sizing } | undefined {
  if (!/flex/.test(facts.display) || facts.wrap !== "nowrap" || facts.hasAbsolute || /reverse/.test(facts.direction) || !kids.length) return undefined;
  const { top, right, bottom, left } = facts.padding;
  if (!near(left, right, 0.5) || !near(top, bottom, 0.5)) return undefined;
  const row = !facts.direction.startsWith("column");
  const layout: Layout = {
    direction: row ? "row" : "column",
    gap: Math.round(facts.gap * 100) / 100,
    align: /^(center)$/.test(facts.alignItems) ? "center" : /^(flex-end|end)$/.test(facts.alignItems) ? "end" : "start",
    padding: 0,
    paddingX: left,
    paddingY: top,
    ...(facts.justify === "space-between" ? { justify: "between" as const } : {}),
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
        ...(node.align ? { align: node.align } : {}),
        ...(node.wrap ? { w: node.wrap } : {}),
      };
      pieces.push({ piece: { id: options.id("piece"), kind: "text", story: "", label: node.text.slice(0, 40), ...(parent ? { parent } : {}), props, width: node.wrap ?? Math.ceil(node.width), height: Math.ceil(node.height) }, x, y });
      return undefined;
    }
    const id = options.id("frame");
    if (node.kind === "icon") {
      frames.push({ id, name: node.name, x, y, width: node.width * scale, height: node.height * scale, ...(parent ? { parent } : {}), fill: "transparent", fillImage: { name: options.picture(node.png), mode: "fit" }, ...(theme ? { theme } : {}) });
      return id;
    }
    const { look } = node;
    frames.push({
      id,
      name: name ?? node.name,
      x,
      y,
      width: node.width * scale,
      height: node.height * scale,
      ...(parent ? { parent } : {}),
      fill: linked(look.fill, look.fillVar) ?? "transparent",
      ...(theme ? { theme } : {}),
      ...(look.radius ? { radius: look.radius * scale } : {}),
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

/** The tree of layers a component is made of, as the browser has drawn it, in the component's own pixels from the top left of `root`; and the theme it was in, when it was not the page's. */
export async function readInstance(root: HTMLElement): Promise<{ tree: Detached; theme?: "light" | "dark" }> {
  const origin = root.getBoundingClientRect();
  const page = getComputedStyle(document.documentElement);
  const styles = typeStylesNow();
  const isToken: IsToken = (name) => page.getPropertyValue(name).trim() !== "";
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

  const readText = (node: Text, owner: Element): Detached | null => {
    const text = (node.textContent ?? "").replace(/\s+/g, " ").trim();
    const range = document.createRange();
    range.selectNodeContents(node);
    const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
    if (!text || !rects.length) return null;
    const css = getComputedStyle(owner);
    const size = parseFloat(css.fontSize) || 16;
    const lines = new Set(rects.map((rect) => Math.round(rect.top))).size;
    const whole = range.getBoundingClientRect();
    const lineHeight = css.lineHeight.endsWith("px") ? parseFloat(css.lineHeight) : whole.height / k / lines;
    const box = relative(whole);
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
      text: css.textTransform === "uppercase" ? text.toUpperCase() : text,
      x: box.x,
      y: top,
      width: box.width,
      height,
      size,
      weight: parseInt(css.fontWeight, 10) || 400,
      color: css.color,
      // Linked where the token the classes name is what was drawn: a link that doesn't come to the same would change how it looks.
      ...(nearest((classes) => tokenOfClasses(classes, "text", isToken)) ? { colorVar: nearest((classes) => tokenOfClasses(classes, "text", isToken)) } : {}),
      ...(sizeVar && Math.abs(valueOf(sizeVar) - size) < 0.5 ? { sizeVar } : {}),
      ...(leading && Math.abs(valueOf(leading) - lineHeight / size) < 0.02 ? { leadingVar: leading } : {}),
      ...(tracking && Math.abs(valueOf(tracking) - spacing / size) < 0.002 ? { trackingVar: tracking } : {}),
      ...(typeStyle ? { typeStyle } : {}),
      lineHeight: (lineHeight / size) * 100,
      letterSpacing: (spacing / size) * 100,
      ...(css.textAlign === "center" || css.textAlign === "right" ? { align: css.textAlign as "center" | "right" } : {}),
      ...(/diatype/i.test(css.fontFamily) ? { family: "diatype" as const } : {}),
      ...(lines > 1 ? { wrap: Math.ceil(box.width) + 1 } : {}),
    };
  };

  const walk = async (element: Element, label?: string): Promise<Detached | null> => {
    const css = getComputedStyle(element);
    if (css.display === "none" || css.visibility === "hidden") return null;
    const box = relative(element.getBoundingClientRect());
    if (!box.width || !box.height) return null;
    if (element instanceof SVGSVGElement) {
      const png = await pictureOfSvg(element, box.width, box.height);
      return png ? { kind: "icon", name: "Icon", ...box, png } : null;
    }
    const children: Detached[] = [];
    let hasAbsolute = false;
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) {
        const words = readText(node as Text, element);
        if (words) children.push(words);
      } else if (node instanceof Element) {
        const positioned = getComputedStyle(node).position;
        if (positioned === "absolute" || positioned === "fixed") hasAbsolute = true;
        const read = await walk(node);
        if (read) children.push(read);
      }
    }
    const borders = [css.borderTopWidth, css.borderRightWidth, css.borderBottomWidth, css.borderLeftWidth].map(parseFloat);
    const even = borders[0] > 0 && borders.every((width) => width === borders[0]) && css.borderTopStyle !== "none" && !clear(css.borderTopColor);
    const radius = Math.min(parseFloat(css.borderTopLeftRadius) || 0, box.width / 2, box.height / 2);
    const classes = classesOf(element);
    const fillVar = clear(css.backgroundColor) ? undefined : tokenOfClasses(classes, "bg", isToken);
    const strokeVar = even ? tokenOfClasses(classes, "border", isToken) : undefined;
    const look: Look = {
      ...(clear(css.backgroundColor) ? {} : { fill: css.backgroundColor }),
      ...(fillVar ? { fillVar } : {}),
      ...(even ? { stroke: css.borderTopColor, strokeWidth: borders[0] } : {}),
      ...(strokeVar ? { strokeVar } : {}),
      ...(radius > 0 ? { radius } : {}),
      ...(parseFloat(css.opacity) < 1 ? { opacity: parseFloat(css.opacity) } : {}),
    };
    // Where the layers are in the frame, from its own top left.
    const inside: Box[] = children.map((child, at) => ({ id: String(at), x: child.x - box.x, y: child.y - box.y, width: child.width, height: child.height }));
    const arranged = layoutFrom(
      {
        display: css.display,
        direction: css.flexDirection,
        wrap: css.flexWrap,
        gap: parseFloat(css.flexDirection.startsWith("column") ? css.rowGap : css.columnGap) || 0,
        alignItems: css.alignItems,
        justify: css.justifyContent,
        padding: { top: parseFloat(css.paddingTop), right: parseFloat(css.paddingRight), bottom: parseFloat(css.paddingBottom), left: parseFloat(css.paddingLeft) },
        hasAbsolute,
      },
      box,
      inside,
    );
    return { kind: "frame", name: label ?? element.tagName.toLowerCase(), ...box, look, ...(arranged ?? {}), children };
  };

  const tree = (await walk(root)) ?? { kind: "frame" as const, name: "Component", x: 0, y: 0, width: root.offsetWidth, height: root.offsetHeight, look: {}, children: [] };
  // On the element the component is drawn in (see `ComponentBox`), not the page's own: a component with none follows the page, and so do its layers.
  const themed = root.parentElement?.getAttribute("data-theme");
  return { tree, ...(themed === "light" || themed === "dark" ? { theme: themed } : {}) };
}
