"use client";

import { CameraLayer } from "./camera-layer";
import { StickyNote } from "../sticky-note";
import { backgroundOf } from "./helpers";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { CanvasFrame } from "@/lib/canvas-saved";
import type { HoverStore } from "@/lib/hover-store";

/** The sticky notes, drawn at the pixels they take so their words stay sharp at every zoom. */
export function StickiesLayer({ bunch, camera, dropInto, editingSticky, frameDown, frameMove, frameState, frameUp, hover, mine, openMenu, popping, setEditingSticky, setHoverShape, setShapes, shape, shapes, size, stickies, toScreen, updateFrame, view, viewOnly }: {
  bunch: { copies: string[]; frames: string[]; };
  camera: CanvasCamera;
  dropInto: string | null;
  editingSticky: string | null;
  frameDown: (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => void;
  frameMove: (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => void;
  frameState: (id: string | undefined, what: "hidden" | "locked") => boolean;
  frameUp: () => void;
  hover: HoverStore;
  mine: ReadonlySet<string>;
  openMenu: (event: React.MouseEvent<Element, MouseEvent>, on: { copy?: string | undefined; frame?: string | undefined; }) => void;
  popping: string | null;
  setEditingSticky: React.Dispatch<React.SetStateAction<string | null>>;
  setHoverShape: (next: string | ((now: string | null) => string | null) | null) => void;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shape: string | null;
  shapes: CanvasFrame[];
  size: { width: number; height: number; } | null;
  stickies: boolean;
  toScreen: (x: number, y: number) => { x: number; y: number; };
  updateFrame: (id: string, patch: Partial<CanvasFrame>) => void;
  view: { readonly x: number; readonly y: number; readonly scale: number; };
  viewOnly: boolean;
}) {
  return (
    <>
      <CameraLayer idle={!size || !shapes.some((one) => one.shape === "sticky")} camera={camera} render={() => size ? (
        <div className="pointer-events-none absolute inset-0">
          {shapes
            .filter((one) => one.shape === "sticky" && !frameState(one.id, "hidden"))
            .map((one) => (
              <StickyNote
                key={one.id}
                note={one}
                scale={view.scale}
                corner={toScreen(one.x, one.y)}
                background={backgroundOf(one)}
                outline={dropInto === one.id ? "3px solid var(--selection)" : shape === one.id || bunch.frames.includes(one.id) ? "2px solid var(--selection)" : undefined}
                hover={hover}
                transition={popping === one.id ? "width var(--dur-fast) var(--curve-spatial)" : undefined}
                locked={(viewOnly && !(stickies && mine.has(one.id))) || frameState(one.id, "locked")}
                editing={editingSticky === one.id}
                handlers={{
                  onPointerDown: (event) => frameDown(event, one),
                  onContextMenu: (event) => openMenu(event, { frame: one.id }),
                  onPointerMove: (event) => frameMove(event, one),
                  onPointerUp: frameUp,
                  onPointerEnter: () => setHoverShape(one.id),
                  onPointerLeave: () => setHoverShape((now) => (now === one.id ? null : now)),
                }}
                onEdit={() => setEditingSticky(one.id)}
                onCommit={(text) => {
                  setEditingSticky(null);
                  if (text !== (one.text ?? "")) updateFrame(one.id, { text });
                }}
                // Its height is whatever its words need (never less than its base): kept as it is measured, with no step of its own in the undo.
                onFit={(height) => setShapes((all) => all.map((item) => (item.id === one.id && Math.abs(item.height - height) > 1 ? { ...item, height } : item)))}
              />
            ))}
        </div>
      ) : null} />
    </>
  );
}
