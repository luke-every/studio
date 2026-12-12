"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

import { canHover, MotionModal, MotionPopover } from "@/components/motion";
import { deviceIcons } from "@/components/prototype/view-menu";
import { CheckIcon, ChevronDownIcon, CloseIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";
import { freezeMotion } from "@/lib/embed";
import { NOTE_KINDS, NOTE_LABEL, type FlowToNote, type NoteDraft, type NoteKind } from "@/lib/flow-notes";
import { draftNotesForFlow } from "@/lib/registry/actions";
import { withParams } from "@/lib/flow";
import type { Device } from "@/lib/phone";
import { PREVIEW_QUERY } from "@/lib/preview-query";
import type { RecordedFlow, RecordedScreen } from "@/lib/recorded-flows";
import { MOST_SCREENS, recordFrame, type Captured, type Seen } from "@/lib/record-page";
import { playAcross, recordAcross, selectorBox } from "./frame-page";
import { Loading } from "./canvas/component-sheet";
import { seenScreens } from "@/lib/screen-copies";
import { ScreenCopy } from "./screen-copy";
import { findStep, replaySteps } from "@/lib/state-replay";

/**
 * A flow, looked at and made (docs/screens-and-flows.md): its screens side by side, or the prototype itself, to be recorded. Recording is automatic: a screen for each
 * address the prototype reaches and each dialog that opens (see `record-page.ts`). Stopping goes to the screens, where they are reviewed (taken out, moved, given a word)
 * before the flow is kept. Every screen here is the live prototype held to a phone, which scrolls; the canvas shows each at the height it needs.
 */
type Mode = "screens" | "prototype";

const newId = () => `flow-${Math.random().toString(36).slice(2, 8)}`;
const withPreview = (address: string) => `${address}${address.includes("?") ? "&" : "?"}${PREVIEW_QUERY}`;
const sameScreen = (one: Pick<RecordedScreen, "url" | "params" | "steps">, other: Pick<Captured, "url" | "params" | "steps">) =>
  JSON.stringify([one.url, one.params, one.steps.map((step) => step.click)]) === JSON.stringify([other.url, other.params, other.steps.map((step) => step.click)]);

/** Whether a screen is shown from somewhere down its page (the press that leads on from it was made there, or the presses that open its dialog were). What it was when taken was read from the top, so it is drawn live instead. */
const scrolledTo = (screen: RecordedScreen, next: RecordedScreen | undefined) => (next?.via?.from === screen.id && !!next.via.scroll) || screen.steps.some((step) => !!step.scroll);

/** A screen as it was when it was recorded: drawn from what was read of it then, so it is there at once in its final state, with nothing loaded and nothing replayed. Scrolls down to the rest of it. */
function SeenScreen({ screen, seen, device, scale, from, tap }: { screen: RecordedScreen; seen: Seen; device: Device; scale: number; /** How far down the screen is shown from, and the control pressed there. */ from?: number; tap?: string }) {
  // A dialog is seen where it was in the window, and scrolls inside itself as it did; a page is seen whole, and the window scrolls down it.
  const dialog = screen.steps.length > 0;
  const high = dialog || from ? device.height : Math.max(device.height, screen.height);
  const stop = (event: { preventDefault: () => void }) => event.preventDefault();
  return (
    <div className="absolute inset-0 overflow-y-auto overflow-x-hidden rounded-[calc(var(--r-device)*0.5)] border border-border bg-surface">
      <div style={{ width: device.width * scale, height: high * scale }} onClickCapture={stop} onSubmitCapture={stop}>
        <ScreenCopy snapshot={seen.snapshot} device={device} pageHeight={high} scale={scale} known onReady={() => {}} scrolls={dialog} scrolled={from} tap={tap} />
      </div>
    </div>
  );
}

/** One screen of the flow: the prototype at its address, with the presses that open its dialog played, and the control that leaves it outlined where it is. */
export function LiveScreen({ screen, next, device, scale, src }: { screen: RecordedScreen; next: RecordedScreen | null; device: Device; scale: number; /** The frame's whole address, when it is not the prototype's own (on the canvas). */ src?: string }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(0);
  // Held back, with a spinner, until the page is where this screen is shown from (its dialog open, scrolled to the tap).
  const [landed, setLanded] = useState(false);
  const [box, setBox] = useState<{ left: number; top: number; width: number; height: number } | null>(null);
  // Only the tap that was made on this screen, whatever the order the screens are in now.
  const leaving = next?.via && next.via.from === screen.id ? next.via : null;
  const selector = leaving?.selector;
  const words = leaving?.words;
  // By what they say, not by identity: a screen drawn again (a canvas zoomed) is not looked at afresh.
  const stepsKey = JSON.stringify(screen.steps);

  // Held still: a screen is looked at as it settles, not as it comes in.
  useEffect(() => {
    const doc = loaded ? frame.current?.contentDocument : null;
    return doc ? freezeMotion(doc) : undefined;
  }, [loaded]);

  // Looked at and scrolled, not used: a layer over the frame takes every press and hover, so nothing a person does changes the page being looked at (the steps played to open a
  // dialog are the viewer's own, made inside the frame). Up and down is carried into the frame by hand, to whatever is scrolling under the pointer; sideways stays with the strip.
  const shield = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const layer = shield.current;
    if (!layer) return undefined;
    const wheel = (event: WheelEvent) => {
      if (Math.abs(event.deltaX) > Math.abs(event.deltaY)) return;
      const doc = frame.current?.contentDocument;
      const win = doc?.defaultView;
      if (!doc || !win) return;
      const rect = layer.getBoundingClientRect();
      let target: Element | null = doc.elementFromPoint((event.clientX - rect.left) / scale, (event.clientY - rect.top) / scale);
      while (target && target !== doc.documentElement && target !== doc.body) {
        if (/auto|scroll/.test(win.getComputedStyle(target).overflowY) && target.scrollHeight > target.clientHeight) break;
        target = target.parentElement;
      }
      const scrolling = target && target !== doc.documentElement && target !== doc.body ? target : doc.scrollingElement;
      scrolling?.scrollBy({ top: event.deltaY });
      event.preventDefault();
    };
    layer.addEventListener("wheel", wheel, { passive: false });
    return () => layer.removeEventListener("wheel", wheel);
  }, [scale]);

  useEffect(() => {
    const element = frame.current;
    if (!loaded || !element) return undefined;
    let stale = false;
    setLanded(false);
    let doc: Document | null = null;
    let watch: ResizeObserver | null = null;
    let timers: number[] = [];
    const later: number[] = [];
    const place = () => {
      const found = element.contentDocument;
      // A page on another address can't be looked into: its bridge says where the control is.
      if (!found) {
        if (selector) void selectorBox(element, selector).then((rect) => !stale && setBox(rect && rect.width && rect.height ? rect : null));
        return;
      }
      const control = found && selector ? findStep(found, { click: selector, words }) : null;
      const rect = control?.getBoundingClientRect();
      setBox(rect && rect.width && rect.height ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null);
    };
    void (async () => {
      await Promise.resolve();
      if (screen.steps.length) await (element.contentDocument ? replaySteps(element, screen.steps) : playAcross(element, screen.steps));
      if (stale) return;
      // A page is shown from where the press was made that leads on from it. Tried again as the page fills in (images, fonts): it can't be scrolled further than it is long yet.
      else if (leaving?.scroll && !screen.steps.length && !element.contentDocument) await playAcross(element, [], leaving.scroll);
      else if (leaving?.scroll && !screen.steps.length) {
        // At once (never eased: a page may smooth-scroll), and again as the page fills in, since it can't be scrolled further than it is long yet.
        const down = leaving.scroll;
        const scrollDown = () => {
          const where = element.contentDocument?.scrollingElement;
          if (where && Math.abs(where.scrollTop - down) > 2) where.scrollTo({ top: down, behavior: "instant" });
          else if (where) setLanded(true);
          place();
        };
        scrollDown();
        for (const ms of [100, 300, 700, 1500]) later.push(window.setTimeout(scrollDown, ms));
        later.push(window.setTimeout(() => setLanded(true), 2500));
      }
      if (!(leaving?.scroll && !screen.steps.length && element.contentDocument)) setLanded(true);
      place();
      // A page is still arriving (a dialog sliding up, fonts, images): it is looked for again as things move and settle, and where it is when scrolled.
      doc = element.contentDocument;
      for (const event of ["scroll", "transitionend", "animationend", "load"]) doc?.addEventListener(event, place, { capture: true, passive: true });
      watch = doc?.body ? new ResizeObserver(place) : null;
      if (doc?.body) watch?.observe(doc.body);
      timers = [250, 600, 1200, 2500].map((ms) => window.setTimeout(place, ms));
    })();
    return () => {
      stale = true;
      for (const event of ["scroll", "transitionend", "animationend", "load"]) doc?.removeEventListener(event, place, true);
      watch?.disconnect();
      timers.forEach(window.clearTimeout);
      later.forEach(window.clearTimeout);
    };
  }, [loaded, stepsKey, selector, words, leaving?.scroll]);

  return (
    <div className="absolute inset-0 overflow-hidden rounded-[calc(var(--r-device)*0.5)] border border-border bg-surface">
      <iframe
        ref={frame}
        title={screen.label}
        loading="lazy"
        src={src ?? withPreview(withParams(screen.url, screen.params))}
        sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"
        onLoad={() => setLoaded((now) => now + 1)}
        style={{ width: device.width, height: device.height, transform: `scale(${scale})`, transformOrigin: "top left", border: 0, opacity: landed ? 1 : 0 }}
      />
      {landed ? null : <Loading />}
      <div ref={shield} aria-hidden className="absolute inset-0 cursor-default" />
      {box ? (
        <span
          aria-hidden
          className="pointer-events-none absolute rounded-[var(--r-control)] ring-2 ring-[var(--selection)]"
          style={{ left: box.left * scale - 4, top: box.top * scale - 4, width: box.width * scale + 8, height: box.height * scale + 8 }}
        />
      ) : null}
    </div>
  );
}

/** Which breakpoint the flow is made at: one choice, as the canvas's View menu offers them. Not while recording, which is of one size. */
/** Notes for the developers: the themes wanted are chosen, and then Claude writes them. */
function NotesMenu({ writing, again, disabled, onWrite }: { writing: boolean; again: boolean; disabled: boolean; onWrite: (kinds: NoteKind[]) => void }) {
  const [open, setOpen] = useState(false);
  const [kinds, setKinds] = useState<NoteKind[]>([...NOTE_KINDS]);
  return (
    <MotionPopover
      open={open && !disabled && !writing}
      onClose={() => setOpen(false)}
      className="w-56"
      trigger={
        <IconButton tooltip={false} label="Write notes" variant="secondary" className="gap-1.5 px-3" disabled={disabled || writing} onClick={() => setOpen((value) => !value)} aria-haspopup="menu" aria-expanded={open}>
          <span aria-live="polite">{writing ? "Writing notes…" : again ? "Write again" : "Write notes"}</span>
          {writing ? null : <ChevronDownIcon className="size-3.5 text-foreground-subtle" />}
        </IconButton>
      }
    >
      <div role="menu" aria-label="Notes to write" className="flex flex-col">
        {NOTE_KINDS.map((kind) => {
          const on = kinds.includes(kind);
          return (
            <button
              key={kind}
              type="button"
              role="menuitemcheckbox"
              aria-checked={on}
              onClick={() => setKinds((now) => (now.includes(kind) ? now.filter((one) => one !== kind) : NOTE_KINDS.filter((one) => one === kind || now.includes(one))))}
              className={`${menuItem} justify-between text-foreground`}
            >
              {NOTE_LABEL[kind]}
              {on ? <CheckIcon className="text-foreground" /> : null}
            </button>
          );
        })}
        <div className="p-1 pt-2">
          <IconButton
            tooltip={false}
            label="Write"
            variant="primary"
            className="w-full px-3"
            disabled={!kinds.length}
            onClick={() => {
              setOpen(false);
              onWrite(kinds);
            }}
          >
            <span>Write</span>
          </IconButton>
        </div>
      </div>
    </MotionPopover>
  );
}

function BreakpointMenu({ devices, device, disabled, onChoose }: { devices: readonly Device[]; device: Device; disabled: boolean; onChoose: (device: Device) => void }) {
  const [open, setOpen] = useState(false);
  const Shown = deviceIcons[device.id];
  return (
    <MotionPopover
      open={open && !disabled}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      className="w-56"
      trigger={
        <IconButton label="View" tooltip={false} variant="ghost" disabled={disabled} onClick={() => setOpen((value) => canHover() || !value)} aria-haspopup="menu" aria-expanded={open}>
          <Shown />
          <ChevronDownIcon className="size-3.5 text-foreground-subtle" />
        </IconButton>
      }
    >
      <div role="menu" aria-label="View" className="flex flex-col">
        {devices.map((option) => {
          const Icon = deviceIcons[option.id];
          return (
            <button
              key={option.id}
              type="button"
              role="menuitemradio"
              aria-checked={option.id === device.id}
              onClick={() => {
                setOpen(false);
                onChoose(option);
              }}
              className={`${menuItem} justify-between text-foreground`}
            >
              <span className="flex items-center gap-2">
                <Icon />
                {option.name}
              </span>
              {option.id === device.id ? <CheckIcon className="text-foreground" /> : null}
            </button>
          );
        })}
      </div>
    </MotionPopover>
  );
}

export function FlowViewer({ open, flow, prototype, slug, device: start, devices, onSave, onDelete, onClose }: { open: boolean; /** The prototype's slug: given, notes for the developers can be written once the screens are recorded. */ slug?: string; flow: RecordedFlow | null; prototype: string; /** The breakpoint it opens on. */ device: Device; devices: readonly Device[]; onSave: (flow: RecordedFlow, device: Device, notes: NoteDraft[]) => void; /** Only for a flow already on the canvas. */ onDelete?: () => void; onClose: () => void }) {
  const [device, setDevice] = useState(start);
  const [id] = useState(() => flow?.id ?? newId());
  const [name, setName] = useState(flow?.name ?? "");
  const [screens, setScreens] = useState<RecordedScreen[]>(flow?.screens ?? []);
  const screensRef = useRef(screens);
  useEffect(() => {
    screensRef.current = screens;
  });
  const [mode, setMode] = useState<Mode>(flow?.screens.length ? "screens" : "prototype");
  const [protoShown, setProtoShown] = useState(mode === "prototype");
  const showMode = (next: Mode) => {
    if (next === "prototype") setProtoShown(true);
    setMode(next);
  };
  // Notes for the developers, written from the prototype's code for the screens as they are now: kept (as the ones left on the canvas) only when the flow is saved.
  const [notes, setNotes] = useState<NoteDraft[]>([]);
  const [writing, setWriting] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [silent, setSilent] = useState(false);
  // Taking a flow off the canvas is asked twice.
  const [sure, setSure] = useState(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const stop = useRef<ReturnType<typeof recordFrame> | null>(null);
  const [room, setRoom] = useState(0);
  const body = useRef<HTMLDivElement | null>(null);
  const measure = (element: HTMLDivElement | null) => {
    body.current = element;
  };
  useEffect(() => {
    const element = body.current;
    if (!element) return undefined;
    const watch = new ResizeObserver(() => setRoom(element.clientHeight));
    watch.observe(element);
    return () => watch.disconnect();
  }, [open, mode]);

  // The screens come in as the prototype makes them. What was pressed to come to one is kept with it, with the screen it was pressed on.
  // What each screen looked like when it was taken: held here, not kept with the flow.
  const [seenOf, setSeenOf] = useState<Record<string, Seen>>(() => Object.fromEntries((flow?.screens ?? []).flatMap((one) => (seenScreens.has(one.id) ? [[one.id, seenScreens.get(one.id)!]] : []))));
  const arrived = (state: Captured) => {
    setSilent(false);
    const made = `${state.id}-${Date.now().toString(36)}`;
    if (state.seen) {
      seenScreens.set(made, state.seen);
      setSeenOf((now) => ({ ...now, [made]: state.seen! }));
    }
    // The screen this was pressed on is shown as it was at the press, when that was scrolled down.
    if (state.leaving) {
      const left = state.leaving;
      setSeenOf((now) => {
        const last = screensRef.current[screensRef.current.length - 1];
        if (last) seenScreens.set(last.id, left);
        return last ? { ...now, [last.id]: left } : now;
      });
    }
    setScreens((now) => {
      const before = now[now.length - 1];
      // Recording more starts on the screen the last one ended on.
      if (now.length >= MOST_SCREENS || (before && sameScreen(before, state))) return now;
      const label = state.via?.words || (before ? `Screen ${now.length + 1}` : "Start");
      return [
        ...now,
        {
          id: made,
          label,
          note: "",
          url: state.url,
          params: state.params,
          height: state.height,
          steps: state.steps,
          via: state.via ? { ...state.via, from: before?.id ?? null } : null,
        },
      ];
    });
  };
  const record = () => {
    if (!frame.current) return;
    setRecording(true);
    setSilent(false);
    // A page on another address (a version running on its dev server) cannot be read from here: it watches itself and says what it reaches.
    if (frame.current.contentDocument) stop.current = recordFrame(frame.current, arrived);
    else {
      // What the page says is its path on its own server (`/`), which the studio would open on its own address: it is the screen's address on the prototype the studio serves.
      const root = prototype.split("?")[0].replace(/\/$/, "");
      stop.current = recordAcross(frame.current, (state) => arrived({ ...state, url: state.url === "/" ? `${root}/` : `${root}/?go=${state.url}` }));
    }
  };
  const finish = () => {
    stop.current?.stop();
    stop.current = null;
    setRecording(false);
    if (screens.length) setMode("screens");
  };
  useEffect(
    () => () => {
      stop.current?.stop();
    },
    [],
  );
  // A prototype that says nothing after a while isn't going to: it isn't giving the studio its first screen.
  useEffect(() => {
    if (!recording || screens.length) return undefined;
    const timer = window.setTimeout(() => setSilent(true), 8000);
    return () => window.clearTimeout(timer);
  }, [recording, screens.length]);

  const move = (at: number, by: -1 | 1) =>
    setScreens((now) => {
      const to = at + by;
      if (to < 0 || to >= now.length) return now;
      const next = [...now];
      [next[at], next[to]] = [next[to], next[at]];
      return next;
    });
  const change = (at: number, patch: Partial<RecordedScreen>) => setScreens((now) => now.map((one, index) => (index === at ? { ...one, ...patch } : one)));
  const save = () => {
    if (!screens.length) return;
    stop.current?.stop();
    onSave({ id, name: name.trim() || "Untitled flow", screens }, device, notes.filter((note) => screens.some((one) => one.id === note.screen)));
  };
  const writeNotes = async (kinds: NoteKind[]) => {
    if (!slug || !screens.length || writing || !kinds.length) return;
    setWriting(true);
    setNoteError(null);
    const told: FlowToNote = {
      kinds,
      name: name.trim() || "Untitled flow",
      screens: screens.map((one) => ({ id: one.id, label: one.label, url: one.url, params: one.params, steps: one.steps.map((step) => step.click) })),
      taps: screens.flatMap((one) => (one.via?.from ? [{ on: one.via.from, selector: one.via.selector, words: one.via.words, to: one.id }] : [])),
    };
    const result = await draftNotesForFlow(slug, told);
    setWriting(false);
    if (!result.ok) return setNoteError(result.error);
    setNotes(result.value);
    if (!result.value.length) setNoteError("Nothing in the code needed a note.");
  };
  /** The words of the control a note is pinned to. */
  const tapOf = (note: NoteDraft) => (note.selector ? screens.find((one) => one.via?.from === note.screen && one.via.selector === note.selector)?.via?.words : undefined);

  // How big a screen is drawn: as tall as the room leaves, never bigger than it really is.
  const scale = room ? Math.min(1, Math.max(0.2, (room - 144) / device.height)) : 0.5;

  // Drawn on the page itself, not inside the canvas: the canvas sits under a layer that passes clicks through and takes the wheel for its own camera. What happens here
  // is not told to the canvas through React either.
  const keep = (event: { stopPropagation: () => void }) => event.stopPropagation();
  return createPortal(
    <div style={{ display: "contents" }} onPointerDown={keep} onPointerUp={keep} onWheel={keep} onClick={keep} onDoubleClick={keep} onContextMenu={keep} onKeyDown={keep}>
      <MotionModal open={open} onClose={onClose} label="Flow" fill>
        <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border px-6">
          <input
            aria-label="Flow name"
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Untitled flow"
            className="h-8 min-w-0 flex-1 rounded-[var(--r-control)] bg-transparent px-2 text-14 font-medium text-foreground outline-none placeholder:text-foreground-subtle hover:bg-surface-inset focus:bg-surface-inset"
          />
          <BreakpointMenu
            devices={devices}
            device={device}
            disabled={recording}
            onChoose={(next) => {
              if (next.id === device.id) return;
              setDevice(next);
              // The pages were taken at the old width: they are drawn again at this one, and how tall each needs is not known until it is.
              setScreens((now) => now.map((one) => ({ ...one, height: next.height })));
            }}
          />
          <div role="radiogroup" aria-label="View" className="flex shrink-0 items-center gap-px rounded-[var(--r-full)] bg-surface-inset p-0.5">
            {(["screens", "prototype"] as const).map((one) => (
              <button
                key={one}
                type="button"
                role="radio"
                aria-checked={mode === one}
                onClick={() => showMode(one)}
                className={`h-7 cursor-default rounded-[var(--r-full)] px-3 text-12 font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${mode === one ? "bg-surface-elevated text-foreground shadow-floating" : "text-foreground-muted hover:text-foreground"}`}
              >
                {one === "screens" ? "Screens" : "Prototype"}
              </button>
            ))}
          </div>
          <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
            {onDelete ? (
              <IconButton tooltip={false} label={sure ? "Delete the flow and its screens" : "Delete flow"} variant="ghost" className="px-3" onClick={sure ? onDelete : () => setSure(true)} onBlur={() => setSure(false)}>
                <span>{sure ? "Delete?" : "Delete"}</span>
              </IconButton>
            ) : null}
            {slug && screens.length ? (
              <>
                {noteError ? (
                  <span role="alert" className="truncate text-11 text-foreground-muted">
                    {noteError}
                  </span>
                ) : null}
                <NotesMenu writing={writing} again={notes.length > 0} disabled={recording} onWrite={(kinds) => void writeNotes(kinds)} />
              </>
            ) : null}
            <IconButton tooltip={false} label="Save" variant="primary" className="px-4" disabled={!screens.length || recording} onClick={save}>
              <span>Save</span>
            </IconButton>
            <IconButton label="Close" variant="ghost" tooltipSide="below" onClick={onClose}>
              <CloseIcon className="size-4" />
            </IconButton>
          </div>
        </header>

        <div ref={measure} className="relative min-h-0 flex-1 overflow-hidden">
          {/* Both are kept drawn: the prototype keeps what a person did in it while the screens are looked at. */}
          {/* Laid out (not hidden) while the prototype is shown, so each screen is prepared as soon as it is captured: a frame in a hidden box is never loaded. */}
          <div aria-hidden={mode !== "screens"} inert={mode !== "screens"} className={`absolute inset-0 overflow-x-auto overflow-y-hidden ${mode === "screens" ? "" : "invisible"}`}>
            {screens.length ? (
              <ol className="flex h-full min-w-max items-center gap-10 px-10">
                {screens.map((screen, at) => (
                  <li key={screen.id} className="group flex shrink-0 flex-col gap-3" style={{ width: device.width * scale }}>
                    <div className="relative" style={{ width: device.width * scale, height: device.height * scale }}>
                      {seenOf[screen.id] ? <SeenScreen screen={screen} seen={seenOf[screen.id]} device={device} scale={scale} from={screens[at + 1]?.via?.from === screen.id ? screens[at + 1].via?.scroll : undefined} tap={screens[at + 1]?.via?.from === screen.id ? screens[at + 1].via?.selector : undefined} /> : <LiveScreen screen={screen} next={screens[at + 1] ?? null} device={device} scale={scale} />}
                      <div className="absolute right-2 top-2 flex items-center gap-1 opacity-0 transition-opacity duration-[var(--dur-fast)] ease-[var(--curve-standard)] focus-within:opacity-100 group-hover:opacity-100">
                        <IconButton tooltip={false} label="Move earlier" variant="secondary" size="sm" disabled={at === 0} onClick={() => move(at, -1)}>
                          <ChevronDownIcon className="size-3.5 rotate-90" />
                        </IconButton>
                        <IconButton tooltip={false} label="Move later" variant="secondary" size="sm" disabled={at === screens.length - 1} onClick={() => move(at, 1)}>
                          <ChevronDownIcon className="size-3.5 -rotate-90" />
                        </IconButton>
                        <IconButton tooltip={false} label="Remove screen" variant="secondary" size="sm" onClick={() => setScreens((now) => now.filter((_, index) => index !== at))}>
                          <CloseIcon className="size-3.5" />
                        </IconButton>
                      </div>
                    </div>
                    <div className="flex flex-col gap-1">
                      <input
                        aria-label="Screen name"
                        value={screen.label}
                        onChange={(event) => change(at, { label: event.target.value })}
                        className="h-6 w-full rounded-[var(--r-xs)] bg-transparent px-1 text-12 font-medium text-foreground outline-none hover:bg-surface-inset focus:bg-surface-inset"
                      />
                      <input
                        aria-label="Note"
                        value={screen.note}
                        onChange={(event) => change(at, { note: event.target.value })}
                        placeholder="Add a note"
                        className="h-6 w-full rounded-[var(--r-xs)] bg-transparent px-1 text-11 text-foreground-muted outline-none placeholder:text-foreground-subtle hover:bg-surface-inset focus:bg-surface-inset"
                      />
                      <span className="h-4 truncate px-1 text-11 text-foreground-subtle">{screen.via?.words ? `Tap ${screen.via.words}` : ""}</span>
                      {notes.some((note) => note.screen === screen.id) ? (
                        <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                          {notes.filter((note) => note.screen === screen.id).map((note) => (
                            <div key={note.id} className="flex items-start gap-1 rounded-[var(--r-xs)] px-1 py-1 hover:bg-surface-inset">
                              <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                                <span className="truncate text-11 text-foreground-subtle">
                                  {NOTE_LABEL[note.kind]}
                                  {tapOf(note) ? ` · ${tapOf(note)}` : ""}
                                </span>
                                <textarea
                                  aria-label="Note for developers"
                                  rows={1}
                                  value={note.text}
                                  onChange={(event) => setNotes((now) => now.map((one) => (one.id === note.id ? { ...one, text: event.target.value } : one)))}
                                  className="w-full resize-none bg-transparent text-11 text-foreground outline-none [field-sizing:content]"
                                />
                              </div>
                              <IconButton tooltip={false} label="Remove note" variant="ghost" size="sm" onClick={() => setNotes((now) => now.filter((one) => one.id !== note.id))}>
                                <CloseIcon className="size-3" />
                              </IconButton>
                            </div>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="grid h-full place-items-center">
                <div className="flex flex-col items-center gap-3">
                  <p className="text-12 text-foreground-muted">Record the prototype to capture its screens.</p>
                  <IconButton tooltip={false} label="Open the prototype" variant="secondary" className="px-4" onClick={() => showMode("prototype")}>
                    <span>Open the prototype</span>
                  </IconButton>
                </div>
              </div>
            )}
          </div>

          <div hidden={mode !== "prototype"} className="absolute inset-0 flex flex-col items-center justify-center gap-4">
            <div className="overflow-hidden rounded-[calc(var(--r-device)*0.5)] border border-border bg-surface" style={{ width: device.width * scale, height: device.height * scale }}>
              {/* Loaded when the prototype is first shown, not each time a saved flow is opened on its screens. */}
              {protoShown ? (
                <iframe
                  ref={frame}
                  title="Prototype"
                  src={withPreview(prototype)}
                  sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"
                  style={{ width: device.width, height: device.height, transform: `scale(${scale})`, transformOrigin: "top left", border: 0 }}
                />
              ) : null}
            </div>
            <div className="flex h-8 items-center gap-3">
              {recording ? (
                <>
                  <span aria-live="polite" className="flex items-center gap-2 text-12 text-foreground-muted">
                    <span aria-hidden className="size-2 rounded-full bg-destructive" />
                    {silent ? "The first screen hasn't come through. Stop, and try recording again." : screens.length ? `${screens.length} ${screens.length === 1 ? "screen" : "screens"}` : "Recording"}
                  </span>
                  <IconButton tooltip={false} label="Capture this screen" variant="secondary" className="px-4" onClick={() => void stop.current?.capture()}>
                    <span>Capture</span>
                  </IconButton>
                  <IconButton tooltip={false} label="Stop" variant="secondary" className="px-4" onClick={finish}>
                    <span>Stop</span>
                  </IconButton>
                </>
              ) : (
                <IconButton tooltip={false} label="Record" variant="primary" className="px-4" onClick={record}>
                  <span>{screens.length ? "Record more" : "Record"}</span>
                </IconButton>
              )}
            </div>
          </div>
        </div>
      </MotionModal>
    </div>,
    document.body,
  );
}
