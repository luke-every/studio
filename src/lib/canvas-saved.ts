/**
 * What a person has left on a prototype's canvas, kept in this browser so it is there when they come back: where each
 * screen was dragged to, and (soon) the components placed on it. Per prototype, by its address. Per-person state stays
 * client-side (see CLAUDE.md); the shape is one object so moving it into the registry later is a change here only.
 */
import type { Layout } from "@/lib/canvas-layout";

/** How a layer is sized along each side: its own number (fixed), as much as its contents need (hug), or the room left in the auto layout frame it is in (fill). */
export type Sizing = { width?: "fixed" | "hug" | "fill"; height?: "fixed" | "hug" | "fill" };
/** What a layer in a frame (one without a layout) does when the frame is resized, as CSS does for an absolutely positioned child: keeps its distance from the start (left, top), from the end (right, bottom), from both (it stretches between them), or from the middle. Absent on a side: it stays where it is. */
export type Pin = { x?: "start" | "end" | "both" | "center"; y?: "start" | "end" | "both" | "center" };
export type Offsets = Record<string, { x: number; y: number }>;
/** A real component of the website placed on the canvas: which story it is (see the stage prototype), the props changed from the story's, and its size. Where it sits is in `offsets`, under its own key. */
/** One row of a layer's Export: how big (`2x`, `1500w`, `500h`), in what, and how hard it is compressed (percent; not read for PNG). */
export type ExportSetting = { id: string; size: string; format: "png" | "webp" | "jpeg"; quality: number };
export type Piece = { id: string; /** Absent for a component; a text or an image placed as itself (see public/canvas-layer.html), with its words or its picture's name in `props`. */ kind?: "text" | "image" | /** A state of a screen: the screen's page with the steps that reach it replayed (see `state`), drawn and picked like a screen. */ "state"; /** The frame it is in, when it is in one: it moves with the frame, and is cut off at its edge when the frame clips. */ parent?: string; story: string; /** For a fork: the component it is a copy of. It is drawn from the project's own copy, and is an ordinary layer, not a component. */ fork?: string; /** A component made on the canvas (from a frame), not a fork of a production one: drawn violet, and its variants drawn together in a set (see `CanvasFrame.set`). */ made?: boolean; /** For a copy of a fork (a duplicate, a paste): an instance of it, held to what a component's instance is. The fork itself, the master, is the one without. */ instance?: boolean; label: string; /** The component's own name, for a component (what `label` was when it was dragged out, before it could be renamed). */ component?: string; /** A component given a size of its own (in pixels): put on its outermost element where it is drawn; not part of its props. Absent: it is as big as it comes. */ fixedWidth?: number; fixedHeight?: number; props: Record<string, unknown>; width: number; height: number; /** Not drawn, and not reachable on the canvas. */ hidden?: boolean; /** Only `fill` is kept here: a text hugs when it has no width of its own, an image is fixed. */ sizing?: Sizing; /** In an auto layout frame but out of it: placed where it is, and the others do not make room for it or move for it. */ absolute?: boolean; pin?: Pin; /** Drawn, but not moved or selected by a press on the canvas. */ locked?: boolean; /** How it looks, as a frame's does (see `CanvasFrame`): corners, how see-through, a colour behind it and a line round it, in the canvas's own units, drawn on its box. */ radius?: number; opacity?: number; fill?: string; stroke?: string; strokeWidth?: number; /** For a component: words inside it that were typed over, by the selector of the element that holds them. Its own, as its props are: no other instance of the component has them. */ texts?: Record<string, string>; /** For a component: the size it was dropped at, which a reset puts back. */ dropped?: { width: number; height: number }; /** For a state: the page it is of (address and params, as the screen has them), the steps pressed to reach it, and the screen it began from. */ state?: { url: string; params: Record<string, string>; steps: { click: string; words?: string; scroll?: number }[]; origin: string; /** For a screen a press led away from: how far down it was pressed, where the screen is shown from. */ scroll?: number; /** For a screen recorded in a flow: how tall its whole page is. The screen is drawn at a phone's height and expands to this. */ full?: number; /** The state before it in a recorded flow, and what was pressed to come from it: drawn as an arrow. */ follows?: { id: string; label: string }; /** For a state recorded in a flow: what was pressed to come to it (see `RecordedScreen`), so the flow can be opened again in the viewer. */ via?: { words: string; selector: string; scroll?: number }; }; /** What the panel's Export makes of it (see `ExportSetting`). */ exports?: ExportSetting[]; /** Resizing one side moves the other with it, keeping the shape. */ lockRatio?: boolean };
/** A frame drawn on the canvas (the F tool): an empty box, in the canvas's own units, to put things in. */
/** One fill of a frame: a colour or a picture (kept in this browser under `name`, how it sits in the frame given by `mode`), shown or not. */
export type FillLayer = { kind: "solid"; color: string; hidden?: boolean } | /** A gradient: a straight one at `angle` degrees (0 is up, 90 to the right), a radial one out from `at`, or a conic one turning from `angle` round `at` (each a percentage of the box). Stops are 0 to 100. */ { kind: "gradient"; shape: "linear" | "radial" | "conic"; angle: number; at?: { x: number; y: number }; stops: { color: string; at: number }[]; hidden?: boolean } | { kind: "image"; name: string; mode: "fill" | "fit" | "tile" | "stretch"; hidden?: boolean };
/** A frame's fills, the top one first as in a list of them: `fills` when it has been given any, otherwise the single colour (and picture over it) frames began with. */
export function fillsOf(frame: Pick<CanvasFrame, "fills" | "fill" | "fillImage">, surface = "#ffffff"): FillLayer[] {
  if (frame.fills) return frame.fills;
  return [...(frame.fillImage ? [{ kind: "image" as const, name: frame.fillImage.name, mode: frame.fillImage.mode }] : []), { kind: "solid" as const, color: frame.fill ?? surface }];
}
export type CanvasShape = "rectangle" | "ellipse" | "line" | "arrow" | "polygon" | "star" | "path" | "sticky";

/** The colours a sticky note comes in, as FigJam offers them: the first is what a new one is. Colours of the work, not of the interface. */
export const STICKY_COLORS: { id: string; name: string; color: string }[] = [
  { id: "yellow", name: "Yellow", color: "#FFE27A" },
  { id: "orange", name: "Orange", color: "#FFB879" },
  { id: "red", name: "Red", color: "#FF9B8F" },
  { id: "pink", name: "Pink", color: "#FFB3D9" },
  { id: "violet", name: "Violet", color: "#CDB4FF" },
  { id: "blue", name: "Blue", color: "#9DD3FF" },
  { id: "green", name: "Green", color: "#8FE3B0" },
  { id: "gray", name: "Gray", color: "#E2E2E2" },
];
/** One shadow of a box, as `box-shadow` has it, in the canvas's own units. */
export type Shadow = { x: number; y: number; blur: number; spread: number; color: string; inset?: boolean; hidden?: boolean };
/** The effects of CSS's `filter` (and `backdrop-filter`): `blur` in the canvas's units, `hue` in degrees, the rest in percent (100 is as it was; none given is not applied). */
export type Filters = { blur?: number; brightness?: number; contrast?: number; saturate?: number; grayscale?: number; sepia?: number; invert?: number; hue?: number };
/** Looks beyond a frame's own fields, which the panel edits and a snapshot of a page brings: drawn on the frame as CSS. */
export type FrameExtras = {
  /** Corners that differ: top left, top right, bottom right, bottom left. */
  corners?: [number, number, number, number];
  shadows?: Shadow[];
  /** A gradient the fills can't say (repeating, with hints, a corner keyword), as CSS, over the fills. */
  gradient?: string;
  /** How it blends with what is under it (`multiply`, `screen`…). */
  blend?: string;
  filter?: Filters;
  /** What is behind it, blurred and tinted (`backdrop-filter`). */
  backdrop?: Filters;
  /** Turned, in degrees, about its middle; and for a turn that also scales or skews, a CSS matrix's a, b, c, d, applied first. */
  rotation?: number;
  matrix?: [number, number, number, number];
  /** A border that is dashed, dotted or on some sides only: each side's width (top, right, bottom, left), its style and colour. */
  border?: { widths: [number, number, number, number]; style: "solid" | "dashed" | "dotted"; color: string };
};
export type CanvasFrame = { id: string; /** When a flow's section was last saved from the recorder (an ISO time). */ edited?: string; /** The component (its `story`) whose variants this frame holds, as Figma's component set: drawn violet and dashed, laid out by its own auto layout. It is how the variants are shown, not code; deleting it deletes the component. */ set?: string;/** Drawn with the section tool: a tinted, named area that holds frames and moves them with it. It sits at the top level, its body lets presses through to the canvas, and its name is what is pressed to select it. */ section?: boolean; /** Drawn with a shape tool rather than the frame tool: it is the shape (and holds nothing). A line (or arrow) runs corner to corner of its box (from the bottom left when `flip`); a path, polygon or star is its `points`, each 0 to 1 across the box. */ shape?: CanvasShape; flip?: boolean; points?: [number, number][]; closed?: boolean; /** The frame it is in, when it is in one: it moves with it, and goes with it. */ parent?: string; name: string; x: number; y: number; width: number; height: number; /** A CSS colour; the surface colour when absent. */ fill?: string; /** A picture in place of the colour (kept in this browser under `name`, like the images put on the canvas) and how it sits in the frame. */ fillImage?: { name: string; mode: "fill" | "fit" | "tile" | "stretch" }; radius?: number; /** How see-through it is, 0 to 1 (absent: not at all). */ opacity?: number; /** Any number of fills, top first (see `fillsOf`); once set it is what is drawn, and `fill` and `fillImage` are no longer read. */ fills?: FillLayer[]; /** A line round the edge: its colour and width. */ stroke?: string; strokeWidth?: number; /** Absent: fixed, or hugging what is in it when it has a layout. */ sizing?: Sizing; /** In an auto layout frame but out of it: placed where it is, and the others do not make room for it or move for it. */ absolute?: boolean; pin?: Pin; hidden?: boolean; locked?: boolean; /** The theme its colours are in, when it is not the page's (a component drawn in the dark, taken apart): its tokens come to what they are there. */ theme?: "light" | "dark"; /** The words on a sticky note (`shape: "sticky"`), the name of whoever put it there, and its base size: the side of the square it is, and the least its height can be (its height otherwise follows its words). */ text?: string; author?: string; base?: number; /** Cuts off what is in it at its edge. */ clip?: boolean; /** What a snapshot of a page brings that the fields above can't say (see `FrameExtras`). */ extras?: FrameExtras; /** Lays what is in it out in a row or a column (see lib/canvas-layout.ts); absent for a frame whose contents sit where they were put. */ layout?: Layout; /** What the panel's Export makes of it (see `ExportSetting`). */ exports?: ExportSetting[]; /** Resizing one side moves the other with it, keeping the shape. */ lockRatio?: boolean };
/** The canvas's own background, as Figma's page has one: a colour and how see-through it is (1 when absent), which can be put away without losing it. Absent until chosen: the studio's own background shows. */
export type CanvasPage = { color: string; opacity?: number; hidden?: boolean };
export type SavedCanvas = { offsets: Offsets; pieces: Piece[]; frames: CanvasFrame[]; /** The devices the screens are shown on, once chosen. */ devices?: string[]; page?: CanvasPage };

const key = (base: string) => `proto:canvas:${base}`;

export function readCanvas(base: string): SavedCanvas {
  try {
    const raw = typeof window === "undefined" ? null : localStorage.getItem(key(base));
    const found = raw ? (JSON.parse(raw) as Partial<SavedCanvas>) : null;
    return { offsets: found?.offsets && typeof found.offsets === "object" ? found.offsets : {}, pieces: Array.isArray(found?.pieces) ? found.pieces : [], frames: Array.isArray(found?.frames) ? found.frames : [], ...(Array.isArray(found?.devices) ? { devices: found.devices.filter((id) => typeof id === "string") } : {}), ...(found?.page && typeof found.page.color === "string" ? { page: found.page } : {}) };
  } catch {
    return { offsets: {}, pieces: [], frames: [] };
  }
}

export function writeCanvas(base: string, saved: SavedCanvas) {
  try {
    const empty = !Object.keys(saved.offsets).length && !saved.pieces.length && !saved.frames.length && !saved.devices && !saved.page;
    if (empty) localStorage.removeItem(key(base));
    else localStorage.setItem(key(base), JSON.stringify(saved));
  } catch {
    // Blocked or full storage: the canvas is as it was left until the page closes.
  }
}
