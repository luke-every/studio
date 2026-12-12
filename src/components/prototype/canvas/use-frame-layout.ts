import { useState, useEffect, useRef } from "react";
import { CanvasFrame, Piece } from "@/lib/canvas-saved";
import { Area, groupByParent } from "./helpers";
import { copyKey } from "@/lib/flow";
import { paddingOf, flow as flowLayout } from "@/lib/canvas-layout";
import { SCREEN_SCALE, MIN_SIZE } from "./constants";
import type { Offsets } from "@/lib/canvas-saved";
import { trace } from "@/lib/canvas-trace";
import type { Device } from "@/lib/phone";

/** Frames' layouts: what is in a frame with a layout is set out in it, a hugging frame fits what it holds, and a pinned layer keeps its distances as its frame changes. */
export function useFrameLayout({ at, byId, childrenOf, copyOf, fitComponent, fitText, framesByParent, framesIn, heightOf, holdLayout: holdLayoutRef, offsets, pieceByKey, pieces, pinMemo: pinMemoRef, realBox, setOffsets, setPieces, setShapes, shapes, widthOf }: {
  at: (id: string) => { x: number; y: number; };
  byId: Map<string, CanvasFrame>;
  childrenOf: (frameId: string) => string[];
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  fitComponent: (id: string, width?: number | undefined, height?: number | undefined) => void;
  fitText: (id: string, width?: number | undefined) => void;
  framesByParent: Map<string, CanvasFrame[]>;
  framesIn: (id: string) => string[];
  heightOf: (id: string) => number;
  holdLayout: React.RefObject<ReadonlySet<string> | null>;
  offsets: Offsets;
  pieceByKey: (key: string) => Piece | undefined;
  pieces: Piece[];
  pinMemo: React.RefObject<Map<string, { parent: { x: number; y: number; width: number; height: number; }; left: number; right: number; top: number; bottom: number; cx: number; cy: number; sent?: { x: number; y: number; width: number; height: number; at: number; } | undefined; }>>;
  realBox: (key: string) => { id: string; x: number; y: number; width: number; height: number; };
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shapes: CanvasFrame[];
  widthOf: (id: string) => number;
}) {
  const [, setSettle] = useState(0);
  // The order what is in each frame was last laid out in. A column of centred things has the same middle across (and a row the same down), so switching the direction cannot read the order
  // from where they are: it is kept, and the positions only decide it where they differ.
  const orders = useRef(new Map<string, string[]>());
  // How a frame is sized along each side: its own number, or hugging what is in it. A frame with a layout hugs unless it was given a size.
  const frameMode = (frame: CanvasFrame, side: "width" | "height") => frame.sizing?.[side] ?? (frame.layout ? "hug" : "fixed");
  useEffect(() => {
    // While something is dragged the layouts go on, without it: it is where the pointer has it, and the auto layout frame it is over makes room for it there
    // (it is counted in that one, as a stand-in, at the size it is, ordered by where it is). Nothing else is looked at until it is let go of.
    const held = holdLayoutRef.current;
    const heldIn = (frame: CanvasFrame) => {
      for (let up: CanvasFrame | undefined = frame; up; up = up.parent ? byId.get(up.parent) : undefined) if (held?.has(`frame:${up.id}`)) return true;
      return false;
    };
    const standIns = new Map<string, { id: string; x: number; y: number; width: number; height: number }[]>();
    if (held) {
      const depthOf = (frame: CanvasFrame) => {
        let at = 0;
        for (let up = frame.parent; up; up = byId.get(up)?.parent) at++;
        return at;
      };
      const targets = shapes.filter((one) => one.layout && !heldIn(one) && !one.hidden);
      for (const id of held) {
        const frame = id.startsWith("frame:") ? byId.get(id.slice(6)) : undefined;
        if (id.startsWith("frame:") && !frame) continue;
        if (!frame && !copyOf.has(id)) continue;
        // One that is out of the layout makes no room for itself where it is put down.
        if (frame ? frame.absolute : pieceByKey(id)?.absolute) continue;
        const box = frame ? { id, x: frame.x / SCREEN_SCALE, y: frame.y / SCREEN_SCALE, width: frame.width / SCREEN_SCALE, height: frame.height / SCREEN_SCALE } : realBox(id);
        const [cx, cy] = [(box.x + box.width / 2) * SCREEN_SCALE, (box.y + box.height / 2) * SCREEN_SCALE];
        const over = targets.filter((one) => cx >= one.x && cx <= one.x + one.width && cy >= one.y && cy <= one.y + one.height).sort((a, b) => depthOf(b) - depthOf(a))[0];
        if (over) standIns.set(over.id, [...(standIns.get(over.id) ?? []), box]);
      }
    }
    const moves: Record<string, { x: number; y: number }> = {};
    const shifts: Record<string, { dx: number; dy: number }> = {};
    const frames: Record<string, Partial<Area>> = {};
    const sized: Record<string, { width?: number; height?: number }> = {};
    // What each pinned layer was sent to is remembered once it is committed: a pass that a render cancels before then did not send anything.
    const sent: [string, NonNullable<ReturnType<typeof pinMemoRef.current.get>>][] = [];
    const remember = () => sent.forEach(([id, memo]) => pinMemoRef.current.set(id, memo));
    // What is laid out in a frame is its pieces and the frames directly in it. A frame is looked at after the one it is in: if that moved or sized
    // anything this time, what is inside waits for the next, when it is where it will stay.
    // This runs after every render, the camera's steps too, so what is in each frame is found by lookup and not by reading every layer for every frame.
    const depth = (frame: CanvasFrame) => {
      let at = 0;
      for (let up = frame.parent; up; up = byId.get(up)?.parent) at++;
      return at;
    };
    const depths = new Map(shapes.map((one) => [one.id, depth(one)]));
    const piecesIn = groupByParent(pieces.filter((piece) => copyOf.has(copyKey("stage", piece.id))));
    const touched = new Set<string>();
    const waiting = (frame: CanvasFrame) => {
      for (let up = frame.parent; up; up = byId.get(up)?.parent) if (touched.has(up)) return true;
      return false;
    };
    for (const frame of [...shapes].sort((a, b) => depths.get(a.id)! - depths.get(b.id)!)) {
      if (waiting(frame)) continue;
      if (held && (!frame.layout || heldIn(frame))) continue;
      const hugW = frameMode(frame, "width") === "hug";
      const hugH = frameMode(frame, "height") === "hug";
      const mine = piecesIn.get(frame.id) ?? [];
      const inside = framesByParent.get(frame.id) ?? [];
      if (!mine.length && !inside.length && !standIns.has(frame.id)) continue;
      // Everything in it is out of its flow (absolute, or hidden): there is nothing to lay out, and it keeps its size instead of shrinking to its padding.
      if (frame.layout && !standIns.has(frame.id) && !mine.some((piece) => !piece.absolute && !piece.hidden) && !inside.some((one) => !one.absolute && !one.hidden)) continue;
      let patch: Partial<Area> = {};
      if (frame.layout) {
        const layout = frame.layout;
        // A grid has no one direction, so nothing fills in it: each box keeps its own size and the grid is as big as they make it.
        const grid = layout.direction === "grid";
        const row = layout.direction === "row";
        const pad = paddingOf(layout);
        const [mainHug, crossHug] = row ? [hugW, hugH] : [hugH, hugW];
        const [padMain, padCross] = row ? [pad.x, pad.y] : [pad.y, pad.x];
        const [along, across] = row ? (["width", "height"] as const) : (["height", "width"] as const);
        type Item = { id: string; box: { id: string; x: number; y: number; width: number; height: number }; fill: { width: boolean; height: boolean }; sizable: "both" | "width" | "none"; frame?: CanvasFrame; /** What is dragged over it: room is made for it, and it is not moved. */ standIn?: boolean };
        const items: Item[] = [
          ...mine.filter((piece) => !piece.absolute && !piece.hidden && !held?.has(copyKey("stage", piece.id))).map((piece): Item => {
            const key = copyKey("stage", piece.id);
            return { id: key, box: realBox(key), fill: { width: piece.sizing?.width === "fill", height: piece.sizing?.height === "fill" }, sizable: piece.kind === "text" ? "width" : "both" };
          }),
          ...inside.filter((one) => !one.absolute && !one.hidden && !held?.has(`frame:${one.id}`)).map((one): Item => ({ id: `frame:${one.id}`, box: { id: `frame:${one.id}`, x: one.x / SCREEN_SCALE, y: one.y / SCREEN_SCALE, width: one.width / SCREEN_SCALE, height: one.height / SCREEN_SCALE }, fill: { width: one.sizing?.width === "fill", height: one.sizing?.height === "fill" }, sizable: "both", frame: one })),
          ...(standIns.get(frame.id) ?? []).map((box): Item => ({ id: box.id, box: { ...box }, fill: { width: false, height: false }, sizable: "none", standIn: true })),
        ];
        if (!grid) {
          const known = orders.current.get(frame.id);
          if (known) items.sort((a, b) => (known.includes(a.id) ? known.indexOf(a.id) : known.length) - (known.includes(b.id) ? known.indexOf(b.id) : known.length));
        }
        const innerMain = (row ? frame.width : frame.height) / SCREEN_SCALE - padMain * 2;
        const innerCross = (row ? frame.height : frame.width) / SCREEN_SCALE - padCross * 2;
        // What fills takes what the rest leaves (shared evenly along the layout, all of it across it); where the frame hugs that side there is nothing to fill.
        const fillsMain = items.filter((item) => !grid && !mainHug && item.fill[along] && (item.sizable === "both" || (item.sizable === "width" && along === "width")));
        const taken = items.filter((item) => !fillsMain.includes(item)).reduce((sum, item) => sum + item.box[along], 0) + layout.gap * (items.length - 1);
        const share = fillsMain.length ? Math.max(8, (innerMain - taken) / fillsMain.length) : 0;
        for (const item of items) {
          const want: { width?: number; height?: number } = {};
          if (fillsMain.includes(item)) want[along] = share;
          if (!grid && !crossHug && item.fill[across] && (item.sizable === "both" || (item.sizable === "width" && across === "width"))) want[across] = Math.max(8, innerCross);
          for (const side of ["width", "height"] as const) {
            const next = want[side];
            if (next === undefined || Math.abs(next - item.box[side]) <= 0.5) continue;
            item.box[side] = next;
            if (item.frame) frames[item.frame.id] = { ...frames[item.frame.id], [side]: next * SCREEN_SCALE };
            else sized[item.id] = { ...sized[item.id], [side]: next };
            touched.add(frame.id);
          }
        }
        const result = flowLayout(items.map((item) => item.box), layout, { cross: crossHug ? 0 : innerCross, main: mainHug ? undefined : innerMain });
        if (!grid && !standIns.has(frame.id)) orders.current.set(frame.id, [...items].sort((a, b) => (row ? result.positions[a.id].x - result.positions[b.id].x : result.positions[a.id].y - result.positions[b.id].y)).map((item) => item.id));
        for (const item of items) {
          if (item.standIn) continue;
          const to = { x: frame.x + result.positions[item.id].x * SCREEN_SCALE, y: frame.y + result.positions[item.id].y * SCREEN_SCALE };
          if (item.frame) {
            const [dx, dy] = [to.x - item.frame.x, to.y - item.frame.y];
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) {
              shifts[item.frame.id] = { dx, dy };
              touched.add(frame.id);
            }
          } else {
            const now = at(item.id);
            if (Math.abs(to.x - now.x) > 0.5 || Math.abs(to.y - now.y) > 0.5) {
              moves[item.id] = { x: (offsets[item.id]?.x ?? 0) + to.x - now.x, y: (offsets[item.id]?.y ?? 0) + to.y - now.y };
              touched.add(frame.id);
            }
          }
        }
        const [width, height] = [result.width * SCREEN_SCALE, result.height * SCREEN_SCALE];
        if (hugW && Math.abs(width - frame.width) > 0.5) patch.width = width;
        if (hugH && Math.abs(height - frame.height) > 0.5) patch.height = height;
      } else if (hugW || hugH) {
        // No layout: it is drawn tight round what is in it, where that is.
        const boxes = [...mine.map((piece) => ({ x: at(copyKey("stage", piece.id)).x, y: at(copyKey("stage", piece.id)).y, width: widthOf(copyKey("stage", piece.id)), height: heightOf(copyKey("stage", piece.id)) })), ...inside];
        const [left, top] = [Math.min(...boxes.map((box) => box.x)), Math.min(...boxes.map((box) => box.y))];
        const [right, bottom] = [Math.max(...boxes.map((box) => box.x + box.width)), Math.max(...boxes.map((box) => box.y + box.height))];
        if (hugW && (Math.abs(left - frame.x) > 0.5 || Math.abs(right - left - frame.width) > 0.5)) patch = { ...patch, x: left, width: right - left };
        if (hugH && (Math.abs(top - frame.y) > 0.5 || Math.abs(bottom - top - frame.height) > 0.5)) patch = { ...patch, y: top, height: bottom - top };
      }
      // Pinned layers in a frame with no layout: where the frame has just been resized they follow it by their pins, and otherwise their distances to its edges are re-read from where they are
      // (so moving one by hand is what sets them). A layer is looked at again only once it has got where it was sent.
      if (!frame.layout) {
        const parentBox = { x: frame.x, y: frame.y, width: frame.width, height: frame.height };
        type Child = { id: string; pin: NonNullable<CanvasFrame["pin"]>; box: { x: number; y: number; width: number; height: number }; piece?: Piece; frame?: CanvasFrame };
        const children: Child[] = [
          ...mine.filter((piece) => piece.pin).map((piece): Child => ({ id: copyKey("stage", piece.id), pin: piece.pin!, box: { x: at(copyKey("stage", piece.id)).x, y: at(copyKey("stage", piece.id)).y, width: widthOf(copyKey("stage", piece.id)), height: heightOf(copyKey("stage", piece.id)) }, piece })),
          ...inside.filter((one) => one.pin).map((one): Child => ({ id: `frame:${one.id}`, pin: one.pin!, box: { x: one.x, y: one.y, width: one.width, height: one.height }, frame: one })),
        ];
        for (const child of children) {
          const memo = pinMemoRef.current.get(child.id);
          const [px, py, pw, ph] = [parentBox.x, parentBox.y, parentBox.width, parentBox.height];
          const grew = !memo || Math.abs(memo.parent.width - pw) > 0.5 || Math.abs(memo.parent.height - ph) > 0.5;
          const waitingOn = memo?.sent && performance.now() - memo.sent.at < 300 && (Math.abs(child.box.x - memo.sent.x) > 0.5 || Math.abs(child.box.y - memo.sent.y) > 0.5 || Math.abs(child.box.width - memo.sent.width) > 0.5 || Math.abs(child.box.height - memo.sent.height) > 0.5);
          if (waitingOn) continue;
          if (!memo || !grew) {
            // Not resized: where it is now is where it is pinned.
            pinMemoRef.current.set(child.id, { parent: parentBox, left: child.box.x - px, right: px + pw - (child.box.x + child.box.width), top: child.box.y - py, bottom: py + ph - (child.box.y + child.box.height), cx: child.box.x + child.box.width / 2 - (px + pw / 2), cy: child.box.y + child.box.height / 2 - (py + ph / 2) });
            continue;
          }
          const next = { ...child.box };
          const stretch: { width?: number; height?: number } = {};
          if (!hugW && child.pin.x) {
            if (child.pin.x === "start") next.x = px + memo.left;
            else if (child.pin.x === "end") next.x = px + pw - memo.right - child.box.width;
            else if (child.pin.x === "center") next.x = px + pw / 2 + memo.cx - child.box.width / 2;
            else {
              next.x = px + memo.left;
              next.width = Math.max(MIN_SIZE, pw - memo.left - memo.right);
              stretch.width = next.width;
            }
          }
          if (!hugH && child.pin.y) {
            if (child.pin.y === "start") next.y = py + memo.top;
            else if (child.pin.y === "end") next.y = py + ph - memo.bottom - child.box.height;
            else if (child.pin.y === "center") next.y = py + ph / 2 + memo.cy - child.box.height / 2;
            else if (child.piece?.kind !== "text") {
              next.y = py + memo.top;
              next.height = Math.max(MIN_SIZE, ph - memo.top - memo.bottom);
              stretch.height = next.height;
            }
          }
          sent.push([child.id, { ...memo, parent: parentBox, sent: { ...next, at: performance.now() } }]);
          const [dx, dy] = [next.x - child.box.x, next.y - child.box.y];
          if (child.frame) {
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) shifts[child.frame.id] = { dx, dy };
            if (stretch.width !== undefined || stretch.height !== undefined) frames[child.frame.id] = { ...frames[child.frame.id], ...stretch };
          } else {
            if (Math.abs(dx) > 0.5 || Math.abs(dy) > 0.5) moves[child.id] = { x: (offsets[child.id]?.x ?? 0) + dx, y: (offsets[child.id]?.y ?? 0) + dy };
            if (stretch.width !== undefined || stretch.height !== undefined) sized[child.id] = { width: stretch.width !== undefined ? stretch.width / SCREEN_SCALE : undefined, height: stretch.height !== undefined ? stretch.height / SCREEN_SCALE : undefined };
          }
          touched.add(frame.id);
        }
      }
      if (Object.keys(patch).length) frames[frame.id] = { ...frames[frame.id], ...patch };
    }
    if (!Object.keys(moves).length && !Object.keys(frames).length && !Object.keys(sized).length && !Object.keys(shifts).length) {
      remember();
      return undefined;
    }
    // On the next frame, so a render never sets what it is drawn from.
    const frame = requestAnimationFrame(() => {
      remember();
      // What the layout did by itself, apart from what a person did (the state's own changes are recorded as they land).
      trace("layout", { moves, shifts, frames, sized });
      // A frame carried along carries what is in it, however deep.
      const carried: Record<string, { x: number; y: number }> = {};
      const carriedFrames: Record<string, { dx: number; dy: number }> = {};
      for (const [id, shift] of Object.entries(shifts)) {
        carriedFrames[id] = shift;
        for (const nested of framesIn(id)) carriedFrames[nested] = shift;
        for (const key of childrenOf(id)) carried[key] = { x: shift.dx, y: shift.dy };
      }
      if (Object.keys(moves).length || Object.keys(carried).length) setOffsets((now) => ({ ...now, ...moves, ...Object.fromEntries(Object.entries(carried).map(([key, by]) => [key, { x: (now[key]?.x ?? 0) + by.x, y: (now[key]?.y ?? 0) + by.y }])) }));
      if (Object.keys(frames).length || Object.keys(carriedFrames).length) setShapes((now) => now.map((one) => ({ ...one, ...(carriedFrames[one.id] ? { x: one.x + carriedFrames[one.id].dx, y: one.y + carriedFrames[one.id].dy } : {}), ...(frames[one.id] ?? {}) })));
      if (Object.keys(sized).length) {
        setPieces((now) =>
          now.map((piece) => {
            const key = copyKey("stage", piece.id);
            const change = sized[key];
            if (!change) return piece;
            const width = change.width !== undefined ? Math.round(change.width) : piece.width;
            const height = change.height !== undefined ? Math.round(change.height) : piece.height;
            if (piece.kind === "text") return { ...piece, width, props: { ...piece.props, w: width } };
            // A component's size is not a prop of it: it is put on the component where it is drawn.
            if (!piece.kind) return { ...piece, width, height, fixedWidth: change.width !== undefined ? width : piece.fixedWidth, fixedHeight: change.height !== undefined ? height : piece.fixedHeight };
            return { ...piece, width, height, props: { ...piece.props, w: width, h: height } };
          }),
        );
        for (const [key, change] of Object.entries(sized)) {
          if (change.width !== undefined && pieceByKey(key)?.kind === "text") fitText(key, Math.round(change.width));
          else if (!pieceByKey(key)?.kind) fitComponent(key, change.width !== undefined ? Math.round(change.width) : undefined, change.height !== undefined ? Math.round(change.height) : undefined);
        }
      }
    });
    return () => cancelAnimationFrame(frame);
  });
  return { frameMode, setSettle };
}
