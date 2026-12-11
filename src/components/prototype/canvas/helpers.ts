import type { FramePage } from "../frame-page";
import { formatGradient } from "@/lib/css-look";
import { fillsOf, type CanvasFrame, type Offsets, type Piece } from "@/lib/canvas-saved";
import type { SourceEl } from "@/lib/handoff-clip";
import type { FlowScreen } from "@/lib/flow";
import type { Device } from "@/lib/phone";
import type { Address } from "@/lib/state-replay";
import { STAGE as STAGE_ENTRIES, type StageEntry } from "@/components/design-system/stage-components";
import { STUDIO_CANVAS } from "@/lib/design-system/components";
import { STAGE_URL, LAYER } from "./constants";

/** A fork's master: the project's own copy of a component, plain code that is changed like any layer. Copies of it are instances, held to what a component's instance is. */
export const isMaster = (piece?: Piece) => !!piece?.fork && !piece.instance;

/** Whether a copy's key is a placed component's (see `pieceDevice`): it is drawn as the component alone, with no frame, name or page behind it. */
export const isPiece = (id: string) => id.startsWith("stage/");

/** A component placed on the canvas is a screen of its own on this device, as big as the component is. */
export const pieceDevice = (piece: Piece): Device => ({ id: "stage", name: "Component", kind: "desktop", width: piece.width, height: piece.height });

/**
 * A component of the studio's own, on the studio's own canvas, is drawn right here as the component itself (see `ComponentBox`), and not as a page of its own: it is
 * code of this app, so it needs no frame to load, no copy of it to read, and no second React to run in. On any other canvas a component is the stage prototype's.
 */
export const directOf = (piece: Piece | undefined, slug?: string): StageEntry | undefined => (slug === STUDIO_CANVAS && piece && !piece.kind ? STAGE_ENTRIES.find((one) => one.id === piece.story) : undefined);

/**
 * A saved screen's address on the version the canvas is on: one saved on an earlier version (the canvas is carried forward at each push) follows this one. Not on the working
 * copy (`v0-0`), which is a dev server on another address: its pages can't be read as copies or have their presses played, so what was recorded stays on the pushed version it came from.
 */
export const onVersion = (url: string, base: string) => (base.startsWith("/p/") && !base.endsWith("/v0-0") && /^\/p\/[^/]+\/[^/]+/.test(url) ? url.replace(/^\/p\/[^/]+\/[^/]+/, base) : url);

export const pieceScreen = (piece: Piece, forkBase?: string, stage = STAGE_URL, base = ""): FlowScreen => piece.kind === "state" && piece.state ? { id: piece.id, name: piece.label, url: onVersion(piece.state.url, base), params: { ...piece.state.params, ...(piece.state.steps?.length ? { "studio-state": piece.id } : {}) } } : piece.kind ? { id: piece.id, name: piece.label, url: LAYER, params: { kind: piece.kind, ...Object.fromEntries(Object.entries(piece.props).filter(([key]) => !(piece.kind === "text" && key === "w")).map(([key, value]) => [key, String(value)])) } } : ({ id: piece.id, name: piece.label, url: piece.fork && forkBase ? `${forkBase}/studio-stage` : stage, params: { id: piece.story, ...(Object.keys(piece.props).length ? { props: JSON.stringify(piece.props) } : {}), ...(piece.texts && Object.keys(piece.texts).length ? { texts: JSON.stringify(piece.texts) } : {}) } });

/** Shapes drawn as lines and paths in an SVG over their box (the rest are the box itself). */
export const drawnAsLines = (shape?: CanvasFrame["shape"]) => shape === "line" || shape === "arrow" || shape === "path" || shape === "polygon" || shape === "star";

/** An arrow's head: two strokes back from its tip, in the box's units. */
export function arrowhead(one: CanvasFrame) {
  const [x1, y1, x2, y2] = [0, one.flip ? one.height : 0, one.width, one.flip ? 0 : one.height];
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const size = Math.max(8, (one.strokeWidth ?? 1) * 6);
  const wing = (turn: number) => `${x2 - size * Math.cos(angle + turn)},${y2 - size * Math.sin(angle + turn)}`;
  return `${wing(-0.5)} ${x2},${y2} ${wing(0.5)}`;
}

/** The pictures kept for the canvas (see `storeImage`), read from storage once each. */
export const pictures = new Map<string, string>();

export const pictureOf = (name: string) => {
  let data = pictures.get(name);
  if (data === undefined) {
    try {
      data = localStorage.getItem(`proto:canvas-image:${name}`) ?? "";
    } catch {
      data = "";
    }
    pictures.set(name, data);
  }
  return data;
};

/** How a frame's picture sits in it. */
/** A frame's fills as one CSS background: each is a layer, the first (the top of its list) drawn over the rest. */
export const backgroundOf = (frame: CanvasFrame) => {
  const layers = fillsOf(frame)
    .filter((fill) => !fill.hidden)
    .map((fill) => (fill.kind === "solid" ? `linear-gradient(${fill.color}, ${fill.color})` : fill.kind === "gradient" ? formatGradient(fill) : pictureOf(fill.name) ? `url("${pictureOf(fill.name)}") ${FILL_MODES[fill.mode]}` : ""))
    .filter(Boolean);
  // A snapshot's gradients are over everything else the frame has, as the page had them over its colour.
  if (frame.extras?.gradient) layers.unshift(frame.extras.gradient);
  // A section with no fill of its own is tinted from the text colour, so it reads a little off the canvas in light and dark alike.
  if (frame.section && !frame.fills && !frame.fill && !frame.fillImage) return "linear-gradient(color-mix(in srgb, var(--foreground) var(--section-tint), transparent), color-mix(in srgb, var(--foreground) var(--section-tint), transparent))";
  return layers.length ? layers.join(", ") : "transparent";
};

export const FILL_MODES = { fill: "center / cover no-repeat", fit: "center / contain no-repeat", tile: "0 0 / auto repeat", stretch: "0 0 / 100% 100% no-repeat" } as const;

/** The outermost element each component file draws (the whole of a production one): what hovering inside a component outlines. The app's own page isn't one. */
export function componentRoots(elements: SourceEl[]) {
  const biggest = new Map<string, SourceEl>();
  for (const item of elements) {
    const best = biggest.get(item.file);
    if (!/^(src\/)?app\//.test(item.file) && (!best || item.endLine - item.line > best.endLine - best.line)) biggest.set(item.file, item);
  }
  return [...biggest.values()];
}

export type Box = { left: number; top: number; width: number; height: number; component?: boolean; children?: Box[] };

/** A screen moved by hand: where it was, and where it was put. */
/** Where each thing in a group of selected things was when it began to move: screens by copy key (their offsets), frames by id. */
export type GroupBase = { copies: Record<string, { x: number; y: number }>; frames: Record<string, { x: number; y: number }> };

export type Move = { id: string; from: { x: number; y: number }; to: { x: number; y: number } };

/** Where a screen's page is now; null when it can't be read (a page on another address, as a working copy's dev server is). */
export const addressOf = (frame: HTMLIFrameElement | undefined): Address | null => {
  try {
    const where = frame?.contentWindow?.location;
    return where ? { path: where.pathname, query: new URLSearchParams(where.search) } : null;
  } catch {
    return null;
  }
};

export type View = { x: number; y: number; scale: number };

/** The frames by id, so a frame's parent is found without reading the whole list. */
export const byIdOf = (frames: CanvasFrame[]) => new Map(frames.map((one) => [one.id, one]));

/** What is directly in each frame, by the frame's id, in the order they were given. */
export function groupByParent<T extends { parent?: string }>(items: T[]) {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    if (!item.parent) continue;
    const list = groups.get(item.parent);
    if (list) list.push(item);
    else groups.set(item.parent, [item]);
  }
  return groups;
}

/** Whether a frame, or any frame it is in, is hidden or locked. */
export function stateThrough(byId: Map<string, CanvasFrame>, id: string | undefined, what: "hidden" | "locked"): boolean {
  const one = id ? byId.get(id) : undefined;
  return !!one && (!!one[what] || stateThrough(byId, one.parent, what));
}

/** What cuts a box off at the edge of the frames it is in, as a `clip-path`; undefined when nothing does. */
export function clipThrough(byId: Map<string, CanvasFrame>, parentId: string | undefined, box: { x: number; y: number; width: number; height: number }) {
  let [left, top, right, bottom] = [-Infinity, -Infinity, Infinity, Infinity];
  for (let up = parentId; up; ) {
    const frame = byId.get(up);
    if (!frame) break;
    if (frame.clip) [left, top, right, bottom] = [Math.max(left, frame.x), Math.max(top, frame.y), Math.min(right, frame.x + frame.width), Math.min(bottom, frame.y + frame.height)];
    up = frame.parent;
  }
  if (left === -Infinity) return undefined;
  const cut = [Math.max(0, top - box.y), Math.max(0, box.x + box.width - right), Math.max(0, box.y + box.height - bottom), Math.max(0, left - box.x)];
  return cut.some((n) => n > 0) ? `inset(${cut.map((n) => `${n}px`).join(" ")})` : undefined;
}

export type Snap = { offsets: Offsets; pieces: Piece[]; shapes: CanvasFrame[] };
export type Area = { x: number; y: number; width: number; height: number };
export type Chosen = { keys: string[]; frames: string[] };
export type MenuItem = { label: string; keys?: string; run: () => void; off?: boolean; danger?: boolean };
/** A press on the canvas, from where it began: what it is moving, panning, drawing, pulling or dragging inside a screen. */
export type CanvasDrag = { x: number; y: number; from: View; moved: boolean; pan: boolean; /** The prototype's frame being carried as a copy: let go of, it becomes a variant. */ copyFrame?: { copyId: string; screenId: string }; /** A component selected on the press itself (as Figma selects): its release is not a tap. */ entered?: boolean; /** Pressed with Space (or the middle button): only moves the view, and leaves the selection as it is. */ spaced?: boolean; lasso?: boolean; screen?: string; origin?: { x: number; y: number }; group?: GroupBase; /** Pressed with Alt: a copy is left behind once it is dragged. */ dup?: Chosen; /** What a copy would be of, kept from the press: Alt pressed later, during the drag, makes it then. */ canDup?: Chosen; /** The copy has been left: how far this goes is what ⌘D then repeats. */ copied?: boolean; /** Pressed with Alt on an element of a screen: it is being pulled out onto the canvas. */ pull?: { copyId: string; /** Alt and Shift: made into a component of the project (a fork), not a snapshot. */ fork?: boolean }; /** Pressed on the picked element of a screen: it is being dragged among its siblings (the page draws it, see `drag-move.ts`). */ lift?: { copyId: string; selector: string; page: FramePage; state: "idle" | "starting" | "live" | "refused"; released: boolean; last: { x: number; y: number } | null } };
