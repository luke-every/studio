import { useEffect } from "react";
import { CanvasShape } from "@/lib/canvas-saved";
import { isPiece } from "./helpers";
import { copyKey } from "@/lib/flow";
import type { Part } from "@/lib/edit-part";
import type { DragMove } from "@/lib/drag-move";
import type { Offsets, Piece } from "@/lib/canvas-saved";

/** The canvas's keys for its tools (V, T, F and ⇧S, R, O, L and ⇧L, S) and for the selection (Delete or Backspace, Enter). */
export function useToolKeys({ componentNow: componentNowRef, box: boxRef, bunchNow: bunchNowRef,deleteGroupNow: deleteGroupNowRef, deletePageNow: deletePageNowRef, framingKindNow: framingKindNowRef, pageNow: pageNowRef, pickingNow: pickingNowRef, removeFrameNow: removeFrameNowRef, selectedNow: selectedNowRef, setFraming, setFramingKind, setOffsets, setPenned, setPieces, setSelected, setShape, setShaping, setSketch, setTexting, shapeActs: shapeActsRef, shapeNow: shapeNowRef, shapingNow: shapingNowRef, stickyNow: stickyNowRef, viewOnly }: {
  /** Whether the piece is a component drawn from its own code (its top element picked is the component). */
  componentNow: React.RefObject<(key: string) => boolean>;
  box: React.RefObject<HTMLDivElement | null>;
  bunchNow: React.RefObject<{ copies: string[]; frames: string[]; }>;
  deleteGroupNow: React.RefObject<(together: { copies: string[]; frames: string[]; }) => void>;
  deletePageNow: React.RefObject<((screen: { id: string; name: string; }) => void) | undefined>;
  framingKindNow: React.RefObject<"frame" | "section">;
  pageNow: React.RefObject<(() => { id: string; name: string; } | null) | null>;
  pickingNow: React.RefObject<{ target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined>;
  removeFrameNow: React.RefObject<(id: string) => void>;
  selectedNow: React.RefObject<string | null>;
  setFraming: React.Dispatch<React.SetStateAction<boolean>>;
  setFramingKind: React.Dispatch<React.SetStateAction<"frame" | "section">>;
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPenned: React.Dispatch<React.SetStateAction<{ x: number; y: number; }[]>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  setShaping: React.Dispatch<React.SetStateAction<CanvasShape | null>>;
  setSketch: React.Dispatch<React.SetStateAction<{ x: number; y: number; x2: number; y2: number; } | null>>;
  setTexting: React.Dispatch<React.SetStateAction<boolean>>;
  shapeActs: React.RefObject<{ pick: (kind: CanvasShape, chosen?: boolean) => void; finish: (closed: boolean) => void; }>;
  shapeNow: React.RefObject<string | null>;
  shapingNow: React.RefObject<CanvasShape | null>;
  stickyNow: React.RefObject<{ on: boolean; mine: ReadonlySet<string>; }>;
  viewOnly: boolean;
}) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      // A canvas that is closed stays loaded out of sight: its keys are not for it then.
      if (boxRef.current?.closest("[inert]")) return;
      const tool = event.shiftKey && event.key.toLowerCase() === "l" ? "arrow" : event.shiftKey ? undefined : ({ r: "rectangle", o: "ellipse", l: "line", s: "sticky" } as Record<string, CanvasShape>)[event.key.toLowerCase()];
      if (tool && !event.repeat && (!viewOnly || (stickyNowRef.current.on && tool === "sticky"))) {
        shapeActsRef.current.pick(tool);
      } else if (event.key === "Enter" && shapingNowRef.current === "path") {
        shapeActsRef.current.finish(false);
      } else if (event.key.toLowerCase() === "v" && !event.repeat) {
        setShaping(null);
        setPenned([]);
        setSketch(null);
        setFraming(false);
        setTexting(false);
      } else if (event.key.toLowerCase() === "t" && !event.repeat && !viewOnly) {
        setShaping(null);
        setPenned([]);
        setShape(null);
        setSketch(null);
        setFraming(false);
        setTexting((on) => !on);
      } else if ((event.key.toLowerCase() === "f" || (event.shiftKey && event.key.toLowerCase() === "s")) && !event.repeat && !viewOnly) {
        const kind = event.key.toLowerCase() === "s" ? "section" : "frame";
        if (kind !== framingKindNowRef.current) setFramingKind(kind);
        setShaping(null);
        setPenned([]);
        setTexting(false);
        setShape(null);
        setSketch(null);
        setFraming((on) => (on && kind === framingKindNowRef.current ? false : true));
      } else if (event.key === "Backspace" || event.key === "Delete") {
        // Anything put on the canvas can go: a frame, or a placed component. The prototype's own screens stay.
        // An element picked inside something is not the thing: Delete takes that element out, and leaves what it was in.
        if (viewOnly && !(stickyNowRef.current.on && shapeNowRef.current && stickyNowRef.current.mine.has(shapeNowRef.current))) return;
        const taken = pickingNowRef.current;
        // A component's top element is the component (a tap on one picks it, for its padding and size): Delete takes the component off the canvas, not that element out of its code.
        const top = taken?.target?.selector === "body > div > div" && !!selectedNowRef.current && isPiece(selectedNowRef.current) && !!componentNowRef.current?.(selectedNowRef.current);
        if (top) taken?.onPick(null, null);
        if (taken?.target && !top) {
          event.preventDefault();
          taken.onRemove?.(taken.target);
          // It is gone: it is let go of, so another press of Delete is not for the same place (which by then is something else).
          taken.onPick(null, null);
          return;
        }
        const frame = shapeNowRef.current;
        const piece = selectedNowRef.current && isPiece(selectedNowRef.current) ? selectedNowRef.current : null;
        const together = bunchNowRef.current;
        const page = !frame && !piece && !viewOnly ? pageNowRef.current?.() : null;
        if (page) {
          event.preventDefault();
          deletePageNowRef.current?.(page);
          return;
        }
        if (!frame && !piece && !together.copies.length && !together.frames.length) return;
        event.preventDefault();
        if (!frame && !piece) {
          // A group: its frames (and what is in them) and placed components go; the prototype's own screens stay.
          deleteGroupNowRef.current(together);
        } else if (frame) {
          removeFrameNowRef.current(frame);
        } else if (piece) {
          setPieces((was) => was.filter((one) => copyKey("stage", one.id) !== piece));
          setOffsets((was) => Object.fromEntries(Object.entries(was).filter(([key]) => key !== piece)));
          setSelected(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [stickyNowRef]);
  return {  };
}
