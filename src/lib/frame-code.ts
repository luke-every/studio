/**
 * A frame drawn on the canvas as the code the engineers would write: JSX with the team's Tailwind classes (`restyle` picks them, so a value on the scale is a
 * step, a token colour is its token, and anything else is written as it is, for Tidy up to match later). Auto layout is flex or grid; what is placed freely
 * is positioned absolutely in its frame. Pure: `scripts/check-frame-code.mts` runs it in Node.
 *
 * Left out for now: pictures (kept in the browser, not the project) and components that are not made on the canvas, which are written as a comment where they stand.
 */
import { fillsOf, type CanvasFrame, type Piece } from "@/lib/canvas-saved";
import { PROTOTYPE_TYPE_STYLES } from "@/lib/design-system/prototype-type-styles";
import { restyle, type Context } from "@/lib/tailwind-classes";

type Box = { x: number; y: number; width: number; height: number };
export type FrameCode = {
  frames: CanvasFrame[];
  pieces: Piece[];
  /** Where a piece is, in the canvas's units (a frame's own fields are). */
  boxOf: (piece: Piece) => Box | undefined;
  /** Canvas units in one CSS pixel. */
  scale: number;
  ctx: Context;
};

type Node = { box: Box; frame?: CanvasFrame; piece?: Piece };

const px = (value: number) => `${Math.round(value)}px`;

function classesOf(css: Record<string, string>, ctx: Context) {
  // One value the studio can't write as a class is left out on its own: it must not take the rest of the element's classes with it.
  let pieces = [""];
  for (const [property, value] of Object.entries(css)) {
    const made = restyle(pieces, { [property]: value }, { ...ctx, loose: true, at: undefined });
    if (!("why" in made)) pieces = made.pieces;
  }
  return paired(pieces.join(" ").trim().split(/\s+/).filter(Boolean)).join(" ");
}

/** Two sides alike as one class, as they are written by hand: `pl-6 pr-6` is `px-6`. */
function paired(classes: string[]) {
  let list = classes;
  for (const [a, b, both] of [["pl-", "pr-", "px-"], ["pt-", "pb-", "py-"]]) {
    const left = list.find((one) => one.startsWith(a));
    if (left && list.includes(b + left.slice(a.length))) list = [...list.filter((one) => one !== left && one !== b + left.slice(a.length)), both + left.slice(a.length)];
  }
  return list;
}

/** Zero-width and joining characters the website's copy carries: not part of the words, and invisible in a file. */
const INVISIBLE = /[\u200b-\u200f\u2060-\u2064\ufeff]/g;

/** JSX text: words as they are, unless they hold what JSX reads as code. */
const words = (raw: string) => {
  const text = raw.replace(INVISIBLE, "");
  return /[{}<>]/.test(text) ? `{${JSON.stringify(text)}}` : text.replace(/\n/g, "<br />");
};

const visible = (one: { hidden?: boolean }) => !one.hidden;

export function frameMarkup(root: CanvasFrame, given: FrameCode): string {
  const { frames, pieces, boxOf, scale, ctx } = given;
  const childrenOf = (frame: CanvasFrame): Node[] => {
    const nodes: Node[] = [
      ...frames.filter((one) => one.parent === frame.id && visible(one)).map((one) => ({ box: one, frame: one })),
      ...pieces.filter((one) => one.parent === frame.id && visible(one)).flatMap((one) => {
        const box = boxOf(one);
        return box ? [{ box, piece: one }] : [];
      }),
    ];
    const layout = frame.layout;
    // In a layout, what comes first is what is first along it (a grid reads in rows); placed freely, what is below is drawn first.
    // The layout orders by where the middle of each is along its direction, so that is the order written; what is out of the layout (absolute) is not in it and goes last, so it is painted over what flows.
    const centre = (one: Node) => (layout?.direction === "row" ? one.box.x + one.box.width / 2 : one.box.y + one.box.height / 2);
    const out = (one: Node) => !!layout && layout.direction !== "grid" && !!(one.frame?.absolute ?? one.piece?.absolute);
    return nodes.sort((a, b) =>
      layout && layout.direction !== "grid"
        ? Number(out(a)) - Number(out(b)) || centre(a) - centre(b)
        : layout?.direction === "grid"
          ? a.box.y - b.box.y || a.box.x - b.box.x
          : a.box.y - b.box.y || a.box.x - b.box.x,
    );
  };

  const write = (node: Node, parent: CanvasFrame | null, depth: number): string[] => {
    const pad = "  ".repeat(depth);
    const css: Record<string, string> = {};
    const extra: string[] = [];
    // Out of its frame's auto layout: written as free in it.
    const out = !!(node.frame?.absolute ?? node.piece?.absolute);
    const layout = out ? undefined : parent?.layout;
    const along = layout?.direction === "row" ? "width" : "height";
    const across = along === "width" ? "height" : "width";
    // Free in its frame: where it is, from the frame's top left.
    if (parent && !layout) extra.push("absolute", `left-[${px((node.box.x - parent.x) / scale)}]`, `top-[${px((node.box.y - parent.y) / scale)}]`);
    const sizing = node.frame?.sizing ?? node.piece?.sizing;
    const size = (side: "width" | "height", fixed: () => void) => {
      // As on the canvas: a frame with a layout hugs what it holds until it is given a size.
      const mode = sizing?.[side] ?? (node.frame?.layout ? "hug" : "fixed");
      if (mode === "hug") return;
      if (mode === "fill" && layout && layout.direction !== "grid") return extra.push(side === along ? "flex-1" : "self-stretch");
      if (mode === "fill" && !parent) return extra.push(side === "width" ? "w-full" : "h-full");
      fixed();
    };

    if (node.piece) {
      const { piece } = node;
      if (piece.kind === "text") {
        const props = piece.props;
        // A text linked to one of the type styles is written as its name: the style is the size, weight, line height, spacing and face.
        const own: string[] = [];
        const style = PROTOTYPE_TYPE_STYLES.find((one) => one.id === props.typeStyle);
        if (style) own.push(style.id);
        else {
          if (Number(props.size)) css["font-size"] = px(Number(props.size));
          if (Number(props.weight)) css["font-weight"] = String(Number(props.weight));
          if (Number(props.lineHeight)) css["line-height"] = String(Number(props.lineHeight) / 100);
          if (Number(props.letterSpacing)) css["letter-spacing"] = px((Number(props.letterSpacing) / 100) * (Number(props.size) || 24));
          // Diatype is the page's own face, so a text with none of its own writes nothing; Marist is written by name.
          if (props.family === "diatype") css["font-family"] = "ABC Diatype";
          else if (props.family === "marist") css["font-family"] = "ABC Marist";
        }
        if (props.italic) own.push("italic");
        if (typeof props.color === "string") css.color = props.color;
        if (typeof props.align === "string") css["text-align"] = props.align;
        if (Number(props.w)) css.width = px(Number(props.w));
        if (piece.opacity !== undefined && piece.opacity < 1) css.opacity = String(piece.opacity);
        // Placed freely it is as wide as its words, as it is on the canvas: the room it is in must not make it wrap.
        if (extra.includes("absolute") && !Number(props.w)) extra.push("whitespace-nowrap");
        const classes = [...extra, ...own, classesOf(css, ctx)].filter(Boolean).join(" ");
        return [`${pad}<p${classes ? ` className="${classes}"` : ""}>${words(String(props.text ?? ""))}</p>`];
      }
      // Another component made on the canvas: used where it stands, placed and sized by the classes it is given (it adds them to its own). The helper writes its
      // real name and import in place of `StudioFork` (see `snapshotSection`), which only it knows.
      if (piece.fork && piece.story && !piece.kind) {
        if (piece.fixedWidth && !(sizing?.width === "fill" && layout)) css.width = px(piece.fixedWidth);
        if (piece.fixedHeight && !(sizing?.height === "fill" && layout)) css.height = px(piece.fixedHeight);
        size("width", () => undefined);
        size("height", () => undefined);
        const classes = [...extra, classesOf(css, ctx)].filter(Boolean).join(" ");
        // What this instance says of its own (its variant, its words) is what it is given where it is used.
        const given = Object.entries(piece.props)
          .filter(([key, value]) => /^[a-z]\w*$/i.test(key) && key !== "className" && ["string", "number", "boolean"].includes(typeof value))
          .map(([key, value]) => (typeof value === "string" && !/["{}<>\n]/.test(value) ? ` ${key}="${value}"` : value === true ? ` ${key}` : ` ${key}={${JSON.stringify(value)}}`))
          .join("");
        return [`${pad}<StudioFork id="${piece.story}"${given}${classes ? ` className="${classes}"` : ""} />`];
      }
      const what = piece.kind === "image" ? "A picture" : `${piece.label}`;
      return [`${pad}{/* ${what.replace(/\*\//g, "")} goes here (${Math.round(piece.width)} × ${Math.round(piece.height)}) */}`];
    }

    const frame = node.frame!;
    size("width", () => (css.width = px(frame.width / scale)));
    size("height", () => (css.height = px(frame.height / scale)));
    const fill = fillsOf(frame, "transparent").find((one) => !one.hidden && one.kind === "solid");
    if (fill?.kind === "solid" && fill.color !== "transparent") css["background-color"] = fill.color;
    if (frame.shape === "ellipse") extra.push("rounded-full");
    else if (frame.radius) css["border-radius"] = px(frame.radius / scale);
    if (frame.opacity !== undefined && frame.opacity < 1) css.opacity = String(frame.opacity);
    if (frame.stroke && (frame.strokeWidth ?? 1) > 0) css.border = `${px((frame.strokeWidth ?? 1) / scale)} solid ${frame.stroke}`;
    if (frame.clip) extra.push("overflow-hidden");
    const own = frame.layout;
    if (own) {
      css.display = own.direction === "grid" ? "grid" : "flex";
      if (own.direction === "grid") extra.push(`grid-cols-${own.columns ?? 2}`);
      else if (own.direction === "column") css["flex-direction"] = "column";
      if (own.direction === "grid" && own.rowGap !== undefined && own.rowGap !== own.gap) {
        css["column-gap"] = px(own.gap);
        css["row-gap"] = px(own.rowGap);
      } else if (own.gap) css.gap = px(own.gap);
      const [x, y] = [own.paddingX ?? own.padding, own.paddingY ?? own.padding];
      if (x === y && x) css.padding = px(x);
      else {
        if (x) css["padding-left"] = css["padding-right"] = px(x);
        if (y) css["padding-top"] = css["padding-bottom"] = px(y);
      }
      if (own.align !== "start") css["align-items"] = own.align === "center" ? "center" : "flex-end";
      if (own.justify && own.justify !== "start") css["justify-content"] = own.justify === "between" ? "space-between" : own.justify === "center" ? "center" : "flex-end";
    }
    const children = childrenOf(frame);
    // Placed freely it is absolute, which its own children are put from already: `relative` as well would cancel it.
    if ((!own || children.some((one) => one.frame?.absolute || one.piece?.absolute)) && children.length && !extra.includes("absolute")) extra.push("relative");
    const classes = [...extra, classesOf(css, ctx)].filter(Boolean).join(" ");
    const open = `${pad}<div${classes ? ` className="${classes}"` : ""}`;
    if (!children.length) return [`${open} />`];
    return [`${open}>`, ...children.flatMap((child) => write(child, frame, depth + 1)), `${pad}</div>`];
  };

  return write({ box: root, frame: root }, null, 0).join("\n");
}
