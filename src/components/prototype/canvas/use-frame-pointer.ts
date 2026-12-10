import { CanvasFrame } from "@/lib/canvas-saved";
import { whole } from "./constants";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { GroupBase, Chosen } from "./helpers";
import type { Rect } from "@/lib/canvas-geometry";
import type { Piece } from "@/lib/canvas-saved";
import type { Part } from "@/lib/edit-part";
import type { DragMove } from "@/lib/drag-move";

/** A frame under the pointer: pressing selects it (Shift adds it, or a drag of a selected one moves it), dragging moves it and what it holds, letting go puts it in the frame it is over. */
export function useFramePointer({ aimAt, bunch, camera, childrenOf, clearGuides, frameTarget, framesIn, gone, groupBase, groupRect, hold, holdLayout: holdLayoutRef, isFlow, leaveCopy, letGoInspect: letGoInspectRef, lineUp, moveGroup, movingShape: movingShapeRef, noteDuplicate, pickingNow: pickingNowRef, readHeld, selectedPieces, setBunch, setDropInto, setSelected, setSettle, setShape, setShapes, shape, shapes, space: spaceRef, spawn, toggleSelected, updateFrame, viewOnly }: {
  aimAt: (target: string | undefined) => void;
  bunch: { copies: string[]; frames: string[]; };
  camera: CanvasCamera;
  childrenOf: (frameId: string) => string[];
  clearGuides: () => void;
  frameTarget: (id: string, x: number, y: number) => string | undefined;
  framesIn: (id: string) => string[];
  gone: (base: GroupBase) => { x: number; y: number; };
  groupBase: () => GroupBase;
  groupRect: (base: GroupBase, dx: number, dy: number) => { rect: Rect; skip: Set<string>; };
  holdLayout: React.RefObject<ReadonlySet<string> | null>;
  /** Holds the layouts for what is dragged (or lets them go, with null). */
  hold: (ids: ReadonlySet<string> | null) => void;
  isFlow: (one: CanvasFrame | undefined) => boolean;
  leaveCopy: (sel: Chosen) => void;
  letGoInspect: React.RefObject<() => void>;
  lineUp: (moving: Rect, skip: ReadonlySet<string>, free: boolean) => { dx: number; dy: number; };
  moveGroup: (base: GroupBase, dx: number, dy: number) => void;
  movingShape: React.RefObject<{ id: string; x: number; y: number; from: { x: number; y: number; }; scale: number; group?: GroupBase | undefined; dup?: Chosen | undefined; canDup?: Chosen | undefined; copied?: boolean | undefined; moved?: boolean | undefined; shifted?: boolean | undefined; } | null>;
  noteDuplicate: (dx: number, dy: number) => void;
  pickingNow: React.RefObject<{ target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined>;
  readHeld: (sel: Chosen) => { pieces: { piece: Piece; offset: { x: number; y: number; }; }[]; frames: CanvasFrame[]; };
  selectedPieces: () => Chosen;
  setBunch: React.Dispatch<React.SetStateAction<{ copies: string[]; frames: string[]; }>>;
  setDropInto: React.Dispatch<React.SetStateAction<string | null>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setSettle: React.Dispatch<React.SetStateAction<number>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shape: string | null;
  shapes: CanvasFrame[];
  space: React.RefObject<boolean>;
  spawn: (data: { pieces: { piece: Piece; offset: { x: number; y: number; }; }[]; frames: CanvasFrame[]; }, dx: number, dy: number, rehome: boolean) => { loose: string[]; frames: string[]; };
  toggleSelected: (copy?: string | undefined, frame?: string | undefined) => void;
  updateFrame: (id: string, patch: Partial<CanvasFrame>) => void;
  viewOnly: boolean;
}) {
  const frameDown = (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => {
    // With Space held a press pans, wherever it is: the canvas hears it.
    if (spaceRef.current || event.button === 1) return;
    event.stopPropagation();
    // Shift on a frame not yet selected adds it; on one that is, a drag moves it (Shift keeps the move to one axis) and a click takes it out.
    const chosen = shape === one.id || bunch.frames.includes(one.id);
    if (event.shiftKey && !chosen) return toggleSelected(undefined, one.id);
    event.currentTarget.setPointerCapture(event.pointerId);
    const together = bunch.frames.includes(one.id);
    if (!together) {
      setBunch((now) => (now.copies.length || now.frames.length ? { copies: [], frames: [] } : now));
      setShape(one.id);
      setSelected(null);
      // What was picked inside a screen or piece (an element, its panel) is let go of: the frame is the selection now.
      if (pickingNowRef.current?.target) pickingNowRef.current.onPick(null, null);
      letGoInspectRef.current();
    }
    // What a copy would be of is kept even without Alt: pressed during the drag, it is made then, as if it had been held from the start. A flow is moved, not copied.
    const canDup = !viewOnly && !isFlow(one) ? (together ? selectedPieces() : { keys: childrenOf(one.id), frames: [one.id, ...framesIn(one.id)] }) : undefined;
    movingShapeRef.current = { id: one.id, x: event.clientX, y: event.clientY, from: { x: one.x, y: one.y }, scale: camera.target.scale, group: together ? groupBase() : undefined, dup: event.altKey ? canDup : undefined, canDup, shifted: event.shiftKey };
  };
  const frameMove = (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => {
    const move = movingShapeRef.current;
    if (!move || move.id !== one.id) return;
    if (!move.moved && Math.hypot(event.clientX - move.x, event.clientY - move.y) >= 4) move.moved = true;
    // A frame in an auto layout is carried by the pointer while it is dragged, and goes back in (or on, into another) when it is let go of.
    // What is held is what moves with it: the frame and the others selected with it. The rest of a layout it is in makes room for it.
    if (move.moved && !holdLayoutRef.current) hold(new Set([one.id, ...bunch.frames].map((id) => `frame:${id}`).concat(bunch.copies)));
    if (move.dup && move.moved) {
      leaveCopy(move.dup);
      move.dup = undefined;
      move.copied = true;
    } else if (move.moved && !move.copied && move.canDup && event.altKey) {
      // Alt pressed during the drag: the copy is left where it was pressed, which is not where it is now.
      const away = move.group ? gone(move.group) : { x: (shapes.find((item) => item.id === one.id)?.x ?? move.from.x) - move.from.x, y: (shapes.find((item) => item.id === one.id)?.y ?? move.from.y) - move.from.y };
      if (move.canDup.keys.length || move.canDup.frames.length) spawn(readHeld(move.canDup), -away.x, -away.y, false);
      move.copied = true;
    }
    let dx = (event.clientX - move.x) / move.scale;
    let dy = (event.clientY - move.y) / move.scale;
    if (event.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const free = event.metaKey || event.ctrlKey;
    if (move.group) {
      const { rect, skip } = groupRect(move.group, dx, dy);
      const nudge = lineUp(rect, skip, free);
      moveGroup(move.group, whole(dx + nudge.dx), whole(dy + nudge.dy));
    } else {
      const skip = new Set([`frame:${one.id}`, ...childrenOf(one.id), ...framesIn(one.id).map((id) => `frame:${id}`)]);
      const nudge = lineUp({ id: `frame:${one.id}`, x: move.from.x + dx, y: move.from.y + dy, width: one.width, height: one.height }, skip, free);
      const [x, y] = [whole(move.from.x + dx + nudge.dx), whole(move.from.y + dy + nudge.dy)];
      updateFrame(one.id, { x, y });
      if (move.moved) aimAt(frameTarget(one.id, x + one.width / 2, y + one.height / 2));
    }
  };
  const frameUp = () => {
    const move = movingShapeRef.current;
    movingShapeRef.current = null;
    clearGuides();
    // A copy left by an Alt drag: how far it went is what ⌘D repeats.
    const dragged = move?.copied ? shapes.find((item) => item.id === move.id) : undefined;
    if (move && dragged) noteDuplicate(dragged.x - move.from.x, dragged.y - move.from.y);
    if (holdLayoutRef.current) {
      hold(null);
      setSettle((now) => now + 1);
    }
    setDropInto(null);
    if (move?.shifted && !move.moved) toggleSelected(undefined, move.id);
    // Frames let go of together: each one that was not carried in another of them is in the frame it is over now (never one of those moving with it).
    if (move?.moved && move.group) {
      const together = new Set(Object.keys(move.group.frames));
      const carried = new Set([...together].flatMap((id) => framesIn(id)));
      const changes = new Map<string, string | undefined>();
      for (const id of together) {
        const item = shapes.find((one) => one.id === id);
        if (!item || (item.parent && together.has(item.parent))) continue;
        const [cx, cy] = [item.x + item.width / 2, item.y + item.height / 2];
        const parent = [...shapes].reverse().find((one) => !one.shape && !together.has(one.id) && !carried.has(one.id) && cx >= one.x && cx <= one.x + one.width && cy >= one.y && cy <= one.y + one.height)?.id;
        if (parent !== item.parent) changes.set(id, parent);
      }
      if (changes.size) {
        const moving = new Set([...changes.keys(), ...[...changes.keys()].flatMap((id) => framesIn(id))]);
        setShapes((now) => [...now.filter((item) => !moving.has(item.id)), ...now.filter((item) => moving.has(item.id)).map((item) => (changes.has(item.id) ? { ...item, parent: changes.get(item.id) } : item))]);
      }
      return;
    }
    // A frame let go of over another is in it from then on, and out of it when let go of elsewhere; drawn above it, with what is in it.
    const one = move?.moved && !move.group ? shapes.find((item) => item.id === move.id) : undefined;
    if (!one) return;
    const parent = frameTarget(one.id, one.x + one.width / 2, one.y + one.height / 2);
    if (parent === one.parent) return;
    const moving = new Set([one.id, ...framesIn(one.id)]);
    setShapes((now) => [...now.filter((item) => !moving.has(item.id)), ...now.filter((item) => moving.has(item.id)).map((item) => (item.id === one.id ? { ...item, parent } : item))]);
  };
  return { frameDown, frameMove, frameUp };
}
