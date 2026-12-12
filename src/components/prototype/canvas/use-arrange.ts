import { isPiece } from "./helpers";
import { detectLayout, fitLayout, insideFrame, Layout } from "@/lib/canvas-layout";
import { trace } from "@/lib/canvas-trace";
import { SCREEN_SCALE } from "./constants";
import { copyKey } from "@/lib/flow";
import { Piece } from "@/lib/canvas-saved";
import { useRef } from "react";
import { useArrangeKeys } from "./use-arrange-keys";
import type { Device } from "@/lib/phone";
import type { EditComponent } from "@/components/prototype/use-fork";
import type { CanvasFrame } from "@/lib/canvas-saved";

/** Arranging what is selected: wrapping it in a frame and out again, auto layout, flipping, order, instances and their masters, and deleting. */
export function useArrange({ at, box: boxRef, bunchNow: bunchNowRef, childrenOf, chooseMade, copyOf, deleteGroupNow: deleteGroupNowRef, detachInstance, editComponent, framesIn, heightOf, isComponentPiece, isFlow, isFlowScreen, pieceByKey, pieces, selectedNow: selectedNowRef, setBunch, setMenu, setPieces, setSelected, setSettle, setShape, setShapes, shapeNow: shapeNowRef, shapes, viewOnly, widthOf }: {
  at: (id: string) => { x: number; y: number; };
  box: React.RefObject<HTMLDivElement | null>;
  bunchNow: React.RefObject<{ copies: string[]; frames: string[]; }>;
  childrenOf: (frameId: string) => string[];
  chooseMade: (made: { loose: string[]; frames: string[]; }) => void;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  deleteGroupNow: React.RefObject<(together: { copies: string[]; frames: string[]; }) => void>;
  detachInstance: (key: string) => Promise<void>;
  editComponent: EditComponent | null;
  framesIn: (id: string) => string[];
  heightOf: (id: string) => number;
  isComponentPiece: (id: string) => boolean;
  isFlow: (one: CanvasFrame | undefined) => boolean;
  isFlowScreen: (key: string) => boolean;
  pieceByKey: (key: string) => Piece | undefined;
  pieces: Piece[];
  selectedNow: React.RefObject<string | null>;
  setBunch: React.Dispatch<React.SetStateAction<{ copies: string[]; frames: string[]; }>>;
  setMenu: React.Dispatch<React.SetStateAction<{ x: number; y: number; client: { x: number; y: number; }; paste: boolean; bare: boolean; } | null>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setSettle: React.Dispatch<React.SetStateAction<number>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shapeNow: React.RefObject<string | null>;
  shapes: CanvasFrame[];
  viewOnly: boolean;
  widthOf: (id: string) => number;
}) {
  // Group (⌥⌘G) and Auto layout (⇧A): what is selected goes into a new frame, round it. Auto layout also reads how those things are
  // arranged (side by side or stacked, how far apart, how they line up) and keeps them that way. Components, texts and images for now.
  // What a group or an auto layout is made of: the selected pieces and frames (not those already inside a selected frame, which go with it).
  const layersSelected = () => {
    const now = bunchNowRef.current;
    const many = now.copies.length || now.frames.length;
    const chosen = many ? now.frames : shapeNowRef.current ? [shapeNowRef.current] : [];
    const frames = chosen.filter((id) => !chosen.some((other) => other !== id && framesIn(other).includes(id)));
    const inside = new Set(frames.flatMap((id) => childrenOf(id)));
    const keys = (many ? now.copies : selectedNowRef.current ? [selectedNowRef.current] : []).filter((key) => isPiece(key) && copyOf.has(key) && !inside.has(key));
    return { keys, frames };
  };
  const wrap = (withLayout: boolean) => {
    const { keys: every, frames: held } = layersSelected();
    const keys = every.filter((key) => !isFlowScreen(key));
    if ((!keys.length && !held.length) || viewOnly) return;
    const framed = shapes.filter((one) => held.includes(one.id));
    const boxes = [...keys.map((key) => ({ id: key, x: at(key).x, y: at(key).y, width: widthOf(key), height: heightOf(key) })), ...framed.map((one) => ({ id: `frame:${one.id}`, x: one.x, y: one.y, width: one.width, height: one.height }))];
    const left = Math.min(...boxes.map((box) => box.x));
    const top = Math.min(...boxes.map((box) => box.y));
    const right = Math.max(...boxes.map((box) => box.x + box.width));
    const bottom = Math.max(...boxes.map((box) => box.y + box.height));
    const id = `frame-${Math.random().toString(36).slice(2, 8)}`;
    // A new frame round them is exactly as big as they are, so the layout is what reproduces where they are, and the frame keeps its size where hugging would change it.
    const real = boxes.map((box) => ({ ...box, x: box.x / SCREEN_SCALE, y: box.y / SCREEN_SCALE, width: box.width / SCREEN_SCALE, height: box.height / SCREEN_SCALE }));
    const fit = withLayout ? fitLayout(detectLayout(real), real, { x: left / SCREEN_SCALE, y: top / SCREEN_SCALE, width: (right - left) / SCREEN_SCALE, height: (bottom - top) / SCREEN_SCALE }) : null;
    const layout = fit?.layout;
    const wrapSizing = fit && (fit.fixed.x || fit.fixed.y) ? { ...(fit.fixed.x ? { width: "fixed" as const } : {}), ...(fit.fixed.y ? { height: "fixed" as const } : {}) } : undefined;
    // The new frame goes where they were: in the frame they all share, when they do.
    const homes = new Set([...keys.map((key) => pieceByKey(key)?.parent), ...framed.map((one) => one.parent)]);
    const parent = homes.size === 1 ? [...homes][0] : undefined;
    const carried = new Set(held.flatMap((one) => [one, ...framesIn(one)]));
    setShapes((was) => [
      ...was.filter((one) => !carried.has(one.id)),
      { id, parent, name: withLayout ? "Auto layout" : "Group", x: left, y: top, width: right - left, height: bottom - top, fill: "transparent", layout, ...(wrapSizing ? { sizing: wrapSizing } : {}) },
      // What went in is drawn above it.
      ...was.filter((one) => carried.has(one.id)).map((one) => (held.includes(one.id) ? { ...one, parent: id } : one)),
    ]);
    setPieces((was) => was.map((piece) => (keys.includes(copyKey("stage", piece.id)) ? { ...piece, parent: id } : piece)));
    setBunch({ copies: [], frames: [] });
    setSelected(null);
    setShape(id);
    setMenu(null);
  };
  // Add auto layout (⇧A), as in Figma: a frame selected on its own is the thing that gets the layout (read from how what is in it already sits, or a column when it is
  // empty); anything else (several things, or one that is not a frame) is put in a new frame that has it.
  const autoLayout = () => {
    if (viewOnly) return;
    const { keys, frames: held } = layersSelected();
    const one = !keys.length && held.length === 1 ? shapes.find((item) => item.id === held[0]) : undefined;
    if (one && (one.set || one.section)) return;
    if (!one || one.shape) return wrap(true);
    if (one.layout) return setMenu(null);
    const inside = [
      ...pieces.filter((piece) => piece.parent === one.id && copyOf.has(copyKey("stage", piece.id))).map((piece) => ({ id: piece.id, x: at(copyKey("stage", piece.id)).x, y: at(copyKey("stage", piece.id)).y, width: widthOf(copyKey("stage", piece.id)), height: heightOf(copyKey("stage", piece.id)) })),
      ...shapes.filter((item) => item.parent === one.id).map((item) => ({ id: `frame:${item.id}`, x: item.x, y: item.y, width: item.width, height: item.height })),
    ].map((box) => ({ ...box, x: box.x / SCREEN_SCALE, y: box.y / SCREEN_SCALE, width: box.width / SCREEN_SCALE, height: box.height / SCREEN_SCALE }));
    // The padding and the gap are what is already there, so turning it on moves nothing; a side that is not the same as the other keeps the frame the size it is.
    const room = { x: one.x / SCREEN_SCALE, y: one.y / SCREEN_SCALE, width: one.width / SCREEN_SCALE, height: one.height / SCREEN_SCALE };
    // What hangs out of the frame does not say which way it runs.
    const fit = inside.length ? fitLayout(detectLayout(inside.filter((box) => insideFrame(box, room))), inside, room) : null;
    const layout: Layout = fit?.layout ?? { direction: "column", gap: 0, align: "start", padding: 0 };
    const sizing = fit && (fit.fixed.x || fit.fixed.y) ? { ...one.sizing, ...(fit.fixed.x ? { width: "fixed" as const } : {}), ...(fit.fixed.y ? { height: "fixed" as const } : {}) } : one.sizing;
    trace("auto layout on", { frame: one.id, name: one.name, frameBox: { x: one.x / SCREEN_SCALE, y: one.y / SCREEN_SCALE, width: one.width / SCREEN_SCALE, height: one.height / SCREEN_SCALE }, inside, layout, fixed: fit?.fixed, absolute: fit?.absolute, off: fit?.off, sizing });
    // What hangs out of the frame stays where it is, out of the flow.
    const out = new Set(fit?.absolute ?? []);
    setShapes((was) => was.map((item) => (item.id === one.id ? { ...item, layout, ...(sizing ? { sizing } : {}) } : out.has(`frame:${item.id}`) ? { ...item, absolute: true } : item)));
    if (out.size) setPieces((was) => was.map((piece) => (out.has(piece.id) ? { ...piece, absolute: true } : piece)));
    setSettle((now) => now + 1);
    setMenu(null);
  };
  // Ungroup (⇧⌘G): the selected groups and frames go, and what was in them is where they were in, as it was drawn: it does not move. What is freed is selected.
  const ungroupable = () => {
    const now = bunchNowRef.current;
    const many = now.copies.length || now.frames.length;
    return (many ? now.frames : shapeNowRef.current ? [shapeNowRef.current] : []).filter((id) => {
      const found = shapes.find((one) => one.id === id);
      return !!found && !found.shape && !found.set && !found.section;
    });
  };
  const unwrap = () => {
    const chosen = ungroupable();
    if (!chosen.length || viewOnly) return;
    const gone = new Set(chosen);
    const homeOf = new Map(shapes.filter((one) => gone.has(one.id)).map((one) => [one.id, one.parent]));
    // The frame it is in now, past any that are going too.
    const lift = (parent: string | undefined) => {
      let at = parent;
      while (at && gone.has(at)) at = homeOf.get(at);
      return at;
    };
    const keys = pieces.filter((piece) => piece.parent && gone.has(piece.parent)).map((piece) => copyKey("stage", piece.id));
    const frames = shapes.filter((one) => !gone.has(one.id) && one.parent && gone.has(one.parent)).map((one) => one.id);
    setPieces((was) => was.map((piece) => (piece.parent && gone.has(piece.parent) ? { ...piece, parent: lift(piece.parent) } : piece)));
    setShapes((was) => was.filter((one) => !gone.has(one.id)).map((one) => (one.parent && gone.has(one.parent) ? { ...one, parent: lift(one.parent) } : one)));
    setMenu(null);
    if (keys.length || frames.length) chooseMade({ loose: keys, frames });
    else {
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setSelected(null);
    }
  };
  // Reset instance: a component put back as it was dropped: its props, the words typed over in it, its size, how it looks. Where it is stays.
  const instances = () => (bunchNowRef.current.copies.length ? bunchNowRef.current.copies : selectedNowRef.current ? [selectedNowRef.current] : []).filter((key) => isComponentPiece(key) && copyOf.has(key));
  const changedInstance = (piece: Piece) =>
    Object.keys(piece.props).length > 0 || !!piece.texts || !!piece.fixedWidth || !!piece.fixedHeight || !!piece.sizing || piece.radius !== undefined || piece.opacity !== undefined || !!piece.fill || !!piece.stroke || (!!piece.dropped && (piece.dropped.width !== piece.width || piece.dropped.height !== piece.height));
  // Fork: this instance becomes the project's own copy of the component, an ordinary layer there is nothing to hold back from changing.
  // The others of the same component stay as they were.
  const forkPiece = (piece: Piece) => {
    if (!editComponent || editComponent.busy) return;
    const from = piece.component ?? piece.label;
    void editComponent.fork(piece.story).then((made) => {
      if (made) setPieces((all) => all.map((one) => (one.id === piece.id ? { ...one, fork: from, label: `${from} fork` } : one)));
    });
  };
  const resetInstances = () => {
    const keys = instances();
    if (!keys.length || viewOnly) return;
    setPieces((was) =>
      was.map((piece) =>
        keys.includes(copyKey("stage", piece.id))
          ? { ...piece, props: {}, texts: undefined, fixedWidth: undefined, fixedHeight: undefined, sizing: undefined, radius: undefined, opacity: undefined, fill: undefined, stroke: undefined, strokeWidth: undefined, ...(piece.dropped ?? {}) }
          : piece,
      ),
    );
    setMenu(null);
  };
  // Hidden or locked, what is selected: each layer flips on its own, so a mixed selection all ends up the same way after two presses.
  const flipSelected = (what: "hidden" | "locked") => {
    const { keys: every, frames: held } = layersSelected();
    const keys = every.filter((key) => !isFlowScreen(key));
    if (viewOnly || (!keys.length && !held.length)) return;
    setShapes((now) => now.map((one) => (held.includes(one.id) ? { ...one, [what]: !one[what] } : one)));
    setPieces((now) => now.map((piece) => (keys.includes(copyKey("stage", piece.id)) ? { ...piece, [what]: !piece[what] } : piece)));
  };
  // What is drawn later is on top: to the front is to the end of its list, to the back the start of it.
  const reorderSelected = (front: boolean) => {
    const { keys: every, frames: held } = layersSelected();
    const keys = every.filter((key) => !isFlowScreen(key));
    if (viewOnly || (!keys.length && !held.length)) return;
    const order = <T,>(list: T[], moving: (item: T) => boolean) => [...(front ? list.filter((one) => !moving(one)) : list.filter(moving)), ...(front ? list.filter(moving) : list.filter((one) => !moving(one)))];
    if (held.length) setShapes((now) => order(now, (one) => held.includes(one.id)));
    if (keys.length) setPieces((now) => order(now, (piece) => keys.includes(copyKey("stage", piece.id))));
  };
  // Takes the layout off a frame that has one: what is in it stays where it is drawn.
  const removeLayout = () => {
    const { frames: held } = layersSelected();
    if (viewOnly || !held.length) return;
    setShapes((now) => now.map((one) => (held.includes(one.id) && one.layout ? { ...one, layout: undefined } : one)));
    setSettle((value) => value + 1);
  };
  const deleteSelected = () => {
    const { keys: all, frames: every } = layersSelected();
    const keys = all.filter((key) => !isFlowScreen(key));
    // A flow's section is taken off in the viewer, with its screens.
    const held = every.filter((id) => !isFlow(shapes.find((one) => one.id === id)));
    if (viewOnly || (!keys.length && !held.length)) return;
    deleteGroupNowRef.current({ copies: keys, frames: held });
    setSelected(null);
    setShape(null);
  };
  const wrapNow = useRef(wrap);
  const unwrapNow = useRef(unwrap);
  const detachNow = useRef<() => void>(() => {});
  const autoLayoutNow = useRef(autoLayout);
  const actsNow = useRef({ flipSelected, reorderSelected });
  useArrangeKeys({ actsNow, autoLayout, autoLayoutNow, box: boxRef, detachInstance, detachNow, flipSelected, reorderSelected, selectedNow: selectedNowRef, unwrap, unwrapNow, wrap, wrapNow });
  return { autoLayout, changedInstance, deleteSelected, flipSelected, forkPiece, instances, layersSelected, removeLayout, reorderSelected, resetInstances, ungroupable, unwrap, wrap };
}
