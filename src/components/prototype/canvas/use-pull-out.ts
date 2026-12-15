import { useState } from "react";
import { Part } from "@/lib/edit-part";
import { SCREEN_SCALE, LABEL_HEIGHT } from "./constants";
import { toLayers, settleLinks } from "@/lib/detach-instance";
import { copyKey } from "@/lib/flow";
import { Piece } from "@/lib/canvas-saved";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { CanvasDrag } from "./helpers";
import type { FramePage } from "@/components/prototype/frame-page";
import type { EditComponent } from "@/components/prototype/use-fork";
import type { DragMove } from "@/lib/drag-move";
import type { Device } from "@/lib/phone";
import type { Offsets, CanvasFrame } from "@/lib/canvas-saved";

/** Pulling an element out of a screen with Alt: finding it, its outline following the pointer, and the piece it is made into where it is let go. */
export function usePullOut({ camera, editComponent, frameAt, ghostAt: ghostAtRef, newId, picked, picking, pointIn, pullFind: pullFindRef, putDown, rand, setBunch, setOffsets, setPickedOn, setPieces, setSelected, setShape, setShapes, storeDataUrl, worldAt }: {
  camera: CanvasCamera;
  editComponent: EditComponent | null;
  frameAt: (x: number, y: number) => string | undefined;
  ghostAt: React.RefObject<{ x: number; y: number; grip: { x: number; y: number; }; } | null>;
  newId: () => string;
  picked: { copyId: string; part: Part; } | null;
  picking: { target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined;
  pointIn: (clientX: number, clientY: number) => { copy: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }; frame: HTMLIFrameElement | null; page: FramePage; x: number; y: number; } | null;
  pullFind: React.RefObject<Promise<{ part: Part | null; copyId: string; page?: FramePage | undefined; }> | null>;
  putDown: (piece: Piece, world: { x: number; y: number; }, centred: boolean) => string;
  rand: (prefix: string) => string;
  setBunch: React.Dispatch<React.SetStateAction<{ copies: string[]; frames: string[]; }>>;
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPickedOn: React.Dispatch<React.SetStateAction<{ selector: string; copyId: string; } | null>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  storeDataUrl: (data: string) => string;
  worldAt: (clientX: number, clientY: number) => { x: number; y: number; };
}) {
  const [pulling, setPulling] = useState<{ x: number; y: number; width: number; height: number; /** Where on it the pointer holds it, 0 to 1 across and down: what it grows round. */ grip: { x: number; y: number }; busy: boolean } | null>(null);
  const findPulled = async (copyId: string, clientX: number, clientY: number) => {
    const found = pointIn(clientX, clientY);
    if (!found || found.copy.id !== copyId) return { part: null, copyId };
    const inside = picked && picked.copyId === copyId ? picked.part.box : null;
    const chosen = inside && found.x >= inside.left && found.x <= inside.left + inside.width && found.y >= inside.top && found.y <= inside.top + inside.height ? picked!.part : null;
    return { part: chosen ?? (await found.page.partAt(found.x, found.y, false)), copyId, page: found.page };
  };
  /**
   * Let go of a pull, by default: the element is taken as it looks (see `readInstance`) and put on the canvas as layers of its own: a frame for each element, its words as
   * text, its pictures kept with the canvas. No code is written and nothing is forked, so it works for anything on the page, production's own parts too; it is a picture of
   * the element to work on here, not a link back to its code. The top left goes where the element was held (or the middle of it, where it was pasted).
   */
  const snapshotPulled = async (part: Part, page: FramePage | undefined, clientX: number, clientY: number) => {
    const held = ghostAtRef.current;
    const [width, height] = [Math.max(part.box.width, 8) * SCREEN_SCALE, Math.max(part.box.height, 8) * SCREEN_SCALE];
    const size = { width: width * camera.target.scale, height: height * camera.target.scale };
    setPulling({ x: held?.x ?? clientX - size.width / 2, y: held?.y ?? clientY - size.height / 2, ...size, grip: held?.grip ?? { x: 0.5, y: 0.5 }, busy: true });
    const read = page ? await page.snapshot(part.selector).catch(() => null) : null;
    setPulling(null);
    if (!read) return picking?.onRefuse?.("That part couldn't be read off the page. Restart the project's server if it is a live one, then try again.");
    const where = held ? worldAt(held.x, held.y) : worldAt(clientX - size.width / 2, clientY - size.height / 2);
    const name = part.tag === "svg" || !part.tag ? "Element" : part.tag.toLowerCase();
    const made = toLayers(settleLinks(read.tree), where, { scale: SCREEN_SCALE, parent: frameAt(where.x + width / 2, where.y + height / 2), name, id: rand, picture: storeDataUrl });
    setShapes((was) => [...was, ...made.frames]);
    setPieces((was) => [...was, ...made.pieces.map((one) => one.piece)]);
    setOffsets((was) => ({ ...was, ...Object.fromEntries(made.pieces.map((one) => [copyKey("stage", one.piece.id), { x: one.x, y: one.y - LABEL_HEIGHT }])) }));
    setBunch({ copies: [], frames: [] });
    // The element pulled out is no longer the one picked in its screen: left picked, the screen's own element panel shows over the new frame's.
    setPickedOn(null);
    setSelected(null);
    setShape(made.root);
  };
  /** Let go of a pull: the element is taken out (a moment, with the place it will be pulsing), and put down where the pointer is, as a fork. */
  const finishPull = async (clientX: number, clientY: number, fork = false) => {
    const found = await pullFindRef.current;
    pullFindRef.current = null;
    if (!found?.part) return;
    if (!fork) return void snapshotPulled(found.part, found.page, clientX, clientY);
    if (!editComponent) return;
    const part = found.part;
    // What the page has it as now: the component it is the top of, if it is, and the ones that drew it, each with what it was given.
    const captured = part && found.page ? await found.page.capture(part.selector) : null;
    if (!part || (!part.loc && !captured?.top && !captured?.markup)) {
      editComponent.problem("Restart the project's server, then try again: it tags its elements as it starts. (An element of production's own code can't be taken out: fork its component instead.)");
      return;
    }
    const [width, height] = [Math.max(Math.round(part.box.width), 48), Math.max(Math.round(part.box.height), 32)];
    // It pulses where it was let go, and the piece takes that place: the element's own top left, as it was held.
    const held = ghostAtRef.current;
    const size = { width: width * SCREEN_SCALE * camera.target.scale, height: height * SCREEN_SCALE * camera.target.scale };
    setPulling({ x: held?.x ?? clientX - size.width / 2, y: held?.y ?? clientY - size.height / 2, ...size, grip: held?.grip ?? { x: 0.5, y: 0.5 }, busy: true });
    // The top of a component the page uses is taken as that use: the one it is, where there are several.
    const made = await editComponent.extract({ loc: part.loc, top: captured?.top ?? undefined, owners: captured?.owners, markup: captured?.markup });
    setPulling(null);
    if (!made) return;
    const piece: Piece = { id: newId(), story: made.id, label: made.label, component: made.label, fork: made.label, ...(made.existing || made.shared ? { instance: true } : {}), props: {}, width, height };
    piece.dropped = { width, height };
    putDown(piece, held ? worldAt(held.x, held.y) : worldAt(clientX, clientY), !held);
  };
  /** Let go of an element being dragged among its siblings: the move it makes goes to the edits, or why it can't be made. */
  const endLift = async (lift: NonNullable<NonNullable<CanvasDrag | null>["lift"]>) => {
    const dropped = await lift.page.dragEnd();
    if (!dropped) return;
    if ("why" in dropped) picking?.onRefuse?.(dropped.why);
    else picking?.onMove?.(dropped);
  };
  return { endLift, findPulled, finishPull, pulling, setPulling };
}
