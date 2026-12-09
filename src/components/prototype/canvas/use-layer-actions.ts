import { copyKey } from "@/lib/flow";
import { LayerRow } from "../layers-panel";
import type { Piece, CanvasFrame } from "@/lib/canvas-saved";

/** What the layers list does to a layer: renaming it, hiding or locking it, and moving it into or out of a frame. */
export function useLayerActions({ framesIn, isFlowScreen, pieceByKey, setPieces, setShapes, shapes }: {
  framesIn: (id: string) => string[];
  isFlowScreen: (key: string) => boolean;
  pieceByKey: (key: string) => Piece | undefined;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shapes: CanvasFrame[];
}) {
  const renameLayer = (id: string, name: string) => {
    if (shapes.some((one) => one.id === id)) setShapes((now) => now.map((one) => (one.id === id ? { ...one, name } : one)));
    else setPieces((now) => now.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, label: name } : piece)));
  };
  const toggleLayer = (row: LayerRow, what: "hidden" | "locked") => {
    if (row.kind === "frame") setShapes((now) => now.map((one) => (one.id === row.id ? { ...one, [what]: !one[what] } : one)));
    else setPieces((now) => now.map((piece) => (copyKey("stage", piece.id) === row.id ? { ...piece, [what]: !piece[what] } : piece)));
  };
  // Dragged in the layers: into a frame, or above or below another layer in the frame that one is in. What is drawn later is on top, and the list shows the top first.
  const moveLayer = (drag: LayerRow, target: LayerRow, where: "before" | "after" | "into") => {
    if (drag.kind !== "frame" && isFlowScreen(drag.id)) return;
    const targetFrame = shapes.find((one) => one.id === target.id);
    const targetPiece = pieceByKey(target.id);
    if (where === "into" && !targetFrame) return;
    const parent = where === "into" ? targetFrame!.id : targetFrame ? targetFrame.parent : targetPiece?.parent;
    if (drag.kind === "frame") {
      if (drag.id === target.id || parent === drag.id || (parent && framesIn(drag.id).includes(parent))) return;
      const moving = new Set([drag.id, ...framesIn(drag.id)]);
      setShapes((now) => {
        const group = now.filter((one) => moving.has(one.id)).map((one) => (one.id === drag.id ? { ...one, parent } : one));
        const rest = now.filter((one) => !moving.has(one.id));
        const near = targetFrame && where !== "into" ? rest.findIndex((one) => one.id === target.id) : -1;
        const at = near < 0 ? rest.length : where === "before" ? near + 1 : near;
        return [...rest.slice(0, at), ...group, ...rest.slice(at)];
      });
      return;
    }
    setPieces((now) => {
      const one = now.find((piece) => copyKey("stage", piece.id) === drag.id);
      if (!one || drag.id === target.id) return now;
      const rest = now.filter((piece) => piece !== one);
      const near = targetPiece && where !== "into" ? rest.findIndex((piece) => piece === targetPiece) : -1;
      const at = near < 0 ? rest.length : where === "before" ? near + 1 : near;
      return [...rest.slice(0, at), { ...one, parent }, ...rest.slice(at)];
    });
  };
  return { moveLayer, renameLayer, toggleLayer };
}
