import { useState, useEffect, useRef } from "react";
import { Step, Address, pressedOf, wordsOf, writtenBetween } from "@/lib/state-replay";
import { addressOf, isPiece } from "./helpers";
import { selectorFor } from "@/lib/edit-dom";
import { Piece, CanvasFrame } from "@/lib/canvas-saved";
import { DEVICE_GAP, SCREEN_SCALE, LABEL_HEIGHT, flowSectionHeight, INSET } from "./constants";
import { controlParams, describeValues } from "@/lib/controls";
import { DEVICES, Device } from "@/lib/phone";
import { RecordedFlow } from "@/lib/recorded-flows";
import { copyKey } from "@/lib/flow";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { Offsets } from "@/lib/canvas-saved";
import type { ToastAction } from "@/components/ui/toast";
import type { Placed } from "@/lib/flow";
import { seenScreens } from "@/lib/screen-copies";
import type { ControlValues } from "@/lib/controls";

/** Flows and the states of screens: playing a flow, keeping the state a screen is in, putting a flow or a screen on the canvas. */
export function useFlows({ at, base, box: boxRef, camera, copies, copyOf, device, devices, dock, flow, frames: framesRef, heightOf, interact, isFlow, loadedId, moveBy, newId, notify, offsets, openInteract, pageHeight, pageHeights, pieceByKey, pieces, placed, previewFrame: previewFrameRef, previewParams, prototypeControls, putDown, revealed, setOffsets, setPieces, setRenaming, setSelected, setShapes, setUsing, shapes, toldParams, usingId, viewOnly, widthOf }: {
  at: (id: string) => { x: number; y: number; };
  base: string;
  box: React.RefObject<HTMLDivElement | null>;
  camera: CanvasCamera;
  copies: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }[];
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  device: Device;
  devices: Device[];
  dock: { left: number; right: number; };
  flow: { screens: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }[]; edges: { from: string; to: string; label?: string | undefined; }[]; };
  frames: React.RefObject<Map<string, HTMLIFrameElement>>;
  heightOf: (id: string) => number;
  interact: { id: string; open: boolean; } | null;
  isFlow: (one: CanvasFrame | undefined) => boolean;
  loadedId: string | null;
  moveBy: (by: Record<string, { dx: number; dy: number; }>) => void;
  newId: () => string;
  notify: (message: string, error?: boolean | undefined, action?: ToastAction | undefined) => void;
  offsets: Offsets;
  openInteract: (id: string) => void;
  pageHeight: (id: string) => number;
  pageHeights: Record<string, number>;
  pieceByKey: (key: string) => Piece | undefined;
  pieces: Piece[];
  placed: Map<string, Placed>;
  previewFrame: React.RefObject<HTMLIFrameElement | null>;
  previewParams: string | null;
  prototypeControls: { controls: { controls: ({ type: "choice"; options: { value: string; label: string; }[]; default: string; id: string; label: string; variants?: boolean | undefined; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "toggle"; value: string; default: boolean; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "range"; min: number; max: number; step: number; default: number; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "multi"; options: { value: string; label: string; }[]; default: string[]; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; })[]; }; values: ControlValues; onChange: (id: string, value: string) => void; } | null | undefined;
  putDown: (piece: Piece, world: { x: number; y: number; }, centred: boolean) => string;
  revealed: boolean;
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setRenaming: React.Dispatch<React.SetStateAction<string | null>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  setUsing: React.Dispatch<React.SetStateAction<string | null>>;
  shapes: CanvasFrame[];
  toldParams: string | null;
  usingId: string | null;
  viewOnly: boolean;
  widthOf: (id: string) => number;
}) {
  const [previewOptions, setPreviewOptions] = useState(false);
  useEffect(() => {
    const frame = previewFrameRef.current;
    if (!frame?.contentWindow || previewParams === null) return undefined;
    const send = (origin: string) => frame.contentWindow?.postMessage({ type: "studio:controls", params: JSON.parse(previewParams) }, origin);
    send("*");
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "studio:ready" && event.source === frame.contentWindow) send(event.origin);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [previewParams, loadedId, previewFrameRef]);
  const pageIs = useRef<{ window: Window; origin: string } | null>(null);
  const latestParams = useRef<string | null>(null);
  useEffect(() => {
    pageIs.current = null;
    const frame = usingId ? framesRef.current.get(usingId) : undefined;
    if (!frame || toldParams === null) return undefined;
    // A page that is already there said it was long ago: it is told at once (a page still loading misses this, and is told when it says it is there). "*": the page may be
    // on a dev server of its own, and what is sent is only the values of its controls.
    if (frame.contentWindow) {
      pageIs.current = { window: frame.contentWindow, origin: "*" };
      frame.contentWindow.postMessage({ type: "studio:controls", params: JSON.parse(toldParams) }, "*");
    }
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "studio:ready" || !frame.contentWindow || event.source !== frame.contentWindow) return;
      pageIs.current = { window: frame.contentWindow, origin: event.origin };
      if (latestParams.current) pageIs.current.window.postMessage({ type: "studio:controls", params: JSON.parse(latestParams.current) }, event.origin);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [usingId, toldParams === null]);
  useEffect(() => {
    const changed = latestParams.current !== toldParams;
    latestParams.current = toldParams;
    if (changed && toldParams !== null) pageIs.current?.window.postMessage({ type: "studio:controls", params: JSON.parse(toldParams) }, pageIs.current.origin);
  }, [toldParams]);
  // Open for the screen being used, so it is shut for the next one.
  const [optionsFor, setOptionsFor] = useState<string | null>(null);
  const optionsOpen = !!usingId && optionsFor === usingId;
  const setOptionsOpen = (on: boolean | ((was: boolean) => boolean)) => setOptionsFor((on instanceof Function ? on(optionsOpen) : on) ? usingId : null);
  const recorded = useRef<Step[]>([]);
  // What each press was on, in words (a button's label), so a kept state can be named after what led to it.
  const recordedWords = useRef<string[]>([]);
  const [recordedCount, setRecordedCount] = useState(0);
  // Where the used screen's page was when using it began: Keep state compares it with where the presses left it.
  const addressBefore = useRef<Address | null>(null);
  // Each screen used starts a record of its own.
  const [recordedFor, setRecordedFor] = useState<string | null>(null);
  if (recordedFor !== usingId) {
    setRecordedFor(usingId);
    setRecordedCount(0);
  }
  useEffect(() => {
    recorded.current = [];
    recordedWords.current = [];
    const frame = usingId ? framesRef.current.get(usingId) : undefined;
    addressBefore.current = addressOf(frame);
    if (!frame) return undefined;
    let watched: Document | null = null;
    const pressed = (event: MouseEvent) => {
      // Not `instanceof Element`: the target belongs to the frame's window, whose `Element` is not the studio's.
      const target = event.target as Element | null;
      if (!event.isTrusted || target?.nodeType !== 1) return;
      const control = pressedOf(target);
      recorded.current.push({ click: selectorFor(control), words: wordsOf(control) });
      recordedWords.current.push((control.getAttribute("aria-label") || control.textContent || "").replace(/\s+/g, " ").trim().slice(0, 32));
      setRecordedCount(recorded.current.length);
    };
    const attach = () => {
      watched?.removeEventListener("click", pressed, true);
      try {
        watched = frame.contentDocument;
      } catch {
        watched = null;
      }
      watched?.addEventListener("click", pressed, true);
    };
    attach();
    // The page loading again (a press that goes to another page) is watched too.
    frame.addEventListener("load", attach);
    return () => {
      watched?.removeEventListener("click", pressed, true);
      frame.removeEventListener("load", attach);
    };
  }, [framesRef, usingId]);
  // What the page is in now, kept as a screen beside the one it began from: the same page, and the steps that reach it, played again each time it is drawn so it stays
  // as current as the code. Using it ends; the new screen is selected, to be picked from, its layers read, and lifted out of like any other.
  const keepState = (id: string) => {
    const copy = copyOf.get(id);
    const mine = pieceByKey(id);
    if (!copy || !recorded.current.length) return;
    const began = mine?.kind === "state" && mine.state ? mine.state : null;
    // A page that keeps what is open in its address (`useStudioState`, team-conventions) has written it there: the state is then those settings, a declared
    // screen, with nothing pressed to reach it, so it is drawn like any other screen (the screens page included) and a link opens it. A page that wrote
    // nothing, or went to another page, is kept as before: its presses, played again each time.
    const before = addressBefore.current;
    const now = addressOf(framesRef.current.get(id));
    const written = writtenBetween(before, now);
    const declared = Object.keys(written).length > 0;
    const settings = Object.fromEntries(Object.entries({ ...(began?.params ?? copy.screen.params), ...written }).filter((entry): entry is [string, string] => entry[1] !== null));
    const origin = began?.origin ?? id;
    const beside = pieces.filter((piece) => piece.kind === "state" && piece.state?.origin === origin).length;
    // Named after the last thing pressed that has words ("Payment · Add card"), and numbered only when it has none or the name is taken.
    const after = [...recordedWords.current].reverse().find(Boolean);
    const taken = new Set(pieces.map((piece) => piece.label));
    const named = after ? `${copy.screen.name} · ${after}` : `${copy.screen.name} · state ${beside + 1}`;
    let label = named;
    for (let n = 2; taken.has(label); n++) label = `${named} ${n}`;
    const state: Piece = {
      id: newId(),
      kind: "state",
      story: "",
      label,
      props: {},
      width: copy.device.width,
      height: Math.round(pageHeight(origin)),
      state: declared ? { url: began?.url ?? copy.screen.url ?? base, params: settings, steps: began?.steps ?? [], origin } : { url: began?.url ?? copy.screen.url ?? base, params: began?.params ?? copy.screen.params, steps: [...(began?.steps ?? []), ...recorded.current], origin },
    };
    setUsing(null);
    const world = { x: at(origin).x + (beside + 1) * (widthOf(origin) + DEVICE_GAP), y: at(origin).y };
    const kept = putDown(state, world, false);
    // The result is shown and its name is ready to be typed over: Return keeps the name it was given.
    bringIntoView({ ...world, width: widthOf(origin), height: state.height * SCREEN_SCALE });
    setRenaming(kept);
  };
  // The screen being previewed, as it is now (the page and every option chosen), put on the canvas beside it: the same page with the options as its address, so it is as
  // live as the prototype and nothing is a picture. Said in a line, since the preview stays open for the next one.
  const copyToCanvas = () => {
    if (!interact) return;
    const copy = copyOf.get(interact.id);
    const mine = pieceByKey(interact.id);
    if (!copy) return;
    const began = mine?.kind === "state" && mine.state ? mine.state : null;
    const origin = began?.origin ?? interact.id;
    const params = { ...(began?.params ?? copy.screen.params), ...(prototypeControls ? controlParams(prototypeControls.controls, prototypeControls.values) : {}) };
    delete params["studio-state"];
    const said = describeValues(prototypeControls?.controls ?? null, prototypeControls?.values ?? {});
    const taken = new Set(pieces.map((piece) => piece.label));
    const named = said.length ? `${copy.screen.name} · ${said.join(" · ")}` : `${copy.screen.name} · copy`;
    let label = named;
    for (let n = 2; taken.has(label); n++) label = `${named} ${n}`;
    const state: Piece = {
      id: newId(),
      kind: "state",
      story: "",
      label,
      props: {},
      width: copy.device.width,
      height: Math.round(pageHeight(origin)),
      state: { url: began?.url ?? copy.screen.url ?? base, params, steps: began?.steps ?? [], origin },
    };
    // Beside the screen it is of, past anything already there.
    const [w, h] = [widthOf(origin), state.height * SCREEN_SCALE];
    const y = at(origin).y;
    const blocked = (x: number) =>
      copies.some(({ id }) => {
        const spot = at(id);
        return x < spot.x + widthOf(id) + DEVICE_GAP / 2 && x + w > spot.x - DEVICE_GAP / 2 && y < spot.y + heightOf(id) && y + h > spot.y;
      });
    let x = at(origin).x + w + DEVICE_GAP;
    for (let tries = 0; blocked(x) && tries < 80; tries++) x += w + DEVICE_GAP;
    putDown(state, { x, y }, false);
    notify(`Added ${label}`);
  };
  // A recorded flow put on the canvas: a section named for it, and in it each screen live (the prototype at its address, a dialog's presses played), one after another, each at
  // the height it needs and joined to the one before by an arrow that says what was pressed. Below everything already there.
  // The breakpoint a flow on the canvas was made at: its screens' width, else the canvas's.
  const deviceOfFlow = (section: CanvasFrame | null | undefined) => {
    const width = section ? pieces.find((piece) => piece.parent === section.id && piece.kind === "state")?.width : undefined;
    return DEVICES.find((one) => one.width === width) ?? device;
  };
  const placeFlow = (made: RecordedFlow, existing?: CanvasFrame, on?: Device): string[] => {
    const origin = copyKey(devices[0].id, flow.screens[0]?.id ?? "");
    if (!made.screens.length || !copyOf.has(origin)) return [];
    // The breakpoint the flow was made at, which is its screens' size; the canvas's own first device when none was chosen.
    const size = on ?? copyOf.get(origin)!.device;
    const wide = size.width * SCREEN_SCALE;
    const phone = size.height;
    // Each screen is a phone tall; pulling its bottom edge (or twice on it) opens it out to the page's full height.
    const heights = made.screens.map(() => phone);
    const pad = DEVICE_GAP;
    // A flow changed in the viewer goes where it was; a new one goes below everything there.
    const left = existing ? existing.x + pad : at(origin).x;
    const top = existing ? existing.y + pad + LABEL_HEIGHT : Math.max(...copies.map((one) => at(one.id).y + heightOf(one.id)), 0) + DEVICE_GAP * 3 + LABEL_HEIGHT;
    const section: CanvasFrame = {
      ...existing,
      // eslint-disable-next-line react-hooks/purity -- only when a flow is saved from the viewer, never while drawing
      id: existing?.id ?? `frame-${Math.random().toString(36).slice(2, 8)}`,
      section: true,
      // eslint-disable-next-line react-hooks/purity -- only when a flow is saved from the viewer, never while drawing
      edited: new Date().toISOString(),
      name: made.name,
      x: left - pad,
      y: top - LABEL_HEIGHT - pad,
      width: made.screens.length * wide + (made.screens.length - 1) * DEVICE_GAP + pad * 2,
      height: flowSectionHeight(made.screens.map((screen, index) => ({ tall: heights[index] * SCREEN_SCALE, noted: !!screen.note }))),
    };
    const made_: Piece[] = made.screens.map((screen, index) => ({
      id: newId(),
      kind: "state",
      story: screen.note,
      label: screen.label,
      props: {},
      width: size.width,
      height: heights[index],
      parent: section.id,
      state: { url: screen.url, params: screen.params, steps: screen.steps, origin, ...(screen.height > phone ? { full: Math.round(screen.height) } : {}), ...(made.screens[index + 1]?.via?.scroll ? { scroll: Math.round(made.screens[index + 1].via!.scroll!) } : {}), ...(screen.via ? { via: { ...(screen.via.scroll ? { scroll: screen.via.scroll } : {}), words: screen.via.words, selector: screen.via.selector } } : {}) },
    }));
    made_.forEach((piece, index) => {
      // The copy the viewer drew is the one the canvas draws.
      const seen = seenScreens.get(made.screens[index].id);
      if (seen) seenScreens.set(piece.id, seen);
      const words = made.screens[index].via?.words;
      if (index && piece.state) piece.state.follows = { id: made_[index - 1].id, label: words ? `Tap ${words}` : "" };
    });
    // The screens it had before are replaced by these.
    const gone = new Set(existing ? pieces.filter((piece) => piece.parent === existing.id && piece.kind === "state").map((piece) => piece.id) : []);
    setShapes((was) => (existing ? was.map((one) => (one.id === existing.id ? section : one)) : [...was, section]));
    setOffsets((was) => ({ ...Object.fromEntries(Object.entries(was).filter(([key]) => ![...gone].some((old) => key === copyKey("stage", old)))), ...Object.fromEntries(made_.map((piece, index) => [copyKey("stage", piece.id), { x: left + index * (wide + DEVICE_GAP), y: top - LABEL_HEIGHT }])) }));
    setPieces((was) => [...was.filter((piece) => !gone.has(piece.id)), ...made_]);
    bringIntoView({ x: section.x, y: section.y, width: section.width, height: section.height });
    return made_.map((piece) => piece.id);
  };
  // A recorded flow's section has the same padding above its screens as the others: one made with room for a heading that is no longer there is trimmed to that. And one
  // that was locked (it was, for a while) is let go of, so it and its screens can be selected.
  useEffect(() => {
    if (viewOnly) return;
    const fixes = new Map<string, number>();
    for (const one of shapes) {
      if (!one.section) continue;
      const states = pieces.filter((piece) => piece.parent === one.id && piece.kind === "state");
      if (!states.length) continue;
      const tops = states.map((piece) => offsets[copyKey("stage", piece.id)]?.y).filter((y): y is number => typeof y === "number");
      const extra = tops.length ? Math.round(Math.min(...tops) - one.y - DEVICE_GAP) : 0;
      if (one.locked || extra > 1) fixes.set(one.id, extra > 1 ? extra : 0);
    }
    if (fixes.size) setShapes((was) => was.map((one) => (fixes.has(one.id) ? { ...one, locked: false, y: one.y + fixes.get(one.id)!, height: one.height - fixes.get(one.id)! } : one)));
  }, [shapes, pieces, offsets, viewOnly, setShapes]);
  // The flows sit below the prototype's own screens, which are laid out from what is measured of their pages: when those grow (or the canvas comes to a version with more of
  // them than there were when the flow was put down) a flow can end up under them. It goes down, with its screens, to just clear of them.
  useEffect(() => {
    if (viewOnly || !revealed) return;
    const map = copies.filter(({ id }) => !isPiece(id) && placed.has(id));
    const flows = shapes.filter((one) => isFlow(one) && !one.parent);
    if (!map.length || !flows.length) return;
    const left = Math.min(...map.map(({ id }) => at(id).x));
    const right = Math.max(...map.map(({ id }) => at(id).x + widthOf(id)));
    const top = Math.min(...map.map(({ id }) => at(id).y));
    const bottom = Math.max(...map.map(({ id }) => at(id).y + heightOf(id)));
    const under = flows.filter((one) => one.x < right && one.x + one.width > left && one.y + one.height > top);
    const need = Math.round(bottom + DEVICE_GAP * 2 - Math.min(...under.map((one) => one.y)));
    if (under.length && need > 1) moveBy(Object.fromEntries(under.map((one) => [`frame:${one.id}`, { dx: 0, dy: need }])));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revealed, viewOnly, shapes, offsets, pageHeights]);
  // Playing a flow is using its first screen, as the Interact button does: the prototype opens, centred and large, from the start.
  const playFlow = (section: CanvasFrame) => {
    const first = pieces.filter((piece) => piece.parent === section.id && piece.kind === "state").sort((a, b) => at(copyKey("stage", a.id)).x - at(copyKey("stage", b.id)).x)[0];
    if (first) openInteract(copyKey("stage", first.id));
  };
  // A flow taken off the canvas: its section and the screens in it.
  const deleteFlow = (section: CanvasFrame) => {
    const gone = new Set(pieces.filter((piece) => piece.parent === section.id).map((piece) => piece.id));
    setShapes((was) => was.filter((one) => one.id !== section.id));
    setPieces((was) => was.filter((piece) => !gone.has(piece.id)));
    setOffsets((was) => Object.fromEntries(Object.entries(was).filter(([key]) => ![...gone].some((id) => key === copyKey("stage", id)))));
    setSelected((now) => (now && [...gone].some((id) => now === copyKey("stage", id)) ? null : now));
  };
  // Pans, as little as it takes, so a rectangle of the canvas is in the room the panels leave; one wider or taller than the room has its top left in view.
  const bringIntoView = (world: { x: number; y: number; width: number; height: number }) => {
    const rect = boxRef.current?.getBoundingClientRect();
    if (!rect) return;
    const now = camera.target;
    const room = { left: dock.left + INSET.side, right: rect.width - dock.right - INSET.side, top: INSET.top, bottom: rect.height - INSET.side };
    const shown = { left: world.x * now.scale + now.x, top: world.y * now.scale + now.y };
    const size = { width: world.width * now.scale, height: world.height * now.scale };
    const across = shown.left < room.left || size.width > room.right - room.left ? room.left - shown.left : shown.left + size.width > room.right ? room.right - (shown.left + size.width) : 0;
    const down = shown.top < room.top || size.height > room.bottom - room.top ? room.top - shown.top : shown.top + size.height > room.bottom ? room.bottom - (shown.top + size.height) : 0;
    if (across || down) camera.set({ ...now, x: now.x + across, y: now.y + down }, { glide: true });
  };
  return { bringIntoView, copyToCanvas, deleteFlow, deviceOfFlow, keepState, optionsOpen, placeFlow, playFlow, previewOptions, recordedCount, setOptionsOpen, setPreviewOptions };
}
