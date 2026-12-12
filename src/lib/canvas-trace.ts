import type { CanvasFrame, Offsets, Piece } from "@/lib/canvas-saved";

/**
 * A recorder for the canvas: what changed on every frame and layer, which of it the layout did by itself, what was selected and which keys were pressed, in order.
 * It records only between a start and a stop (⌥⇧T twice), so what is copied out is just the thing being looked at, with the state at the start to read it against.
 * Kept in memory and copied out as text; nothing is sent anywhere.
 */
const LIMIT = 2000;
type Entry = { at: number; kind: string; data: unknown };
const entries: Entry[] = [];
let start = Date.now();
let recording = false;
let begun: ReturnType<typeof snapshot> | null = null;
let last: { frames: Map<string, CanvasFrame>; pieces: Map<string, Piece>; offsets: Offsets } | null = null;

const round = (value: unknown): unknown => (typeof value === "number" ? Math.round(value * 10) / 10 : value);
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function trace(kind: string, data: unknown) {
  if (!recording) return;
  entries.push({ at: Date.now() - start, kind, data });
  if (entries.length > LIMIT) entries.splice(0, entries.length - LIMIT);
}

const FRAME_FIELDS = ["parent", "x", "y", "width", "height", "layout", "sizing", "absolute", "radius", "hidden", "pin"] as const;
const PIECE_FIELDS = ["parent", "width", "height", "sizing", "absolute", "fixedWidth", "fixedHeight", "pin", "fork"] as const;

function changes<T extends object>(before: T | undefined, after: T | undefined, fields: readonly string[]) {
  if (!before || !after) return null;
  const found: Record<string, [unknown, unknown]> = {};
  for (const field of fields) {
    const [a, b] = [(before as Record<string, unknown>)[field], (after as Record<string, unknown>)[field]];
    if (!same(a, b)) found[field] = [typeof a === "object" ? a : round(a), typeof b === "object" ? b : round(b)];
  }
  return Object.keys(found).length ? found : null;
}

/** Called after the state changes: what is different from last time is recorded. */
export function traceState(next: { frames: CanvasFrame[]; pieces: Piece[]; offsets: Offsets }) {
  const now = { frames: new Map(next.frames.map((one) => [one.id, one])), pieces: new Map(next.pieces.map((one) => [one.id, one])), offsets: next.offsets };
  if (last) {
    for (const [id, frame] of now.frames) {
      const before = last.frames.get(id);
      if (!before) trace("frame added", { id, name: frame.name, parent: frame.parent, layout: frame.layout, sizing: frame.sizing, width: round(frame.width), height: round(frame.height) });
      else {
        const diff = changes(before, frame, FRAME_FIELDS);
        if (diff) trace("frame", { id, name: frame.name, ...diff });
      }
    }
    for (const id of last.frames.keys()) if (!now.frames.has(id)) trace("frame removed", { id, name: last.frames.get(id)?.name });
    for (const [id, piece] of now.pieces) {
      const before = last.pieces.get(id);
      if (!before) trace("piece added", { id, parent: piece.parent, kind: piece.kind, label: piece.label });
      else {
        const diff = changes(before, piece, PIECE_FIELDS);
        const text = before.props?.w !== piece.props?.w ? { "props.w": [round(before.props?.w), round(piece.props?.w)] } : null;
        if (diff || text) trace("piece", { id, label: piece.label, ...diff, ...text });
      }
    }
    for (const id of last.pieces.keys()) if (!now.pieces.has(id)) trace("piece removed", { id });
    for (const [key, spot] of Object.entries(now.offsets)) {
      const before = last.offsets[key];
      if (!before || Math.abs(before.x - spot.x) > 0.05 || Math.abs(before.y - spot.y) > 0.05) trace("offset", { key, from: before ? [round(before.x), round(before.y)] : null, to: [round(spot.x), round(spot.y)] });
    }
  }
  last = now;
}

/** What is there now, to read the changes against. */
function snapshot(next: { frames: CanvasFrame[]; pieces: Piece[]; offsets: Offsets }) {
  return {
    frames: next.frames.map((one) => ({ id: one.id, name: one.name, parent: one.parent, x: round(one.x), y: round(one.y), width: round(one.width), height: round(one.height), layout: one.layout, sizing: one.sizing, absolute: one.absolute, pin: one.pin })),
    pieces: next.pieces.map((one) => ({ id: one.id, parent: one.parent, kind: one.kind, label: one.label, width: one.width, height: one.height, sizing: one.sizing, absolute: one.absolute, w: one.props?.w, offset: next.offsets[`stage/${one.id}`] })),
  };
}

export const tracing = () => recording;

/** Starts a recording from nothing, with how things are now as its first page. */
export function traceStart(next: { frames: CanvasFrame[]; pieces: Piece[]; offsets: Offsets }) {
  entries.length = 0;
  start = Date.now();
  begun = snapshot(next);
  recording = true;
}

/** Stops it and gives what happened as text: how it began, each change in order, how it ended. */
export function traceStop(next: { frames: CanvasFrame[]; pieces: Piece[]; offsets: Offsets }) {
  recording = false;
  return JSON.stringify({ at: new Date().toISOString(), begun, trace: entries, ended: snapshot(next) }, null, 1);
}
