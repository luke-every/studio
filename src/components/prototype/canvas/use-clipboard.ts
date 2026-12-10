import { useRef, useEffect } from "react";
import { Chosen, isPiece, isMaster, directOf } from "./helpers";
import { copyKey } from "@/lib/flow";
import { SCREEN_SCALE, LABEL_HEIGHT, DUPLICATE_GAP } from "./constants";
import { readInstance, toLayers } from "@/lib/detach-instance";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { Device } from "@/lib/phone";
import type { Piece, CanvasFrame, Offsets } from "@/lib/canvas-saved";
import type { Part } from "@/lib/edit-part";
import type { FramePage } from "@/components/prototype/frame-page";
import type { DragMove } from "@/lib/drag-move";

/** Copy, cut, paste and duplicate on the canvas, as in Figma: what is held, where a paste goes, a copy made by an Alt drag, and select all. */
export function useClipboard({ at, box: boxRef, bunch, camera, childrenOf, cloud, copyOf, deleteGroupNow: deleteGroupNowRef, finishPull, frameAt, frameState, framesIn, ghostAt: ghostAtRef, heightOf, held: heldRef, heldPart: heldPartRef, isComponentPiece, isFlowScreen, isolated, kept, lastCopied: lastCopiedRef, letGoInspect: letGoInspectRef, offsets, pageFor, picked, pickingNow: pickingNowRef, pieceByKey, pieces, pullFind: pullFindRef, rand, selected, setBunch, setOffsets, setPieces, setSelected, setShape, setShapes, shape, shapes, stateOfKey, storeDataUrl, textEls: textElsRef, type, viewOnly, widthOf, worldAt }: {
  at: (id: string) => { x: number; y: number; };
  box: React.RefObject<HTMLDivElement | null>;
  bunch: { copies: string[]; frames: string[]; };
  camera: CanvasCamera;
  childrenOf: (frameId: string) => string[];
  cloud: { slug: string; version: string; } | undefined;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  deleteGroupNow: React.RefObject<(together: { copies: string[]; frames: string[]; }) => void>;
  finishPull: (clientX: number, clientY: number, fork?: boolean) => Promise<undefined>;
  frameAt: (x: number, y: number) => string | undefined;
  frameState: (id: string | undefined, what: "hidden" | "locked") => boolean;
  framesIn: (id: string) => string[];
  ghostAt: React.RefObject<{ x: number; y: number; grip: { x: number; y: number; }; } | null>;
  heightOf: (id: string) => number;
  held: React.RefObject<{ pieces: { piece: Piece; offset: { x: number; y: number; }; }[]; frames: CanvasFrame[]; } | null>;
  heldPart: React.RefObject<{ copyId: string; part: Part; } | null>;
  isComponentPiece: (id: string) => boolean;
  isFlowScreen: (key: string) => boolean;
  isolated: { key: string; view: { x: number; y: number; scale: number; }; } | null;
  kept: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }[];
  lastCopied: React.RefObject<"layers" | "part">;
  letGoInspect: React.RefObject<() => void>;
  offsets: Offsets;
  pageFor: (id: string) => FramePage | null;
  picked: { copyId: string; part: Part; } | null;
  pickingNow: React.RefObject<{ target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined>;
  pieceByKey: (key: string) => Piece | undefined;
  pieces: Piece[];
  pullFind: React.RefObject<Promise<{ part: Part | null; copyId: string; page?: FramePage | undefined; }> | null>;
  rand: (prefix: string) => string;
  selected: string | null;
  setBunch: React.Dispatch<React.SetStateAction<{ copies: string[]; frames: string[]; }>>;
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shape: string | null;
  shapes: CanvasFrame[];
  stateOfKey: (key: string, what: "hidden" | "locked") => boolean;
  storeDataUrl: (data: string) => string;
  textEls: React.RefObject<Map<string, HTMLElement>>;
  type: (clientX: number, clientY: number, only?: string | undefined) => Promise<boolean>;
  viewOnly: boolean;
  widthOf: (id: string) => number;
  worldAt: (clientX: number, clientY: number) => { x: number; y: number; };
}) {
  const pastes = useRef(0);
  /** What is selected that can be copied: the group, the frame, or the piece. */
  const selectedPieces = (): Chosen => {
    const keys = new Set<string>();
    const frames = new Set<string>();
    if (bunch.copies.length || bunch.frames.length) {
      bunch.copies.filter(isPiece).forEach((key) => keys.add(key));
      bunch.frames.forEach((id) => frames.add(id));
    } else if (shape) frames.add(shape);
    else if (selected && isPiece(selected)) keys.add(selected);
    for (const id of [...frames]) framesIn(id).forEach((nested) => frames.add(nested));
    for (const id of frames) childrenOf(id).forEach((key) => keys.add(key));
    return { keys: [...keys], frames: [...frames] };
  };
  const readHeld = (sel: Chosen) => ({
    pieces: pieces.filter((piece) => sel.keys.includes(copyKey("stage", piece.id))).map((piece) => ({ piece, offset: offsets[copyKey("stage", piece.id)] ?? { x: 0, y: 0 } })),
    frames: shapes.filter((one) => sel.frames.includes(one.id)),
  });
  /** Puts a copy of what was read down, `dx` and `dy` along; with `rehome`, what is not in a frame of its own goes into the frame it lands over. Returns what the copies are. */
  const spawn = (data: NonNullable<typeof heldRef.current>, dx: number, dy: number, rehome: boolean) => {
    const frameIds = new Map(data.frames.map((one) => [one.id, rand("frame")]));
    const madeFrames = data.frames.map((one) => ({ ...one, id: frameIds.get(one.id)!, parent: one.parent && frameIds.has(one.parent) ? frameIds.get(one.parent) : rehome ? undefined : one.parent, x: one.x + dx, y: one.y + dy }));
    const made = data.pieces.map(({ piece, offset }) => {
      let spot = { x: offset.x + dx, y: offset.y + dy };
      const inOwn = piece.parent ? frameIds.get(piece.parent) : undefined;
      let parent = inOwn ?? (rehome ? frameAt(spot.x + (piece.width * SCREEN_SCALE) / 2, spot.y + LABEL_HEIGHT + (piece.height * SCREEN_SCALE) / 2) : piece.parent);
      // A component's set holds its own variants and nothing else (a copy of one is an instance): what would land in one goes beside it, as in Figma.
      const set = parent ? shapes.find((one) => one.id === parent && one.set) : undefined;
      if (set) {
        parent = set.parent;
        spot = { x: set.x + set.width + DUPLICATE_GAP, y: set.y - LABEL_HEIGHT };
      }
      return { piece: { ...piece, id: rand("piece"), props: { ...piece.props }, parent, ...(isMaster(piece) ? { instance: true, label: piece.component ?? piece.label } : {}) }, spot, own: !!inOwn };
    });
    setPieces((now) => [...now, ...made.map((one) => one.piece)]);
    setOffsets((now) => ({ ...now, ...Object.fromEntries(made.map((one) => [copyKey("stage", one.piece.id), one.spot])) }));
    setShapes((now) => [...now, ...madeFrames]);
    return { loose: made.filter((one) => !one.own).map((one) => copyKey("stage", one.piece.id)), frames: data.frames.flatMap((one, at) => (one.parent && frameIds.has(one.parent) ? [] : [madeFrames[at].id])) };
  };
  // Detach instance (⌥⌘B): a component drawn on the canvas as itself is taken apart into the layers it is made of (see `lib/detach-instance.ts`): a frame for each element,
  // as grouped as the code is, with its words as text and its icons as pictures, each of which can be picked and changed. It goes where the component was, in the frame it was in.
  // An instance of a component made on the canvas is read from its copy: the component's own top element, inside what holds it on its page (`data-stage`). Its
  // colours are taken as they are drawn (the classes name the prototype's tokens, not the studio's), and Tidy up or Make component match them to tokens again.
  const detachInstance = async (key: string) => {
    const piece = pieceByKey(key);
    const fromCanvas = !!piece?.fork && !!piece.instance;
    const root = fromCanvas
      ? document.querySelector(`[data-layer-key="${CSS.escape(key)}"] [data-copy]`)?.shadowRoot?.querySelector("[data-stage]")?.firstElementChild
      : textElsRef.current.get(key)?.firstElementChild;
    if (viewOnly || !piece || !(fromCanvas || directOf(piece, cloud?.slug)) || !(root instanceof HTMLElement)) return;
    const { tree, theme } = await readInstance(root, fromCanvas ? { linked: false } : undefined);
    const made = toLayers(tree, at(key), { scale: SCREEN_SCALE, parent: piece.parent, name: piece.label, theme, id: rand, picture: storeDataUrl });
    setShapes((was) => [...was, ...made.frames]);
    setPieces((was) => [...was.filter((one) => copyKey("stage", one.id) !== key), ...made.pieces.map((one) => one.piece)]);
    setOffsets((was) => {
      const next = { ...was };
      delete next[key];
      for (const one of made.pieces) next[copyKey("stage", one.piece.id)] = { x: one.x, y: one.y - LABEL_HEIGHT };
      return next;
    });
    setBunch({ copies: [], frames: [] });
    setSelected(null);
    setShape(made.root);
  };
  /** A copy left where the original is, for when the original is dragged away with Alt held. */
  const leaveCopy = (sel: Chosen) => {
    if (sel.keys.length || sel.frames.length) spawn(readHeld(sel), 0, 0, false);
  };
  const copyChosen = (): Chosen | null => {
    if (picked && !viewOnly) {
      heldPartRef.current = { copyId: picked.copyId, part: picked.part };
      lastCopiedRef.current = "part";
      pastes.current = 0;
      void navigator.clipboard?.writeText("studio layers").catch(() => {});
      return { keys: [], frames: [] };
    }
    return copyLayers();
  };
  const copyLayers = () => {
    const sel = selectedPieces();
    if (!sel.keys.length && !sel.frames.length) return null;
    heldRef.current = readHeld(sel);
    heldPartRef.current = null;
    lastCopiedRef.current = "layers";
    pastes.current = 0;
    // The system clipboard stops holding a fill that was copied before, so ⌘V puts down what was copied last.
    void navigator.clipboard?.writeText("studio layers").catch(() => {});
    return sel;
  };
  const cutChosen = () => {
    const sel = copyLayers();
    if (!sel || sel.keys.some(isFlowScreen)) return false;
    deleteGroupNowRef.current({ copies: sel.keys, frames: sel.frames });
    setSelected(null);
    setShape(null);
    return true;
  };
  /** What was just put down becomes the selection: the one thing, or the group of them. */
  const chooseMade = (made: ReturnType<typeof spawn>) => {
    if (pickingNowRef.current?.target) pickingNowRef.current.onPick(null, null);
    letGoInspectRef.current();
    if (made.frames.length === 1 && !made.loose.length) {
      setBunch({ copies: [], frames: [] });
      setSelected(null);
      setShape(made.frames[0]);
    } else if (made.loose.length === 1 && !made.frames.length) {
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setSelected(made.loose[0]);
    } else {
      setShape(null);
      setSelected(null);
      setBunch({ copies: made.loose, frames: made.frames });
    }
  };
  // The element copied, pulled out as if it had been dragged: taken from its screen's page as it is now and put down in the middle of the view, each paste a little further along.
  const pastePart = () => {
    const taken = heldPartRef.current;
    if (!taken || !boxRef.current || !copyOf.has(taken.copyId)) return false;
    const rect = boxRef.current.getBoundingClientRect();
    pastes.current += 1;
    const step = 24 * (pastes.current - 1);
    pullFindRef.current = Promise.resolve({ part: taken.part, copyId: taken.copyId, page: pageFor(taken.copyId) ?? undefined });
    ghostAtRef.current = null;
    void finishPull(rect.left + rect.width / 2 + step, rect.top + rect.height / 2 + step);
    return true;
  };
  // "Paste here" in the menu: what was copied put down with its top left where the right button was pressed. Layers keep how they sit with each other; an element is pulled out
  // as in `pastePart`, held by its top left as an Alt drag holds it by the place it was taken from.
  const pasteAt = (client: { x: number; y: number }) => {
    if (lastCopiedRef.current === "part" && heldPartRef.current) {
      const taken = heldPartRef.current;
      if (!copyOf.has(taken.copyId)) return false;
      pullFindRef.current = Promise.resolve({ part: taken.part, copyId: taken.copyId, page: pageFor(taken.copyId) ?? undefined });
      ghostAtRef.current = { x: client.x, y: client.y, grip: { x: 0, y: 0 } };
      void finishPull(client.x, client.y);
      return true;
    }
    const data = heldRef.current;
    if (!data) return false;
    const world = worldAt(client.x, client.y);
    // A layer's top is where its box starts, below the name a screen carries: `LABEL_HEIGHT` on from the offset it is kept at.
    const left = Math.min(...data.pieces.map(({ offset }) => offset.x), ...data.frames.map((one) => one.x));
    const top = Math.min(...data.pieces.map(({ offset }) => offset.y + LABEL_HEIGHT), ...data.frames.map((one) => one.y));
    chooseMade(spawn(data, world.x - left, world.y - top, true));
    return true;
  };
  const pasteHeld = () => {
    if (lastCopiedRef.current === "part" && heldPartRef.current) return pastePart();
    const data = heldRef.current;
    if (!data) return false;
    // Each paste lands a little further along, so copies don't sit unseen on each other.
    pastes.current += 1;
    const step = 16 * pastes.current;
    chooseMade(spawn(data, step, step, true));
    return true;
  };
  // ⌘D: a copy of what is selected, put where it can be seen at once. Where an Alt drag last put a copy from its original (or the last ⌘D did), the next goes the
  // same way, so a row of them is a press each; with none, it goes beside the original, a gap to its right. The copy is selected, so pressing again carries on from it.
  const lastDuplicate = useRef<{ dx: number; dy: number } | null>(null);
  const noteDuplicate = (dx: number, dy: number) => {
    if (Math.hypot(dx, dy) >= 1) lastDuplicate.current = { dx, dy };
  };
  const duplicateChosen = () => {
    const sel = selectedPieces();
    if ((!sel.keys.length && !sel.frames.length) || sel.keys.some(isFlowScreen)) return false;
    const [lefts, rights] = [
      [...sel.keys.map((key) => at(key).x), ...shapes.filter((one) => sel.frames.includes(one.id)).map((one) => one.x)],
      [...sel.keys.map((key) => at(key).x + widthOf(key)), ...shapes.filter((one) => sel.frames.includes(one.id)).map((one) => one.x + one.width)],
    ];
    const beside = { dx: Math.max(...rights) - Math.min(...lefts) + DUPLICATE_GAP, dy: 0 };
    const { dx, dy } = lastDuplicate.current ?? beside;
    // It stays in the frame the original is in (and so in its layout, where it has one).
    chooseMade(spawn(readHeld(sel), dx, dy, false));
    return true;
  };
  // ⌘A: everything at the level in focus. That is the frame the selection is in (when all of it is in the one), or the canvas itself when nothing is selected
  // or the selection is spread over several levels: the layers directly in it (and, on the canvas, the prototype's screens), not the hidden or locked ones.
  const selectAllHere = () => {
    if (viewOnly || pickingNowRef.current?.target) return false;
    const inFocus = bunch.copies.length || bunch.frames.length
      ? [...bunch.copies.map((key) => pieceByKey(key)?.parent), ...bunch.frames.map((id) => shapes.find((one) => one.id === id)?.parent)]
      : shape
        ? [shapes.find((one) => one.id === shape)?.parent]
        : selected
          ? [pieceByKey(selected)?.parent]
          : [];
    const parents = new Set(inFocus);
    const level = parents.size === 1 ? [...parents][0] : undefined;
    const frames = shapes.filter((one) => one.parent === level && !frameState(one.id, "hidden") && !frameState(one.id, "locked")).map((one) => one.id);
    const copies = [
      ...pieces.map((piece) => copyKey("stage", piece.id)).filter((key) => pieceByKey(key)?.parent === level && copyOf.has(key) && !stateOfKey(key, "hidden") && !stateOfKey(key, "locked")),
      ...(level === undefined && !isolated ? kept.filter((one) => !isPiece(one.id) && copyOf.has(one.id)).map((one) => one.id) : []),
    ];
    if (frames.length || copies.length) chooseMade({ loose: copies, frames });
    return true;
  };
  // Enter on a selected component: its words are typed over, found at the middle of it. The same as a double-click on them, by the keyboard, so it does not
  // depend on where the pointer lands or how quickly it is pressed twice.
  const typeIntoSelected = () => {
    const id = selected;
    if (viewOnly || !id || !isComponentPiece(id) || !boxRef.current || !copyOf.has(id)) return false;
    const rect = boxRef.current.getBoundingClientRect();
    const now = camera.target;
    const spot = at(id);
    void type(rect.left + now.x + (spot.x + widthOf(id) / 2) * now.scale, rect.top + now.y + (spot.y + heightOf(id) / 2) * now.scale);
    return true;
  };
  const enterNow = useRef(typeIntoSelected);
  useEffect(() => {
    enterNow.current = typeIntoSelected;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Enter" || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target?.tagName ?? "") || boxRef.current?.closest("[inert]")) return;
      if (enterNow.current()) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boxRef]);
  const clipNow = useRef({ copy: copyChosen, cut: cutChosen, paste: pasteHeld, duplicate: duplicateChosen, selectAll: selectAllHere });
  useEffect(() => {
    clipNow.current = { copy: copyChosen, cut: cutChosen, paste: pasteHeld, duplicate: duplicateChosen, selectAll: selectAllHere };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || viewOnly) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || boxRef.current?.closest("[inert]")) return;
      if (event.code === "KeyC" && clipNow.current.copy()) event.preventDefault();
      else if (event.code === "KeyX" && clipNow.current.cut()) event.preventDefault();
      // ⌘V is left to the browser's paste (see the canvas's paste listener): it says what is on the clipboard, a picture from anywhere or the layers ⌘C took here.
      else if (event.code === "KeyA" && clipNow.current.selectAll()) event.preventDefault();
      // Always the canvas's: the browser would bookmark the page.
      else if (event.code === "KeyD") {
        event.preventDefault();
        clipNow.current.duplicate();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [boxRef, viewOnly]);
  return { chooseMade, clipNow, detachInstance, leaveCopy, noteDuplicate, pasteAt, readHeld, selectedPieces, spawn };
}
