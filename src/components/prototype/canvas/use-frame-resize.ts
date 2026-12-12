import { useState } from "react";
import { Area, directOf, isMaster } from "./helpers";
import { MIN_SIZE, SCREEN_SCALE, STICKY_POP, STICKY_WIDE, RESIZE_SNAP_PX, whole, LABEL_HEIGHT, flowSectionHeight } from "./constants";
import { copyKey } from "@/lib/flow";
import { snapResize } from "@/lib/canvas-geometry";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { Device } from "@/lib/phone";
import type { FramePage } from "@/components/prototype/frame-page";
import type { Rect, Guide } from "@/lib/canvas-geometry";
import type { CanvasFrame, Piece, Offsets } from "@/lib/canvas-saved";
import type { Placed } from "@/lib/flow";

/** Resizing from a selection's handles, as in Figma, and fitting text, components and frames to what is in them. */
export function useFrameResize({ at, camera, clearGuides, cloud, copyOf, copyPages: copyPagesRef, everythingBut, frames: framesRef, framesByParent, heightOf, pieceByKey, pieces, placed, refit: refitRef, resizeFrom: resizeFromRef, setGuides, setOffsets, setPieces, setShapes, shapes, textEls: textElsRef, view, widthOf }: {
  at: (id: string) => { x: number; y: number; };
  camera: CanvasCamera;
  clearGuides: () => void;
  cloud: { slug: string; version: string; } | undefined;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  copyPages: React.RefObject<Map<string, FramePage>>;
  everythingBut: (skip: ReadonlySet<string>) => Rect[];
  frames: React.RefObject<Map<string, HTMLIFrameElement>>;
  framesByParent: Map<string, CanvasFrame[]>;
  heightOf: (id: string) => number;
  pieceByKey: (key: string) => Piece | undefined;
  pieces: Piece[];
  placed: Map<string, Placed>;
  refit: React.RefObject<(list: Piece[]) => void>;
  resizeFrom: React.RefObject<{ id: string; image: boolean; handle: [number, number]; px: number; py: number; start: Area; base: number; } | null>;
  setGuides: React.Dispatch<React.SetStateAction<Guide[]>>;
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shapes: CanvasFrame[];
  textEls: React.RefObject<Map<string, HTMLElement>>;
  view: { readonly x: number; readonly y: number; readonly scale: number; };
  widthOf: (id: string) => number;
}) {
  const [resizeDraft, setResizeDraft] = useState<Area | null>(null);
  // The sticky note being pulled wide or square: its width goes over a moment, so the change is seen as a pop.
  const [popping, setPopping] = useState<string | null>(null);
  const areaOf = (start: Area, [hx, hy]: [number, number], dx: number, dy: number, keep: boolean, centre: boolean): Area => {
    const grow = centre ? 2 : 1;
    let width = start.width + (hx === 1 ? dx : hx === 0 ? -dx : 0) * grow;
    let height = start.height + (hy === 1 ? dy : hy === 0 ? -dy : 0) * grow;
    if (keep && hx !== 0.5 && hy !== 0.5) {
      const by = Math.max(width / start.width, height / start.height);
      width = start.width * by;
      height = start.height * by;
    }
    width = Math.max(MIN_SIZE, width);
    height = Math.max(MIN_SIZE, height);
    const x = centre ? start.x + (start.width - width) / 2 : hx === 0 ? start.x + start.width - width : start.x;
    const y = centre ? start.y + (start.height - height) / 2 : hy === 0 ? start.y + start.height - height : start.y;
    return { x, y, width, height };
  };
  const startResize = (event: React.PointerEvent<HTMLElement>, id: string, image: boolean, handle: [number, number], start: Area) => {
    event.stopPropagation();
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    resizeFromRef.current = { id, image, handle, px: event.clientX, py: event.clientY, start, base: shapes.find((one) => one.id === id)?.base ?? Math.min(start.width, start.height) };
  };
  // A text's width is put on the words where they are drawn, so they reflow as it is dragged, with nothing loaded again (the width is not part of the layer's address).
  // Its height follows the lines, read back from there.
  const fitText = (id: string, width?: number) => {
    const layer = (textElsRef.current.get(id) ?? copyPagesRef.current.get(id)?.scope?.querySelector("#layer") ?? framesRef.current.get(id)?.contentDocument?.getElementById("layer")) as HTMLElement | null | undefined;
    const wide = width ?? Number(pieceByKey(id)?.props.w);
    if (!layer || !wide) return;
    layer.style.width = `${wide}px`;
    layer.style.maxWidth = "none";
    layer.style.whiteSpace = "pre-wrap";
    const height = Math.ceil(layer.offsetHeight);
    if (height) setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id && piece.height !== height ? { ...piece, height } : piece)));
  };
  // A component's size is put on its outermost element where it is drawn, as a text's width is on its words: it reflows as it is dragged, nothing loads again, and the box
  // round it then takes the size it really came to (a component can refuse to be smaller than what it holds).
  const fitComponent = (id: string, width?: number, height?: number) => {
    const piece = pieceByKey(id);
    // Drawn directly: its fixed sizes are what it is drawn with, and it reports the size it turns out to be (see `ComponentBox`).
    if (directOf(piece, cloud?.slug)) return;
    const stage = (copyPagesRef.current.get(id)?.scope?.querySelector("[data-stage]") ?? framesRef.current.get(id)?.contentDocument?.querySelector("[data-stage]")) as HTMLElement | null | undefined;
    const root = stage?.firstElementChild as HTMLElement | null | undefined;
    const [w, h] = [width ?? piece?.fixedWidth, height ?? piece?.fixedHeight];
    if (piece && (!stage || !root)) {
      // A copy drawn from its project's own dev server is on another address, which can't be reached into: the page is told the size (`studio:stage-fit`) and the layer is that size here.
      const across = framesRef.current.get(id);
      if (across?.contentWindow) {
        across.contentWindow.postMessage({ type: "studio:stage-fit", width: w ?? 0, height: h ?? 0 }, "*");
        if (w || h) setPieces((all) => all.map((one) => (copyKey("stage", one.id) === id && ((w && one.width !== w) || (h && one.height !== h)) ? { ...one, ...(w ? { width: w } : {}), ...(h ? { height: h } : {}) } : one)));
      }
      return;
    }
    if (!stage || !root || !piece) return;
    // A component made on the canvas is its frame: its size is the frame's, in its code (fixed, hug or fill), never one the canvas puts over it. One given before is let go of.
    if (isMaster(piece) && stage.hasAttribute("data-studio-page")) {
      for (const side of ["width", "height", "maxWidth", "boxSizing"] as const) root.style[side] = "";
      if (piece.fixedWidth || piece.fixedHeight) setPieces((all) => all.map((one) => (one.id === piece.id ? { ...one, fixedWidth: undefined, fixedHeight: undefined } : one)));
      return;
    }
    root.style.width = w ? `${w}px` : "";
    root.style.height = h ? `${h}px` : "";
    root.style.maxWidth = w ? "none" : "";
    root.style.boxSizing = w || h ? "border-box" : "";
    // A side that was just given a size is that size: reading it back off the page would give the frame's old width (a header fills whatever it is in), and put it back.
    const [seenW, seenH] = [w ? w : Math.ceil(stage.offsetWidth), h ? h : Math.ceil(stage.offsetHeight)];
    if (seenW && seenH) setPieces((all) => all.map((one) => (copyKey("stage", one.id) === id && (one.width !== seenW || one.height !== seenH) ? { ...one, width: seenW, height: seenH } : one)));
  };
  // After an undo or a redo each component has the size it was given put on it again, or taken off: what was put on its page directly is not state, so restoring state alone leaves it.
  // eslint-disable-next-line react-hooks/refs -- the latest fit, kept each render and read only after an undo
  refitRef.current = (list) =>
    requestAnimationFrame(() => {
      for (const piece of list) if (!piece.kind) fitComponent(copyKey("stage", piece.id), piece.fixedWidth ?? 0, piece.fixedHeight ?? 0);
    });
  // What a placed piece was given for a size is put on it again when its page comes or loads again.
  // A component drawn directly is as big as it comes out (or as it was given): the size it reports is the size of its layer.
  const measureDirect = (id: string, width: number, height: number) => {
    if (!width || !height) return;
    setPieces((all) => all.map((one) => (copyKey("stage", one.id) === id && (one.width !== width || one.height !== height) ? { ...one, width, height } : one)));
  };
  // A text with no width of its own is as big as its words come to, and is measured again whenever how they are set changes (the line height, the size, the style): the layer follows.
  const fitHug = (id: string) => {
    const layer = textElsRef.current.get(id);
    if (!layer) return;
    layer.style.width = "";
    layer.style.whiteSpace = "pre";
    layer.style.maxWidth = "none";
    const [width, height] = [Math.ceil(layer.offsetWidth), Math.ceil(layer.offsetHeight)];
    if (!width || !height) return;
    setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id && (piece.width !== width || piece.height !== height) ? { ...piece, width, height } : piece)));
  };
  // The words are first measured in whatever face is there before the page's own has loaded (narrower), and what that came to is kept: when fonts finish loading every text that
  // hugs its words is measured again, and a width that was only the fallback is put right.
  const refitHugs = () => {
    for (const piece of pieces) if (piece.kind === "text") (piece.props.w ? fitText : fitHug)(copyKey("stage", piece.id));
  };
  const applyFixed = (id: string) => {
    const piece = pieceByKey(id);
    if (piece?.kind === "text") {
      if (piece.props.w) fitText(id);
      else fitHug(id);
    } else if (piece && !piece.kind && (piece.fixedWidth || piece.fixedHeight)) fitComponent(id);
  };
  // Twice on a handle: that side goes back to hugging what the component holds.
  const hugComponent = (id: string, [hx, hy]: [number, number]) => {
    setPieces((all) => all.map((one) => (copyKey("stage", one.id) === id ? { ...one, ...(hx !== 0.5 ? { fixedWidth: undefined } : {}), ...(hy !== 0.5 ? { fixedHeight: undefined } : {}) } : one)));
    requestAnimationFrame(() => fitComponent(id, hx !== 0.5 ? 0 : undefined, hy !== 0.5 ? 0 : undefined));
  };
  // A text with no width of its own: as wide as its words, as tall as its lines.
  const fitWords = (id: string) => {
    const layer = (textElsRef.current.get(id) ?? copyPagesRef.current.get(id)?.scope?.querySelector("#layer") ?? framesRef.current.get(id)?.contentDocument?.getElementById("layer")) as HTMLElement | null | undefined;
    if (!layer) return;
    layer.style.width = "";
    layer.style.whiteSpace = "pre";
    layer.style.maxWidth = "none";
    const [width, height] = [Math.ceil(layer.offsetWidth), Math.ceil(layer.offsetHeight)];
    if (!width || !height) return;
    setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, width, height, sizing: { ...piece.sizing, width: undefined }, props: Object.fromEntries(Object.entries(piece.props).filter(([key]) => key !== "w")) } : piece)));
  };
  // A frame drawn tight round what is in it, in the way of the handle (with its layout's padding kept): width, height or both. Its contents stay where they are.
  const fitFrame = (id: string, [hx, hy]: [number, number]) => {
    const frame = shapes.find((one) => one.id === id);
    if (!frame) return;
    const boxes = [
      ...pieces.filter((piece) => piece.parent === id && !piece.absolute && !piece.hidden && copyOf.has(copyKey("stage", piece.id))).map((piece) => {
        const key = copyKey("stage", piece.id);
        const spot = at(key);
        return { x: spot.x, y: spot.y, width: widthOf(key), height: heightOf(key) };
      }),
      ...shapes.filter((one) => one.parent === id && !one.absolute && !one.hidden),
    ];
    if (!boxes.length) return;
    const [padX, padY] = [(frame.layout?.paddingX ?? frame.layout?.padding ?? 0) * SCREEN_SCALE, (frame.layout?.paddingY ?? frame.layout?.padding ?? 0) * SCREEN_SCALE];
    const left = Math.min(...boxes.map((box) => box.x)) - padX;
    const top = Math.min(...boxes.map((box) => box.y)) - padY;
    const right = Math.max(...boxes.map((box) => box.x + box.width)) + padX;
    const bottom = Math.max(...boxes.map((box) => box.y + box.height)) + padY;
    // And it keeps hugging: that side is set to follow what is in it from now on.
    setShapes((all) => all.map((one) => (one.id !== id ? one : { ...one, ...(hx !== 0.5 ? { x: left, width: right - left } : {}), ...(hy !== 0.5 ? { y: top, height: bottom - top } : {}), sizing: { ...one.sizing, ...(hx !== 0.5 ? { width: "hug" as const } : {}), ...(hy !== 0.5 ? { height: "hug" as const } : {}) } })));
  };
  const moveResize = (event: React.PointerEvent<HTMLElement>) => {
    const now = resizeFromRef.current;
    if (!now) return;
    // A sticky note has two shapes, square and wide. Pulled from its right edge it goes from one to the other as the pull passes the middle of the way, at once;
    // pulled from a corner it is scaled as a whole (its words with it), keeping the shape it has.
    const sticky = !now.image && shapes.find((one) => one.id === now.id)?.shape === "sticky";
    if (sticky && now.handle[0] === 1 && now.handle[1] === 0.5) {
      const reach = now.start.width + (event.clientX - now.px) / view.scale;
      const width = now.base * (reach > now.base * STICKY_POP ? STICKY_WIDE : 1);
      clearGuides();
      setPopping(now.id);
      setShapes((all) => all.map((one) => (one.id === now.id ? { ...one, width } : one)));
      return;
    }
    const keep = event.shiftKey || (sticky && now.handle[0] !== 0.5 && now.handle[1] !== 0.5);
    let area = areaOf(now.start, now.handle, (event.clientX - now.px) / view.scale, (event.clientY - now.py) / view.scale, keep, event.altKey);
    // The edges pulled line up with other things' edges and middles (the frame it is in too), as a moved layer does; ⌘ or Ctrl turns that off, and Alt (from the middle) keeps to its own.
    // With Shift held at a corner the proportions are kept: each pulled edge is tried on its own, the nearer one wins, and both sides follow it.
    if (!(event.metaKey || event.ctrlKey || event.altKey)) {
      const skip = now.image ? new Set([now.id]) : new Set([`frame:${now.id}`, ...childrenOf(now.id), ...framesIn(now.id).map((id) => `frame:${id}`)]);
      const targets = everythingBut(skip);
      const near = RESIZE_SNAP_PX / camera.target.scale;
      const [hx, hy] = now.handle;
      if (keep && hx !== 0.5 && hy !== 0.5) {
        const [alongX, alongY] = [snapResize({ id: now.id, ...area }, [hx, 0.5], targets, near).area, snapResize({ id: now.id, ...area }, [0.5, hy], targets, near).area];
        const [offX, offY] = [Math.abs(alongX.width - area.width), Math.abs(alongY.height - area.height)];
        const by = offX > 0 && (offY === 0 || offX <= offY) ? alongX.width / area.width : offY > 0 ? alongY.height / area.height : 1;
        if (by !== 1) {
          const [width, height] = [area.width * by, area.height * by];
          if (width >= MIN_SIZE && height >= MIN_SIZE) area = { x: hx === 0 ? now.start.x + now.start.width - width : now.start.x, y: hy === 0 ? now.start.y + now.start.height - height : now.start.y, width, height };
        }
        setGuides(snapResize({ id: now.id, ...area }, now.handle, targets, 0.01).guides);
      } else {
        const snapped = snapResize({ id: now.id, ...area }, now.handle, targets, near);
        if (snapped.area.width >= MIN_SIZE && snapped.area.height >= MIN_SIZE) area = { x: snapped.area.x, y: snapped.area.y, width: snapped.area.width, height: snapped.area.height };
        setGuides(snapped.guides);
      }
    } else clearGuides();
    area = { x: whole(area.x), y: whole(area.y), width: Math.max(whole(area.width), MIN_SIZE), height: Math.max(whole(area.height), MIN_SIZE) };
    if (now.image && pieceByKey(now.id) && !pieceByKey(now.id)!.kind) {
      const [width, height] = [Math.round(area.width / SCREEN_SCALE), Math.round(area.height / SCREEN_SCALE)];
      const spot = placed.get(now.id) ?? { x: 0, y: 0 };
      const [pullW, pullH] = [now.handle[0] !== 0.5, now.handle[1] !== 0.5];
      setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === now.id ? { ...piece, ...(pullW ? { fixedWidth: width, width } : {}), ...(pullH ? { fixedHeight: height, height } : {}), sizing: { ...piece.sizing, ...(pullW ? { width: undefined } : {}), ...(pullH ? { height: undefined } : {}) } } : piece)));
      setOffsets((all) => ({ ...all, [now.id]: { x: area.x - spot.x, y: area.y - LABEL_HEIGHT - spot.y } }));
      fitComponent(now.id, pullW ? width : undefined, pullH ? height : undefined);
      return;
    }
    if (now.image && pieceByKey(now.id)?.kind === "text") {
      const width = Math.round(area.width / SCREEN_SCALE);
      const spot = placed.get(now.id) ?? { x: 0, y: 0 };
      setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === now.id ? { ...piece, width, sizing: { ...piece.sizing, width: undefined }, props: { ...piece.props, w: width } } : piece)));
      setOffsets((all) => ({ ...all, [now.id]: { x: area.x - spot.x, y: all[now.id]?.y ?? 0 } }));
      fitText(now.id, width);
      return;
    }
    if (now.image) return setResizeDraft(area);
    // By hand now: the sides pulled are its own size from here on (a hugging frame stops hugging that side).
    const [hx, hy] = now.handle;
    setShapes((all) => all.map((one) => (one.id === now.id ? { ...one, ...area, ...(sticky ? { base: now.base * (area.width / now.start.width) } : {}), sizing: { ...one.sizing, ...(hx !== 0.5 ? { width: "fixed" as const } : {}), ...(hy !== 0.5 ? { height: "fixed" as const } : {}) } } : one)));
  };
  const endResize = () => {
    const now = resizeFromRef.current;
    resizeFromRef.current = null;
    clearGuides();
    setPopping(null);
    const area = resizeDraft;
    setResizeDraft(null);
    if (!now?.image || !area) return;
    const spot = placed.get(now.id) ?? { x: 0, y: 0 };
    const [width, height] = [Math.round(area.width / SCREEN_SCALE), Math.round(area.height / SCREEN_SCALE)];
    setOffsets((all) => ({ ...all, [now.id]: { x: area.x - spot.x, y: area.y - LABEL_HEIGHT - spot.y } }));
    // A text takes only its width (it wraps there, and is as tall as its words); an image its whole box.
    setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) !== now.id ? piece : piece.kind === "text" ? { ...piece, width, props: { ...piece.props, w: width } } : { ...piece, width, height, props: { ...piece.props, w: width, h: height } })));
    // A flow's screen pulled taller (or shorter) by its bottom edge: its section is as tall as its tallest screen.
    const owner = pieceByKey(now.id);
    if (owner?.kind === "state" && owner.parent) {
      const mine = pieces.filter((piece) => piece.parent === owner.parent && piece.kind === "state").map((piece) => ({ tall: piece.id === owner.id ? height * SCREEN_SCALE : heightOf(copyKey("stage", piece.id)), noted: !!piece.story }));
      setShapes((all) => all.map((one) => (one.id === owner.parent ? { ...one, height: flowSectionHeight(mine) } : one)));
    }
  };
  // A frame's changes, and what goes with it: what is in a frame moves with it, and goes with it.
  // The frames inside a frame, at any depth.
  const framesIn = (id: string): string[] => (framesByParent.get(id) ?? []).flatMap((one) => [one.id, ...framesIn(one.id)]);
  // What is in a frame, however deep: its own pieces and those of the frames in it.
  const childrenOf = (frameId: string) => {
    const within = new Set([frameId, ...framesIn(frameId)]);
    return pieces.filter((piece) => piece.parent && within.has(piece.parent)).map((piece) => copyKey("stage", piece.id));
  };
  return { applyFixed, childrenOf, endResize, fitComponent, fitFrame, fitText, fitWords, framesIn, hugComponent, measureDirect, moveResize, popping, refitHugs, resizeDraft, startResize };
}
