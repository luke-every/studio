import { useState, useEffect, useRef } from "react";
import { LayerRow } from "../layers-panel";
import { groupByParent, isMaster, isPiece, Box } from "./helpers";
import { copyKey } from "@/lib/flow";
import { PageTree, childrenIn } from "@/lib/page-tree";
import { Piece, CanvasFrame } from "@/lib/canvas-saved";
import { selectorBox } from "../frame-page";
import type { Device } from "@/lib/phone";
import type { FramePage } from "@/components/prototype/frame-page";
import type { Part } from "@/lib/edit-part";
import type { DragMove } from "@/lib/drag-move";

/** The layers list: its rows, what is folded, the element trees of the screens open in it, and choosing or hovering a row. */
export function useLayerRows({ basePiece, bunch, copyOf, devices, echo, frames: framesRef, framesByParent, hoverLayer, isComponentPiece, isoPieces, isolated, kept, letGoInspect: letGoInspectRef, pageFor, pagesSeen, picked, picking, pickingNow: pickingNowRef, pieceByKey, pieces, selected, setBunch, setEchoes, setHoverLayer, setHoverShape, setPickedOn, setSelected, setShape, shape, shapes, toggleSelected }: {
  basePiece: Piece | undefined;
  bunch: { copies: string[]; frames: string[]; };
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  devices: Device[];
  echo: (copy: { id: string; screen: { id: string; }; }, key: string, find: (frame: HTMLIFrameElement) => Promise<Box | null>) => Promise<void>;
  frames: React.RefObject<Map<string, HTMLIFrameElement>>;
  framesByParent: Map<string, CanvasFrame[]>;
  hoverLayer: string | null;
  isComponentPiece: (id: string) => boolean;
  isoPieces: Piece[];
  isolated: { key: string; view: { x: number; y: number; scale: number; }; } | null;
  kept: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }[];
  letGoInspect: React.RefObject<() => void>;
  pageFor: (id: string) => FramePage | null;
  pagesSeen: number;
  picked: { copyId: string; part: Part; } | null;
  picking: { target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined;
  pickingNow: React.RefObject<{ target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined>;
  pieceByKey: (key: string) => Piece | undefined;
  pieces: Piece[];
  selected: string | null;
  setBunch: React.Dispatch<React.SetStateAction<{ copies: string[]; frames: string[]; }>>;
  setEchoes: React.Dispatch<React.SetStateAction<{ key: string; copyId: string; box: Box; }[]>>;
  setHoverLayer: React.Dispatch<React.SetStateAction<string | null>>;
  setHoverShape: (next: string | ((now: string | null) => string | null) | null) => void;
  setPickedOn: React.Dispatch<React.SetStateAction<{ selector: string; copyId: string; } | null>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  shape: string | null;
  shapes: CanvasFrame[];
  toggleSelected: (copy?: string | undefined, frame?: string | undefined) => void;
}) {
  // The layers: frames with what is in them, then what is on its own, then the prototype's screens. Folded frames are kept here.
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  // A screen's elements, and each of them, are folded until opened (or until one in them is selected).
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const layerRows = (): LayerRow[] => {
    const rows: LayerRow[] = [];
    const frameIds = new Set(shapes.map((one) => one.id));
    const piecesByFrame = groupByParent(pieces.filter((piece) => copyOf.has(copyKey("stage", piece.id))));
    // The elements of a page, from where its real content starts (`start`: -1 for the whole page), each folded until opened.
    const nodeRows = (id: string, tree: PageTree, start: number, depth: number, pickedIx: number) => {
      const add = (ix: number, level: number) => {
        const kids = childrenIn(tree, ix);
        const here = unfolded.has(`node:${id}:${tree.selector[ix]}`);
        rows.push({ id: `${id}:${ix}`, kind: "node", name: tree.name[ix], depth: level, expandable: kids.length > 0, open: here, selected: ix === pickedIx, copy: id, ix, ...(tree.component?.[ix] ? { component: true } : {}) });
        if (here) for (const kid of kids.slice(0, 200)) add(kid, level + 1);
      };
      for (const root of childrenIn(tree, start)) add(root, depth);
    };
    // A component's page is the stage with the component in it: the layers start inside whatever wrappers hold nothing else (as picking does), so the stage is never seen.
    const contentStart = (tree: PageTree) => {
      let at = -1;
      for (let kids = childrenIn(tree, at); kids.length === 1; kids = childrenIn(tree, at)) at = kids[0];
      return at;
    };
    const pieceRows = (piece: Piece, depth: number) => {
      const id = copyKey("stage", piece.id);
      const text = String(piece.props.text ?? "").replace(/\s+/g, " ").trim();
      const row: LayerRow = { id, kind: piece.kind === "state" ? "screen" : (piece.kind ?? "component"), name: piece.kind === "text" ? text || "Text" : piece.label, depth, own: true, hovered: hoverLayer === id, hidden: piece.hidden, locked: piece.locked, selected: selected === id || bunch.copies.includes(id), ...(piece.fork ? { fork: true, ...(piece.made ? { made: true } : {}) } : {}), ...(isMaster(piece) ? { master: true } : {}) };
      if (piece.kind && piece.kind !== "state") return void rows.push(row);
      const tree = trees[id];
      const pickedHere = picked?.copyId === id ? picked.part.selector : null;
      const pickedIx = tree && pickedHere ? tree.selector.indexOf(pickedHere) : -1;
      const open = unfolded.has(`screen:${id}`);
      // A fork is code, and all of it is its own: its layers begin at its top element (the `<section>` of a section), not inside the wrappers that hold one thing.
      // A fork's row is its top element itself, as a component in Figma is its frame: what is listed beneath it is what that element holds, and picking it is
      // picking the component (its padding, its layout, its size).
      const top = tree && piece.fork && tree.stage !== undefined ? childrenIn(tree, tree.stage) : [];
      const start = piece.kind === "state" ? -1 : tree ? (piece.fork && tree.stage !== undefined ? (top.length === 1 ? top[0] : tree.stage) : contentStart(tree)) : -1;
      // What is picked below the component's root is what is selected, not the component; the root itself (or a wrapper above it) is the component.
      let below = false;
      if (tree && pickedIx >= 0) {
        below = true;
        for (let at = start; at >= 0; at = tree.parent[at]) if (at === pickedIx) below = false;
      }
      rows.push({ ...row, selected: row.selected && !below, expandable: !tree || childrenIn(tree, start).length > 0, open });
      if (open && tree) nodeRows(id, tree, start, depth + 1, pickedIx);
    };
    // Frames, with the frames and pieces in them beneath, however deep.
    const frameRows = (frame: CanvasFrame, depth: number) => {
      const kids = [...(piecesByFrame.get(frame.id) ?? [])].reverse();
      const inner = [...(framesByParent.get(frame.id) ?? [])].reverse();
      const open = !folded.has(frame.id);
      rows.push({ id: frame.id, kind: "frame", shape: frame.shape, layout: frame.layout?.direction, name: frame.name, depth, own: true, hidden: frame.hidden, locked: frame.locked, expandable: kids.length + inner.length > 0, open, selected: shape === frame.id || bunch.frames.includes(frame.id) });
      if (!open) return;
      for (const one of inner) frameRows(one, depth + 1);
      for (const piece of kids) pieceRows(piece, depth + 1);
    };
    if (!isolated) for (const frame of [...shapes].reverse()) if (!frame.parent || !frameIds.has(frame.parent)) frameRows(frame, 0);
    for (const piece of isolated ? [basePiece, ...isoPieces].filter((one): one is Piece => !!one) : [...pieces].reverse()) if ((isolated || !piece.parent || !frameIds.has(piece.parent)) && copyOf.has(copyKey("stage", piece.id))) pieceRows(piece, 0);
    for (const one of kept) {
      if (isPiece(one.id) || !copyOf.has(one.id) || isolated) continue;
      const tree = trees[one.id];
      const pickedHere = picked?.copyId === one.id ? picked.part.selector : null;
      const pickedIx = tree && pickedHere ? tree.selector.indexOf(pickedHere) : -1;
      const open = unfolded.has(`screen:${one.id}`);
      rows.push({ id: one.id, kind: "screen", name: devices.length > 1 ? `${one.screen.name} · ${one.device.name}` : one.screen.name, depth: 0, expandable: true, open, selected: (selected === one.id || bunch.copies.includes(one.id)) && pickedIx < 0, device: one.device.id });
      if (open && tree) nodeRows(one.id, tree, -1, 1, pickedIx);
    }
    // What is inside a selected layer is tinted too, more lightly, as part of the selection.
    let inside = -1;
    for (const row of rows) {
      if (inside >= 0 && row.depth > inside) row.within = true;
      else inside = row.selected ? row.depth : -1;
    }
    // Everything under a component (its root row, or a component dropped on the canvas) is the component's, so it is tinted as one.
    let held = -1;
    for (const row of rows) {
      if (held >= 0 && row.depth > held) row.inside = true;
      else held = (row.kind === "component" && !row.master) || row.component ? row.depth : -1;
    }
    return rows;
  };
  // The layers' trees, read from each screen that is open (and again when a page loads or comes), one page at a time.
  const [trees, setTrees] = useState<Record<string, PageTree>>({});
  const openScreens = kept.filter((one) => (!pieceByKey(one.id)?.kind || pieceByKey(one.id)?.kind === "state") && (unfolded.has(`screen:${one.id}`) || picked?.copyId === one.id)).map((one) => one.id).join(" ");
  useEffect(() => {
    let stale = false;
    const timers: number[] = [];
    // A live page may not be there yet: it is asked again a few times.
    const read = (id: string, tries: number) => {
      void pageFor(id)
        ?.tree()
        .then((tree) => {
          if (stale) return;
          if (tree?.parent.length) setTrees((now) => ({ ...now, [id]: tree }));
          else if (tries > 0) timers.push(window.setTimeout(() => read(id, tries - 1), 600));
        });
    };
    for (const id of openScreens ? openScreens.split(" ") : []) read(id, 8);
    return () => {
      stale = true;
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openScreens, pagesSeen]);
  // An element picked on the canvas is shown: what leads to it is opened, once, and can be closed again by hand.
  const pickedSelector = picked?.part.selector;
  const pickedScreen = picked?.copyId;
  const pickedTree = pickedScreen ? trees[pickedScreen] : undefined;
  useEffect(() => {
    if (!pickedScreen || !pickedSelector || !pickedTree) return undefined;
    const frame = requestAnimationFrame(() => {
      const keys = [`screen:${pickedScreen}`];
      for (let at = pickedTree.parent[pickedTree.selector.indexOf(pickedSelector)]; at !== undefined && at >= 0; at = pickedTree.parent[at]) keys.push(`node:${pickedScreen}:${pickedTree.selector[at]}`);
      setUnfolded((now) => (keys.every((key) => now.has(key)) ? now : new Set([...now, ...keys])));
    });
    return () => cancelAnimationFrame(frame);
  }, [pickedScreen, pickedSelector, pickedTree]);
  // The pointer over a row outlines what it stands for on the canvas, as hovering that would.
  const [rowBox, setRowBox] = useState<{ copyId: string; box: Box } | null>(null);
  const rowAsk = useRef(0);
  const hoverRow = (row: LayerRow | null) => {
    rowAsk.current++;
    const ask = rowAsk.current;
    setHoverShape(row?.kind === "frame" ? row.id : null);
    setHoverLayer(row && row.kind !== "frame" && row.kind !== "node" ? row.id : null);
    const selector = row?.kind === "node" && row.copy !== undefined && row.ix !== undefined ? trees[row.copy]?.selector[row.ix] : undefined;
    const page = row?.copy ? pageFor(row.copy) : null;
    if (!row?.copy || !selector || !page) return setRowBox(null);
    void page.boxOf(selector).then((box) => ask === rowAsk.current && setRowBox(box ? { copyId: row.copy!, box: row.component || row.inside ? { ...box, component: true } : box } : null));
  };
  const selectLayer = async (row: LayerRow, shift: boolean) => {
    if (row.kind === "node" && row.copy !== undefined && row.ix !== undefined && isComponentPiece(row.copy)) {
      // An element inside a component instance is shown in the layers, but what is selected is the instance: its elements are not edited as a page (that would change every instance).
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setPickedOn(null);
      if (pickingNowRef.current?.target) pickingNowRef.current.onPick(null, null);
      letGoInspectRef.current();
      setSelected(row.copy);
      return;
    }
    if (row.kind === "node" && row.copy !== undefined && row.ix !== undefined) {
      // An element of a screen: picked as a tap on it would, for the edit panel.
      const page = pageFor(row.copy);
      const selector = trees[row.copy]?.selector[row.ix];
      const part = page && selector ? await page.partOf(selector) : null;
      const copy = copyOf.get(row.copy);
      if (!page || !part || !copy) return;
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setSelected(row.copy);
      setPickedOn({ selector: part.selector, copyId: row.copy });
      setEchoes([]);
      void echo(copy, part.selector, (frame) => selectorBox(frame, part.selector));
      // As a tap on it would: a live screen is handed over as its frame, a copy as its document.
      const frame = framesRef.current.get(row.copy) ?? null;
      picking?.onPick(frame, part, frame ? null : page.scope);
      return;
    }
    if (shift) return row.kind === "frame" ? toggleSelected(undefined, row.id) : toggleSelected(row.id);
    setBunch({ copies: [], frames: [] });
    if (pickingNowRef.current?.target) pickingNowRef.current.onPick(null, null);
    letGoInspectRef.current();
    setSelected(row.kind === "frame" ? null : row.id);
    setShape(row.kind === "frame" ? row.id : null);
  };
  return { hoverRow, layerRows, rowBox, selectLayer, setFolded, setUnfolded, trees };
}
