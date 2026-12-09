import { useState } from "react";
import { Guide, Rect, Span, snapMove, snapGaps } from "@/lib/canvas-geometry";
import { SNAP_PX, LABEL_HEIGHT } from "./constants";
import { GroupBase } from "./helpers";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { Device } from "@/lib/phone";
import type { Placed } from "@/lib/flow";
import type { CanvasFrame } from "@/lib/canvas-saved";

/** Lining up as things are moved, as in Figma: the guides to what it lines up with, and the even gaps between. */
export function useSnapGuides({ at, camera, copies, heightOf, placed, shapes, widthOf }: {
  at: (id: string) => { x: number; y: number; };
  camera: CanvasCamera;
  copies: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }[];
  heightOf: (id: string) => number;
  placed: Map<string, Placed>;
  shapes: CanvasFrame[];
  widthOf: (id: string) => number;
}) {
  // Alignment guides while something is moved (see lib/canvas-geometry.ts): where it lines up with another thing's edge or middle it snaps there, and a line shows where.
  // Holding ⌘ or Ctrl moves it freely. What is moved, and what is in a frame that is moved, is not something to line up with.
  const [guides, setGuides] = useState<Guide[]>([]);
  const everythingBut = (skip: ReadonlySet<string>): Rect[] => [
    ...copies.filter((copy) => !skip.has(copy.id)).map((copy) => ({ id: copy.id, ...at(copy.id), width: widthOf(copy.id), height: heightOf(copy.id) })),
    ...shapes.filter((one) => !skip.has(`frame:${one.id}`)).map((one) => ({ id: `frame:${one.id}`, x: one.x, y: one.y, width: one.width, height: one.height })),
  ];
  // Equal spacing too: between two things, or the same gap as they have to each other; the gaps are drawn as spans.
  const [gapSpans, setGapSpans] = useState<Span[]>([]);
  const clearGuides = () => {
    setGuides((now) => (now.length ? [] : now));
    setGapSpans((now) => (now.length ? [] : now));
  };
  const lineUp = (moving: Rect, skip: ReadonlySet<string>, free: boolean) => {
    if (free) {
      clearGuides();
      return { dx: 0, dy: 0 };
    }
    const [targets, near] = [everythingBut(skip), SNAP_PX / camera.target.scale];
    const edge = snapMove(moving, targets, near);
    // Where it has already lined up by an edge on a side, that is what holds there; the gaps are for the other.
    const gap = snapGaps({ ...moving, x: moving.x + edge.dx, y: moving.y + edge.dy }, targets, near);
    const spans = gap.spans.filter((span) => (span.y1 === span.y2 ? edge.dx === 0 : edge.dy === 0));
    setGuides(edge.guides);
    setGapSpans(spans);
    return { dx: edge.dx !== 0 ? edge.dx : gap.dx, dy: edge.dy !== 0 ? edge.dy : gap.dy };
  };
  // A group of things moving together is one rectangle: the box round them all, `dx`, `dy` from where they were.
  const groupRect = (base: GroupBase, dx: number, dy: number): { rect: Rect; skip: Set<string> } => {
    const boxes: Rect[] = [
      ...Object.entries(base.copies).map(([key, from]) => {
        const rest = placed.get(key) ?? { x: 0, y: 0 };
        return { id: key, x: rest.x + from.x + dx, y: rest.y + LABEL_HEIGHT + from.y + dy, width: widthOf(key), height: heightOf(key) };
      }),
      ...shapes.filter((one) => base.frames[one.id]).map((one) => ({ id: `frame:${one.id}`, x: base.frames[one.id].x + dx, y: base.frames[one.id].y + dy, width: one.width, height: one.height })),
    ];
    const left = Math.min(...boxes.map((box) => box.x));
    const top = Math.min(...boxes.map((box) => box.y));
    return {
      rect: { id: "group", x: left, y: top, width: Math.max(...boxes.map((box) => box.x + box.width)) - left, height: Math.max(...boxes.map((box) => box.y + box.height)) - top },
      skip: new Set(boxes.map((box) => box.id)),
    };
  };
  return { clearGuides, everythingBut, gapSpans, groupRect, guides, lineUp, setGuides };
}
