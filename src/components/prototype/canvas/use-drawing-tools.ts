import type { useUser } from "@/lib/use-user";
import { Device } from "@/lib/phone";
import { SCREEN_SCALE, whole, STICKY_SIZE } from "./constants";
import { CanvasFrame, CanvasShape } from "@/lib/canvas-saved";
import { useMemo, useRef, useEffect } from "react";
import { copyKey } from "@/lib/flow";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { Piece } from "@/lib/canvas-saved";

/** What the drawing tools make: a device to start from, a frame or section, a shape, a sticky note, a path drawn with the pen. */
export function useDrawingTools({ at, box: boxRef, camera, copyOf, devices, frameAt, framesIn, framingKind, heightOf, loadingFrame, markMine, penned, pieces, setEditingSticky, setFraming, setFramingKind, setPenAt, setPenned, setPieces, setSelected, setShape, setShapeKind, setShapes, setShaping, setSketch, setStickyColor, setTexting, shapes, size, stickies, stickyColor, user, viewOnly, widthOf, worldOf }: {
  at: (id: string) => { x: number; y: number; };
  box: React.RefObject<HTMLDivElement | null>;
  camera: CanvasCamera;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  devices: Device[];
  frameAt: (x: number, y: number) => string | undefined;
  framesIn: (id: string) => string[];
  framingKind: "frame" | "section";
  heightOf: (id: string) => number;
  loadingFrame: boolean;
  markMine: (id: string) => void;
  penned: { x: number; y: number; }[];
  pieces: Piece[];
  setEditingSticky: React.Dispatch<React.SetStateAction<string | null>>;
  setFraming: React.Dispatch<React.SetStateAction<boolean>>;
  setFramingKind: React.Dispatch<React.SetStateAction<"frame" | "section">>;
  setPenAt: React.Dispatch<React.SetStateAction<{ x: number; y: number; } | null>>;
  setPenned: React.Dispatch<React.SetStateAction<{ x: number; y: number; }[]>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  setShapeKind: React.Dispatch<React.SetStateAction<CanvasShape>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  setShaping: React.Dispatch<React.SetStateAction<CanvasShape | null>>;
  setSketch: React.Dispatch<React.SetStateAction<{ x: number; y: number; x2: number; y2: number; } | null>>;
  setStickyColor: React.Dispatch<React.SetStateAction<string>>;
  setTexting: React.Dispatch<React.SetStateAction<boolean>>;
  shapes: CanvasFrame[];
  size: { width: number; height: number; } | null;
  stickies: boolean;
  stickyColor: string;
  user: ReturnType<typeof useUser>;
  viewOnly: boolean;
  widthOf: (id: string) => number;
  worldOf: (clientX: number, clientY: number) => { x: number; y: number; };
}) {
  // A frame of a device's size, in the middle of what is in view; the canvas draws a device at half its size, and a frame is the same, so it holds what is put in it at the right proportion.
  const placeDevice = (on: Device) => {
    if (!size) return;
    const now = camera.target;
    const [width, height] = [on.width * SCREEN_SCALE, on.height * SCREEN_SCALE];
    const centre = { x: (size.width / 2 - now.x) / now.scale, y: (size.height / 2 - now.y) / now.scale };
    const frame: CanvasFrame = { id: `frame-${Math.random().toString(36).slice(2, 8)}`, name: on.name, x: whole(centre.x - width / 2), y: whole(centre.y - height / 2), width, height, fill: "#ffffff" };
    setShapes((was) => [...was, frame]);
    setShape(frame.id);
    setSelected(null);
    setFraming(false);
  };
  // Where the stand-in frame is, kept from the moment the loading begins: a device's size, in the middle of what was in view.
  const standIn = useMemo(() => {
    if (!loadingFrame || !size) return null;
    const now = camera.target;
    const [width, height] = [devices[0].width * SCREEN_SCALE, devices[0].height * SCREEN_SCALE];
    const centre = { x: (size.width / 2 - now.x) / now.scale, y: (size.height / 2 - now.y) / now.scale };
    return { x: whole(centre.x - width / 2), y: whole(centre.y - height / 2), width, height };
    // Only when the loading starts: panning while it loads leaves it where it was put.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingFrame]);
  const addFrame = (area: { x: number; y: number; x2: number; y2: number }) => {
    const now = camera.target;
    const section = framingKind === "section";
    const wide = Math.abs(area.x2 - area.x) >= 4 && Math.abs(area.y2 - area.y) >= 4;
    const x = whole((Math.min(area.x, area.x2) - now.x) / now.scale);
    const y = whole((Math.min(area.y, area.y2) - now.y) / now.scale);
    const frame: CanvasFrame = {
      id: `frame-${Math.random().toString(36).slice(2, 8)}`,
      name: `${section ? "Section" : "Frame"} ${shapes.filter((one) => !!one.section === section && !one.shape).length + 1}`,
      // Drawn inside a frame, it is in it, as in Figma: the frame the drawing was begun in. A section is always at the top level.
      parent: section ? undefined : frameAt((area.x - now.x) / now.scale, (area.y - now.y) / now.scale),
      ...(section ? { section: true } : {}),
      x,
      y,
      width: wide ? Math.max(whole(Math.abs(area.x2 - area.x) / now.scale), SCREEN_SCALE) : 100,
      height: wide ? Math.max(whole(Math.abs(area.y2 - area.y) / now.scale), SCREEN_SCALE) : 100,
      fill: section ? undefined : "#ffffff",
    };
    // Drawn over other layers, it takes them in (only by dragging it out: a click makes a frame of a size of its own, and takes nothing): whatever sits wholly inside it, at the level it was
    // drawn at (the frames and texts, images and components there, not a prototype's screens), is in it now, drawn above it, and carries what it holds with it.
    const inside = (box: { x: number; y: number; width: number; height: number }) =>
      box.x >= frame.x - 0.5 && box.y >= frame.y - 0.5 && box.x + box.width <= frame.x + frame.width + 0.5 && box.y + box.height <= frame.y + frame.height + 0.5;
    const taken = wide && !viewOnly;
    const keys = taken ? pieces.filter((piece) => piece.parent === frame.parent && piece.kind !== "state" && copyOf.has(copyKey("stage", piece.id)) && inside({ ...at(copyKey("stage", piece.id)), width: widthOf(copyKey("stage", piece.id)), height: heightOf(copyKey("stage", piece.id)) })).map((piece) => copyKey("stage", piece.id)) : [];
    const held = taken ? shapes.filter((one) => one.parent === frame.parent && inside(one)).map((one) => one.id) : [];
    const carried = new Set(held.flatMap((id) => [id, ...framesIn(id)]));
    setShapes((was) => [...was.filter((one) => !carried.has(one.id)), frame, ...was.filter((one) => carried.has(one.id)).map((one) => (held.includes(one.id) ? { ...one, parent: frame.id } : one))]);
    if (keys.length) setPieces((was) => was.map((piece) => (keys.includes(copyKey("stage", piece.id)) ? { ...piece, parent: frame.id } : piece)));
    setShape(frame.id);
    setSelected(null);
  };
  // Where the corner being dragged goes: with Shift held, as far along as it has gone either way (a square, a circle), or for a line the nearest 45 degrees.
  const pulledTo = (from: { x: number; y: number }, x: number, y: number, locked: boolean, line: boolean) => {
    if (!locked) return { x2: x, y2: y };
    const [dx, dy] = [x - from.x, y - from.y];
    if (line) {
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const length = Math.hypot(dx, dy);
      return { x2: from.x + length * Math.cos(angle), y2: from.y + length * Math.sin(angle) };
    }
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return { x2: from.x + (dx < 0 ? -size : size), y2: from.y + (dy < 0 ? -size : size) };
  };
  // The shape tools. Dragged out, a rectangle, ellipse or line is a frame with a shape; the pen's points are kept as fractions of the box round them, so the path scales when it is resized.
  const pickShape = (kind: CanvasShape, chosen = false) => {
    setShape(null);
    setSketch(null);
    setPenned([]);
    setFraming(false);
    setTexting(false);
    if (kind !== "path" && kind !== "sticky") setShapeKind(kind);
    setShaping((now) => (now === kind && !chosen ? null : kind));
  };
  const pickFraming = (kind: "frame" | "section", chosen = false) => {
    setShape(null);
    setSketch(null);
    setTexting(false);
    setShaping(null);
    setPenned([]);
    setFramingKind(kind);
    setFraming((on) => (on && kind === framingKind && !chosen ? false : true));
  };
  const shapeNames: Record<CanvasShape, string> = { rectangle: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow", polygon: "Polygon", star: "Star", path: "Path", sticky: "Sticky note" };
  /** The corners of a triangle, or of a five-pointed star, as fractions of the box they fill. */
  const cornersOf = (kind: "polygon" | "star"): [number, number][] =>
    kind === "polygon"
      ? [[0.5, 0], [1, 1], [0, 1]]
      : Array.from({ length: 10 }, (_, i) => {
          const [r, a] = [i % 2 ? 0.19 : 0.5, (i * Math.PI) / 5];
          return [0.5 + r * Math.sin(a), 0.5 - r * Math.cos(a)] as [number, number];
        });
  const putShape = (kind: CanvasShape, box: { x: number; y: number; width: number; height: number }, more: Partial<CanvasFrame> = {}) => {
    const id = `frame-${Math.random().toString(36).slice(2, 8)}`;
    if (stickies && kind === "sticky") markMine(id);
    const line = kind === "line" || kind === "arrow" || kind === "path";
    setShapes((was) => [
      ...was,
      {
        id,
        name: `${shapeNames[kind]} ${was.filter((one) => one.shape === kind).length + 1}`,
        ...box,
        shape: kind,
        // Inside the frame it lands in, which it then moves with.
        parent: stickies ? undefined : frameAt(box.x + box.width / 2, box.y + box.height / 2),
        fill: kind === "line" || kind === "arrow" ? undefined : "#d9d9d9",
        stroke: line ? "#111111" : undefined,
        strokeWidth: line ? 1 : undefined,
        ...more,
      },
    ]);
    setShape(id);
    setSelected(null);
    setShaping(null);
    return id;
  };
  // A note carried out of the bar and let go of over the canvas (not over the bar again): put down there, centred on the pointer, and typed on.
  const dropSticky = (color: string, clientX: number, clientY: number) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
    if (document.elementFromPoint(clientX, clientY)?.closest('[role="toolbar"]')) return;
    const at = worldOf(clientX, clientY);
    setStickyColor(color);
    setEditingSticky(putShape("sticky", { x: at.x - STICKY_SIZE / 2, y: at.y - STICKY_SIZE / 2, width: STICKY_SIZE, height: STICKY_SIZE }, { fill: color, radius: 4, text: "", author: user.name || undefined, base: STICKY_SIZE }));
  };
  const addShape = (kind: CanvasShape, area: { x: number; y: number; x2: number; y2: number }) => {
    const now = camera.target;
    const dragged = Math.abs(area.x2 - area.x) >= 4 || Math.abs(area.y2 - area.y) >= 4;
    const x = whole((Math.min(area.x, area.x2) - now.x) / now.scale);
    const y = whole((Math.min(area.y, area.y2) - now.y) / now.scale);
    const straight = kind === "line" || kind === "arrow";
    const [width, height] = dragged ? [whole(Math.abs(area.x2 - area.x) / now.scale), whole(Math.abs(area.y2 - area.y) / now.scale)] : straight ? [100, 0] : kind === "sticky" ? [STICKY_SIZE, STICKY_SIZE] : [100, 100];
    if (kind === "sticky") {
      // A sticky note is in the colour in hand, and is typed on at once.
      // A square, as big as the drag was in its larger direction; that is its base.
      const side = dragged ? Math.max(width, height) : STICKY_SIZE;
      setEditingSticky(putShape(kind, { x, y, width: side, height: side }, { fill: stickyColor, radius: 4, text: "", author: user.name || undefined, base: side }));
      return;
    }
    putShape(kind, { x, y, width, height }, straight ? { flip: dragged && area.x2 > area.x !== area.y2 > area.y } : kind === "polygon" || kind === "star" ? { points: cornersOf(kind), closed: true } : {});
  };
  const finishPath = (closed: boolean) => {
    const points = penned;
    setPenned([]);
    setPenAt(null);
    if (points.length < 2) return setShaping(null);
    const now = camera.target;
    const world = points.map((point) => ({ x: (point.x - now.x) / now.scale, y: (point.y - now.y) / now.scale }));
    const [left, top] = [Math.min(...world.map((point) => point.x)), Math.min(...world.map((point) => point.y))];
    const [width, height] = [Math.max(Math.max(...world.map((point) => point.x)) - left, 1), Math.max(Math.max(...world.map((point) => point.y)) - top, 1)];
    putShape("path", { x: left, y: top, width, height }, { points: world.map((point) => [(point.x - left) / width, (point.y - top) / height] as [number, number]), closed, fill: closed ? "#d9d9d9" : undefined });
  };
  const shapeActs = useRef({ pick: pickShape, finish: finishPath });
  useEffect(() => {
    shapeActs.current = { pick: pickShape, finish: finishPath };
  });
  return { addFrame, addShape, dropSticky, finishPath, pickFraming, pickShape, placeDevice, pulledTo, shapeActs, standIn };
}
