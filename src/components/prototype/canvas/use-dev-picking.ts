import { useState, useRef, useEffect, useMemo } from "react";
import { Box, isMaster, componentRoots } from "./helpers";
import { handoffSourceAt } from "../frame-page";
import { Spot } from "@/lib/anchor";
import { SCREEN_SCALE } from "./constants";
import { CanvasFrame } from "@/lib/canvas-saved";
import { Rect, measure } from "@/lib/canvas-geometry";
import { publishZoom } from "@/lib/canvas-zoom";
import { useVersionFile } from "@/lib/version-files";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { CommentsUi } from "@/components/prototype/comment-parts";
import type { Device } from "@/lib/phone";
import type { SourceEl } from "@/lib/handoff-clip";
import type { Selection } from "@/lib/handoff-selection";
import type { FramePage } from "@/components/prototype/frame-page";
import type { Part } from "@/lib/edit-part";
import type { DragMove } from "@/lib/drag-move";
import type { Piece } from "@/lib/canvas-saved";
import type { Placed } from "@/lib/flow";
import { trace } from "@/lib/trace";

/** Pointing at what is in a screen: what the pointer is over, entering a fork, measuring with Alt, the open comment, and the one-app page's screens. */
export function useDevPicking({ alt, altNow: altNowRef, at, base, camera, comments, copies, copiesChosen, copyOf, cursor, found, frames: framesRef, framing, heightOf, inspect, interact, isComponentPiece, openInteract, origin, pageFor, parentOf, picked, pickedOn, pickingNow: pickingNowRef, pieceByKey, pinOn, placed, placing, pointIn, selected, selecting, setPickedOn, setTapping, shape, shapes, toScreen, widthOf, writeOn, zoomControls: zoomControlsRef }: {
  alt: boolean;
  altNow: React.RefObject<boolean>;
  at: (id: string) => { x: number; y: number; };
  base: string;
  camera: CanvasCamera;
  comments: CommentsUi | undefined;
  copies: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }[];
  copiesChosen: boolean;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  cursor: { x: number; y: number; } | null;
  found: { key: string; id: string; copyId: string; spot: Spot; }[];
  frames: React.RefObject<Map<string, HTMLIFrameElement>>;
  framing: boolean;
  heightOf: (id: string) => number;
  inspect: { elements: SourceEl[]; onSelect: (selection: Selection | null) => void; selection: Selection | null; } | undefined;
  interact: { id: string; open: boolean; } | null;
  isComponentPiece: (id: string) => boolean;
  openInteract: (id: string) => void;
  origin: { left: number; top: number; };
  pageFor: (id: string) => FramePage | null;
  parentOf: (id: string) => string | undefined;
  picked: { copyId: string; part: Part; } | null;
  pickedOn: { selector: string; copyId: string; } | null;
  pickingNow: React.RefObject<{ target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined>;
  pieceByKey: (key: string) => Piece | undefined;
  pinOn: { id: string; copyId: string; } | null;
  placed: Map<string, Placed>;
  placing: boolean;
  pointIn: (clientX: number, clientY: number) => { copy: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }; frame: HTMLIFrameElement | null; page: FramePage; x: number; y: number; } | null;
  selected: string | null;
  selecting: boolean;
  setPickedOn: React.Dispatch<React.SetStateAction<{ selector: string; copyId: string; } | null>>;
  setTapping: React.Dispatch<React.SetStateAction<string | null>>;
  shape: string | null;
  shapes: CanvasFrame[];
  toScreen: (x: number, y: number) => { x: number; y: number; };
  widthOf: (id: string) => number;
  writeOn: boolean;
  zoomControls: React.RefObject<{ zoomIn: () => void; zoomOut: () => void; reset: () => void; fit: () => void; }>;
}) {
  // While placing, the element a click would pin to is outlined under the pointer, in its screen's own pixels so it
  // stays on it as the canvas moves. Asked for at most once a frame; a late answer is shown and the pointer's new place asked for.
  const [aimed, setTarget] = useState<{ copyId: string; box: Box } | null>(null);
  const target = aimed && copyOf.has(aimed.copyId) ? aimed : null;
  const pointer = useRef<{ x: number; y: number } | null>(null);
  const asking = useRef(0);
  /** When the canvas was last scrolled: a pointer that hasn't moved but has screens sliding under it isn't asked what is beneath it. */
  const wheeledAt = useRef(0);
  // ⌘ held: reach the element at the very bottom, not the top-level group (as in Figma).
  const reaching = useRef(false);
  // A text or an image put on the canvas is one thing: pointing at or tapping it is the layer, never the element it happens to be drawn with.
  // A component put on the canvas is one thing too, until it is entered (a double tap) to reach what it is made of.
  const [entered, setEntered] = useState<string | null>(null);
  const enteredNow = useRef<string | null>(null);
  useEffect(() => {
    if (entered && selected !== entered && !picked) {
      const frame = requestAnimationFrame(() => {
        enteredNow.current = null;
        setEntered(null);
      });
      return () => cancelAnimationFrame(frame);
    }
    return undefined;
  });
  const pieceComponent = (id: string) => {
    const piece = pieceByKey(id);
    return piece && !piece.kind && !isMaster(piece) ? [piece.component ?? piece.label] : undefined;
  };
  // A text, an image or a component put on the canvas is one thing: an instance, selected whole (its width and height handles, its props, its place in the layers),
  // and moved, resized and changed on its own, whatever else of the same component is on the canvas. Its inside is reached by entering it (a double tap) or with ⌘ held (`deep`).
  // A fork is the same: a tap selects it whole, and a double tap goes in one layer (to its top element); then a double tap goes in again, as with groups.
  const isLayer = (id: string, deep = false) => {
    const piece = pieceByKey(id);
    // A fork with an element picked in it is entered, however that came about (a layer chosen, not a double tap): hovering and tapping reach its other elements.
    const inside = isMaster(piece) && picked?.copyId === id;
    return !!piece && piece.kind !== "state" && (!!piece.kind || (enteredNow.current !== id && !deep && !inside));
  };
  // Goes into a fork one layer: its top element (what its own layers begin with) is picked, and what is pressed inside it is picked from here on.
  const enterFork = async (id: string) => {
    const page = pageFor(id);
    const began = performance.now();
    const top = "[data-stage] > :first-child";
    // A copy answers at once: not waiting a turn keeps the selecting and the picking in one render (no frame with the component selected whole in between).
    const now = page?.partNow?.(top);
    const part = now !== undefined ? now : await page?.partOf(top);
    trace("enterFork partOf", { id, ms: Math.round(performance.now() - began), found: !!part });
    if (!page || !part) return;
    const frame = framesRef.current.get(id) ?? null;
    enteredNow.current = id;
    setEntered(id);
    setPickedOn({ selector: part.selector, copyId: id });
    pickingNowRef.current?.onPick(frame, part, frame ? null : page.scope);
  };
  const pickHolding = async (id: string, picking: Promise<void>) => {
    // Nothing is found under a tap on a fork that is selected whole: there is nothing to hold the panel back for.
    if (!isMaster(pieceByKey(id)) || isLayer(id)) return picking;
    setTapping(id);
    await picking.finally(() => setTapping(null));
  };
  const point = (at: { x: number; y: number } | null, deep = false) => {
    pointer.current = at;
    reaching.current = deep;
    if (!at) {
      cancelAnimationFrame(asking.current);
      asking.current = 0;
      setTarget(null);
      return;
    }
    if (asking.current) return;
    asking.current = requestAnimationFrame(() => {
      asking.current = 0;
      if (performance.now() - wheeledAt.current < 150) return;
      const now = pointer.current;
      const found = now && pointIn(now.x, now.y);
      if (!found || isLayer(found.copy.id, reaching.current)) return setTarget(null);
      // Components are told by where the handoff found them, as a page's React tree can't say for the ones the server draws.
      const wholes = inspect ? componentRoots(inspect.elements) : [];
      // Placing a comment pins to the deepest element, and handoff picks by section, so both reach all the way in; only editing starts at the group.
      const deep = reaching.current || placing || !!inspect || altNowRef.current || writeOn;
      void Promise.all([found.page.boxAt(found.x, found.y, { deep, groups: !placing, from: picked && !deep && picked.copyId === found.copy.id ? { selector: picked.part.selector } : undefined }), wholes.length && found.frame ? handoffSourceAt(found.frame, found.x, found.y, wholes) : null]).then(([box, whole]) => {
        // Gone from the canvas meanwhile. Otherwise it is shown even if the pointer has moved on (a page on another address answers a moment later, and dropping every late answer would leave the outline behind until the pointer stopped), and asked again.
        if (!pointer.current) return;
        const master = pieceByKey(found.copy.id);
        const shown = whole ? { ...whole.box, component: true } : box && isComponentPiece(found.copy.id) ? { ...box, component: true } : box ?? (isMaster(master) ? { left: 0, top: 0, width: master!.width, height: master!.height } : null);
        setTarget(shown ? { copyId: found.copy.id, box: shown } : null);
        if (pointer.current !== now) repoint.current(pointer.current, reaching.current);
      });
    });
  };
  useEffect(() => () => cancelAnimationFrame(asking.current), []);
  // Pressing or letting go of ⌘ with the pointer still re-picks under it. Kept current by an effect, as `point` closes over the view.
  const repoint = useRef(point);
  useEffect(() => {
    repoint.current = point;
  });
  // A new selection changes what the pointer's outline means (it was read against the one before): it is asked again.
  useEffect(() => {
    if (pointer.current) repoint.current(pointer.current, reaching.current);
  }, [pickedOn]);
  useEffect(() => {
    if (!selecting || placing) return;
    const change = (event: KeyboardEvent | FocusEvent) => {
      if (event instanceof KeyboardEvent && event.key !== "Meta" && event.key !== "Control" && event.key !== "Alt") return;
      if (pointer.current) repoint.current(pointer.current, event instanceof KeyboardEvent && event.type === "keydown");
    };
    window.addEventListener("keydown", change);
    window.addEventListener("keyup", change);
    window.addEventListener("blur", change);
    return () => {
      window.removeEventListener("keydown", change);
      window.removeEventListener("keyup", change);
      window.removeEventListener("blur", change);
    };
  }, [selecting, placing]);
  if (!placing && !selecting && aimed) setTarget(null);
  // Where a spot inside a screen is, on the canvas as it is now and in the window.
  const onCanvas = (copyId: string, spot: Spot) => toScreen(at(copyId).x + spot.x * SCREEN_SCALE, at(copyId).y + spot.y * SCREEN_SCALE);
  const inWindow = (point: { x: number; y: number }) => ({ left: origin.left + point.x, top: origin.top + point.y });
  const openComment = comments?.list.find((item) => item.id === comments.focus?.id);
  const openAt = found.find((item) => item.id === openComment?.id && pinOn?.id === item.id && pinOn.copyId === item.copyId) ?? found.find((item) => item.id === openComment?.id);
  const draftAt = found.find((item) => item.key === "draft");
  // A comment is placed on a copy, from where its elements are (`anchorAt` on a copy page). Only the handoff's inspector reads the running page, and wakes the one screen it is used on.
  // What Alt shows: from what is selected (an element picked inside a screen, else a screen, else a frame) to what the pointer is over (an element in a
  // screen, else a screen or a frame). Over nothing, or over the selection itself, it is the room round the selection inside its parent: the frame it is
  // in, or for an element its screen. All in the canvas's own units; the labels are in pixels of the design.
  const measuredNow = () => {
    if (!alt || !cursor) return null;
    const frameRect = (one: CanvasFrame): Rect => ({ id: `frame:${one.id}`, x: one.x, y: one.y, width: one.width, height: one.height });
    const screenRect = (id: string): Rect => ({ id, ...at(id), width: widthOf(id), height: heightOf(id) });
    const inScreen = (id: string, within: Box): Rect => {
      const spot = at(id);
      return { id: `part:${id}`, x: spot.x + within.left * SCREEN_SCALE, y: spot.y + within.top * SCREEN_SCALE, width: within.width * SCREEN_SCALE, height: within.height * SCREEN_SCALE };
    };
    let from: Rect | null = null;
    let parent: Rect | null = null;
    if (picked) {
      from = inScreen(picked.copyId, picked.part.box);
      parent = screenRect(picked.copyId);
    } else if (selected && copyOf.has(selected)) {
      from = screenRect(selected);
      const owner = shapes.find((one) => one.id === parentOf(selected));
      parent = owner ? frameRect(owner) : null;
    } else if (shape) {
      const one = shapes.find((item) => item.id === shape);
      from = one ? frameRect(one) : null;
    }
    if (!from) return null;
    const over = (rect: Rect) => cursor.x >= rect.x && cursor.x <= rect.x + rect.width && cursor.y >= rect.y && cursor.y <= rect.y + rect.height;
    let to: Rect | null = null;
    if (target && over(screenRect(target.copyId))) to = inScreen(target.copyId, target.box);
    else to = [...copies].reverse().map((copy) => screenRect(copy.id)).find(over) ?? [...shapes].reverse().map(frameRect).find(over) ?? null;
    const itself = !!to && [to.x - from.x, to.y - from.y, to.width - from.width, to.height - from.height].every((n) => Math.abs(n) < 0.5);
    const pointed = to && !itself ? to : null;
    const against = pointed ?? parent;
    return against ? { pointed, spans: measure(from, against) } : null;
  };
  // The screen the play button opens: the one selected, or the one an element selected is in (nothing else going on).
  const interactTarget = picked?.copyId ?? selected;
  const interactWith = interactTarget && placed.has(interactTarget) && !placing && !interact && !framing ? interactTarget : null;
  // Zoom and play are offered to the bar above the canvas; play opens whatever is current when it is pressed.
  const playNow = useRef<() => void>(() => {});
  useEffect(() => {
    playNow.current = () => interactWith && openInteract(interactWith);
  });
  const canPlay = !!interactWith;
  useEffect(() => {
    // Told again only when the zoom changed: a pan leaves it as it was, and the menu that reads it isn't drawn again for nothing.
    let told = 0;
    const publish = () => {
      if (camera.target.scale === told) return;
      told = camera.target.scale;
      publishZoom({ scale: camera.target.scale * SCREEN_SCALE, zoomIn: () => zoomControlsRef.current.zoomIn(), zoomOut: () => zoomControlsRef.current.zoomOut(), reset: () => zoomControlsRef.current.reset(), fit: () => zoomControlsRef.current.fit(), play: canPlay ? () => playNow.current() : null });
    };
    publish();
    return camera.subscribeFrame(publish);
  }, [camera, canPlay, zoomControlsRef]);
  // Pins and notes already there are placed on copies as well, from where the element they name is in the copy.
  const asCopies = copiesChosen;
  // A working copy's screens are made by ONE running app (the prototype's own /screens page, out of sight) instead of an app each: it reads each screen into a
  // copy, and is let go of when they are all in. The screens are drawn from the copies, as everywhere else on the canvas.
  // A prototype says it has the page (`"screensPage": true` in its studio.json), for a working copy and a pushed version alike: a pushed one is a static
  // export, its /screens page a file of its own. Nothing is loaded for its screens until its studio.json has been read, so none starts down the slower way first.
  const working = base.endsWith("/v0-0");
  const studioText = useVersionFile(base, "studio.json");
  const screensPage = useMemo(() => {
    try {
      return (JSON.parse(studioText ?? "null") as { screensPage?: unknown } | null)?.screensPage === true;
    } catch {
      return false;
    }
  }, [studioText]);
  const oneApp = screensPage;
  // Known once its studio.json has been read: until then no screen starts loading, in case it is to come from the one app.
  const probed = studioText !== undefined;
  // Where the one app is: a working copy's dev server, reached through the studio (`go`), or the pushed version's own file.
  const snapshotScript = `${typeof window === "undefined" ? "" : window.location.origin}/studio-snapshot.js`;
  const screensAddress = working ? `${base}?go=${encodeURIComponent(`/screens?studio&snapshot=${snapshotScript}`)}` : `${base.replace(/\/$/, "")}/screens?studio&snapshot=${encodeURIComponent(snapshotScript)}`;
  // Where a copy's fonts are asked for: a dev server's through the studio, which says they may be used; a pushed version's are on the studio's own address already.
  const screensTo = (origin: string) => (working ? base.replace(/\/$/, "") : origin);
  return { asCopies, draftAt, enterFork, enteredNow, inWindow, isLayer, measuredNow, onCanvas, oneApp, openAt, openComment, pickHolding, pieceComponent, point, probed, screensAddress, screensTo, setTarget, target, wheeledAt };
}
