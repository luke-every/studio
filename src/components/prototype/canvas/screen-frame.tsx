import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { donate, followCopy, followMade, useLoadTurn, useScreenCopy } from "@/lib/screen-copies";
import { ScreenCopy } from "../screen-copy";
import type { Device } from "@/lib/phone";
import { playAcross, type FramePage } from "../frame-page";
import { applyEmbed, freezeMotion } from "@/lib/embed";
import { replaySteps, type Step } from "@/lib/state-replay";
import { SCREEN_SCALE, MEASURE_AT_MS, READY_AFTER_LOAD_MS, GIVE_UP_MS, MAX_PAGE } from "./constants";

/**
 * What a screen is drawn with: the page running in a frame, or (when copies are on and the page can be read) a static
 * copy of it. While a copy is being read the screen is a placeholder, and a page that can't be read stays live.
 */
export function ScreenSurface({ asCopies, copyHeight = 0, live, interactive, onLeave, known, rank, registerCopy, components, held = false, pending = false, follow, made, scrolled = 0, tap, ...frame }: { /** How far down its page the screen is shown from, and the control pressed there (see `ScreenCopy`). */ scrolled?: number; tap?: string; /** A variant the studio is still copying the code of: a placeholder that breathes, nothing loaded and nothing to pick from. */ pending?: boolean; /** A component made on the canvas: drawn from its own file, laid out by the studio (see `followMade`), with no page of it running. One that turns out not to be (a fork of a production component) is followed instead. */ made?: { slug: string; id: string }; /** A page that changes as it is worked on (a component made on the canvas, on its dev server): it stays live, out of sight, and its copy is read again each time it changes. Where the studio reaches its files. */ follow?: string; /** Made by the one-app page: nothing to load here, only to wait for the copy. */ held?: boolean; /** Names to take as components in this screen's copy (a component put on the canvas). */ components?: string[]; asCopies: boolean; /** See `keyOf` in screen-copies.ts. */ copyHeight?: number; live: boolean; interactive: boolean; onLeave: () => void; known: boolean; /** How far this screen is from the middle of the view: read nearest first. */ rank?: () => number; registerCopy: (page: FramePage | null) => void } & Omit<React.ComponentProps<typeof ScreenFrame>, "interactive" | "onLeave" | "donate">) {
  // The selected screen is the one being worked on, so it is the page itself.
  const wantsCopy = asCopies && !live;
  const copy = useScreenCopy(frame.src, frame.device.width, wantsCopy, copyHeight);
  const { src, device } = frame;
  const [notMade, setNotMade] = useState(false);
  const fromFile = wantsCopy && made && !notMade && copy?.state !== "unavailable" ? made : undefined;
  // Read at the width it is first drawn at: the copy lays itself out at any other (see `styled`), so a resize reads nothing.
  const firstWidth = useRef(device.width);
  const [madeSlug, madeId] = [fromFile?.slug, fromFile?.id];
  useEffect(() => (madeSlug && madeId ? followMade(src, firstWidth.current, madeSlug, madeId, () => setNotMade(true)) : undefined), [src, madeSlug, madeId]);
  const followTo = wantsCopy && follow && !fromFile ? follow : undefined;
  const [followed, setFollowed] = useState<HTMLIFrameElement | null>(null);
  useEffect(() => (followed && followTo ? followCopy(src, device.width, followed, followTo) : undefined), [followed, followTo, src, device.width]);
  // While copies are wanted the page that is already there offers itself to be read, once it has loaded and settled.
  const names = components?.join("\u0000");
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const offer = useCallback((element: HTMLIFrameElement) => donate(src, device.width, element, components, copyHeight, rank?.() ?? 0), [src, device.width, names, copyHeight]);
  // A state read inside its page says whether its presses were all played, as a frame that replays them does.
  const reached = copy?.reached;
  const told = frame.onReplayed;
  useEffect(() => {
    if (reached !== undefined) told?.(reached);
  }, [reached, told]);
  // Its page is loaded to be copied only when it is its turn (see `useLoadTurn`): one screen of each address, a few at a time, nearest first.
  const hasCopy = copy?.state === "ready" && !!copy.snapshot;
  const waits = !fromFile && !followTo && wantsCopy && !held && !hasCopy && copy?.state !== "unavailable";
  const turn = useLoadTurn(src, waits, () => rank?.() ?? 0);
  // Waiting doesn't hold the canvas up: after as long as a page that never loads is given, it is there as its placeholder, and its copy fades in when it comes.
  const readyNow = useRef(frame.onReady);
  useEffect(() => {
    readyNow.current = frame.onReady;
  });
  const queued = waits && !turn;
  useEffect(() => {
    if (!queued) return undefined;
    const timer = window.setTimeout(() => readyNow.current(), GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [queued]);
  if (pending) return <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] border border-border bg-surface-hover pulse-soft" />;
  if (fromFile) {
    return hasCopy && copy?.snapshot ? (
      <ScreenCopy snapshot={copy.snapshot} device={device} pageHeight={frame.pageHeight} scale={SCREEN_SCALE} known={known} scrolled={scrolled} tap={tap} onReady={frame.onReady} onMeasured={frame.onMeasured} register={registerCopy} />
    ) : (
      <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] border border-border bg-surface-hover pulse-soft" />
    );
  }
  if (followTo) {
    // The copy is what is seen (sharp at any zoom); the page under it is what keeps it up to date.
    return (
      <>
        <div aria-hidden={hasCopy} className={`absolute left-0 top-0 ${hasCopy ? "pointer-events-none opacity-0" : ""}`}>
          <ScreenFrame {...frame} interactive={interactive} onLeave={onLeave} donate={setFollowed} />
        </div>
        {hasCopy && copy?.snapshot ? <ScreenCopy snapshot={copy.snapshot} device={device} pageHeight={frame.pageHeight} scale={SCREEN_SCALE} known={known} scrolled={scrolled} tap={tap} onReady={frame.onReady} onMeasured={frame.onMeasured} register={registerCopy} /> : null}
      </>
    );
  }
  if (wantsCopy && hasCopy && copy?.snapshot) {
    return <ScreenCopy snapshot={copy.snapshot} device={device} pageHeight={frame.pageHeight} scale={SCREEN_SCALE} known={known} scrolled={scrolled} tap={tap} onReady={frame.onReady} onMeasured={frame.onMeasured} register={registerCopy} />;
  }
  // Its copy is on its way from the one app: no page of its own is loaded meanwhile, and the screen breathes as a frame's placeholder does.
  if ((held && wantsCopy && copy?.state !== "unavailable") || queued) return <span aria-hidden className="pointer-events-none absolute inset-0 rounded-[inherit] border border-border bg-surface-hover pulse-soft" />;
  return <ScreenFrame {...frame} interactive={interactive} onLeave={onLeave} donate={wantsCopy && copy?.state !== "unavailable" ? offer : undefined} />;
}

/**
 * One screen, live, at the phone's own size and scaled down. The canvas
 * mounts it once its room has settled; it shows in the reveal after that.
 */
export function ScreenFrame({
  src,
  device,
  pageHeight,
  onMeasured,
  onReady,
  register,
  interactive = false,
  onLeave,
  donate,
  replay,
  still = false,
  onReplayed,
  scroll,
}: {
  /** A state of a screen: what is pressed, in order, once the page has loaded, before it is read as a copy (see `replaySteps`). */
  replay?: Step[];
  /** Held still: its animations and transitions are over as they begin (a recorded flow's screens, which are looked at, not watched coming in). */
  still?: boolean;
  /** Told once whether the steps were all played: false when something they press wasn't there. */
  onReplayed?: (reached: boolean) => void;
  /** How far down the page is shown from: where a press was made that led away from this screen. */
  scroll?: number;
  src: string;
  device: Device;
  /** The page takes the pointer, as in a window of its own (the screen is being used where it stands). */
  interactive?: boolean;
  /** Told when the page asks to be left (Escape, in a page the studio can reach into). */
  onLeave?: () => void;
  /** Offers this frame to be read as a static copy, once it has loaded and settled. */
  donate?: (frame: HTMLIFrameElement) => void;
  /** How tall the page is drawn, in its own pixels. */
  pageHeight: number;
  /** Told how tall the page turns out to be, if that matters: it is measured shortly after it loads, and once more later. */
  onMeasured?: (height: number) => void;
  /** Told once the page has loaded and settled, which is when it is fit to be seen. */
  onReady: () => void;
  register: (element: HTMLIFrameElement | null) => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [loaded, setLoaded] = useState(0);
  // Whether the page is on another address (a live version's dev server), which can't be read from here.
  const [across, setAcross] = useState(false);

  useEffect(() => {
    register(frame.current);
    return () => register(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useLayoutEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!loaded || !doc) return undefined;
    const undo = [applyEmbed(doc), ...(still ? [freezeMotion(doc)] : [])];
    return () => undo.forEach((one) => one());
  }, [loaded, still]);

  // A screen on the canvas is a picture of its page, not somewhere to scroll: a wheel or swipe that lands inside it
  // (Safari sends them in, whatever pointer-events says) moves nothing there and is handed to the canvas as its own.
  useEffect(() => {
    const element = frame.current;
    const doc = element?.contentDocument;
    // Not while the screen is being used: then a wheel is the page's own.
    if (!loaded || interactive || !element || !doc) return undefined;
    const onWheel = (event: WheelEvent) => {
      event.preventDefault();
      event.stopPropagation();
      const rect = element.getBoundingClientRect();
      const scale = rect.width / element.offsetWidth;
      element.dispatchEvent(
        new WheelEvent("wheel", {
          bubbles: true,
          cancelable: true,
          deltaX: event.deltaX,
          deltaY: event.deltaY,
          deltaMode: event.deltaMode,
          ctrlKey: event.ctrlKey,
          metaKey: event.metaKey,
          clientX: rect.left + event.clientX * scale,
          clientY: rect.top + event.clientY * scale,
        }),
      );
    };
    doc.addEventListener("wheel", onWheel, { passive: false, capture: true });
    return () => doc.removeEventListener("wheel", onWheel, { capture: true });
  }, [loaded, interactive]);

  // Escape (or ⌘I) leaves a screen that is being used, from inside its page when that can be reached.
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!interactive || !loaded || !doc) return undefined;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") onLeave?.();
      // ⌘I is the canvas's key for using a screen, so it ends it from in here too, where the keys go while the page has them.
      else if (event.code === "KeyI" && (event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && !event.repeat) {
        event.preventDefault();
        onLeave?.();
      }
    };
    doc.addEventListener("keydown", onKey);
    return () => doc.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [interactive, loaded]);

  // Offered to be read as a copy once the page is there and has settled; at once if it has settled already.
  const settled = useRef(false);
  // The steps are played once for this frame, and whoever comes after (the page loading again as a press goes to another page) waits for the same run.
  const replaying = useRef<Promise<boolean> | null>(null);
  useEffect(() => {
    if ((!donate && !replay?.length && !scroll) || !loaded) return undefined;
    let stale = false;
    const timer = window.setTimeout(async () => {
      const element = frame.current;
      if (!element) return;
      if (replay?.length) {
        replaying.current ??= (element.contentDocument ? replaySteps(element, replay) : playAcross(element, replay)).then((reached) => {
          onReplayed?.(reached);
          return reached;
        });
        await replaying.current;
      }
      // Shown from where the press was made that led on from it; a dialog's page behind it was scrolled by the steps.
      if (!stale && scroll && !replay?.length) {
        if (element.contentDocument) element.contentDocument.scrollingElement?.scrollTo(0, scroll);
        else await playAcross(element, [], scroll);
      }
      if (!stale && frame.current) donate?.(frame.current);
    }, settled.current ? 0 : READY_AFTER_LOAD_MS + 100);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [donate, loaded]);

  useEffect(() => {
    if (!loaded || !onMeasured) return undefined;
    const timers = MEASURE_AT_MS.map((ms) =>
      window.setTimeout(async () => {
        const element = frame.current;
        // A page on a dev server of its own can't be looked into from here, so it is asked (see `measureAcross`).
        const found = element ? (element.contentDocument ? measurePage(element, device.height) : await measureAcross(element, device.height)) : 0;
        if (found) onMeasured(Math.min(MAX_PAGE, found));
      }, ms),
    );
    return () => timers.forEach(window.clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  // Ready a moment after it loads, or after long enough without: a slow page doesn't hold the others back.
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (loaded) settled.current = true;
      onReady();
    }, loaded ? READY_AFTER_LOAD_MS : GIVE_UP_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loaded]);

  return (
    <>
    {/* Until its page has loaded: a placeholder the size of the screen, a faint fill inside an edge, breathing. It goes
        the moment the page is there, fading away over it, and a page that is already there never has one. */}
    <span
      aria-hidden
      className={`pointer-events-none absolute inset-0 z-[var(--z-raised)] rounded-[inherit] border border-border bg-surface-hover transition-opacity duration-[var(--fade-duration)] ease-[var(--fade-curve)] ${loaded ? "opacity-0" : "pulse-soft"}`}
    />
    <iframe
      ref={frame}
      src={src}
      title="Screen"
      tabIndex={-1}
      // Nothing inside it is to be used here. `pointer-events` stops at the frame's edge: the page inside is its own
      // document, and Safari scrolls a carousel in it straight from a swipe. Inert reaches the page too. It also hides
      // the page from `elementFromPoint`, which comments need: the studio lifts it for the moment it reads a page it
      // can see into (`frame-page.ts`), but a page on another address reads itself, so that one is left to the layer
      // over it (in `FlowCanvas`) and isn't made inert.
      inert={!across && !interactive}
      onLoad={() => {
        setAcross(!frame.current?.contentDocument);
        setLoaded((count) => count + 1);
      }}
      // A page whose colour scheme differs from the studio's is given an opaque backdrop by the browser; the stage's is light, so its frame says so and stays clear.
      style={{ width: device.width, height: pageHeight, transform: `scale(${SCREEN_SCALE})`, colorScheme: device.id === "stage" ? "light" : undefined }}
      className={`${interactive ? "" : "pointer-events-none"} block origin-top-left border-0`}
      sandbox="allow-scripts allow-forms allow-same-origin"
    />
    </>
  );
}

/**
 * The same, for a page on another address: the frame is set to a phone's height and the page is asked, with a message,
 * how tall it is (the prototype answers; see studio-measure.ts in its `src/lib`). A page that doesn't answer is left at a phone's height.
 */
export function measureAcross(frame: HTMLIFrameElement, phone: number) {
  return new Promise<number>((resolve) => {
    const page = frame.contentWindow;
    if (!page) return resolve(0);
    const was = frame.style.height;
    frame.style.height = `${phone}px`;
    const done = (height: number) => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timer);
      frame.style.height = was;
      resolve(height);
    };
    const onMessage = (event: MessageEvent) => {
      if (event.source === page && event.data?.type === "studio:size" && typeof event.data.height === "number") done(event.data.height);
    };
    const timer = window.setTimeout(() => done(0), 800);
    window.addEventListener("message", onMessage);
    page.postMessage({ type: "studio:measure" }, "*");
  });
}

/**
 * How tall a screen's whole page is, laid out as on the phone it stands for. It is measured with the frame at the
 * phone's height (set and put back before anything is drawn), so a page that grows with its window can't feed on itself.
 */
export function measurePage(frame: HTMLIFrameElement, phone: number) {
  const doc = frame.contentDocument;
  if (!doc?.body) return 0;
  const was = frame.style.height;
  frame.style.height = `${phone}px`;
  const height = pageHeightOf(doc);
  frame.style.height = was;
  return height;
}

/**
 * Most pages scroll the document; an app-like one is pinned to the screen and scrolls a box inside it (a sheet, a
 * results page), so its document is always a phone tall. Then it is the screen plus whatever that box holds below the
 * fold: drawn that tall, the box has room for all of it. The box is the one in front, under the middle of the screen,
 * not a page further back (a homepage under a quiz) nor a list or carousel inside it.
 *
 * Drawn taller than a phone, anything made at least as tall as the screen (`min-h-screen`, `min-h-full`) would stretch
 * with it and push what follows down, so it is kept at its phone height first.
 */
export function pageHeightOf(doc: Document) {
  const win = doc.defaultView!;
  let box: Element | null = null;
  for (let element = doc.elementFromPoint(win.innerWidth / 2, win.innerHeight / 2); element && element !== doc.body && element !== doc.documentElement; element = element.parentElement) {
    if (element.clientHeight < win.innerHeight / 2 || element.scrollHeight <= element.clientHeight) continue;
    if (!/auto|scroll/.test(win.getComputedStyle(element).overflowY)) continue;
    box = element;
    break;
  }
  const screen = box ? box.clientHeight : win.innerHeight;
  for (const element of (box ?? doc.body).querySelectorAll<HTMLElement>("*")) {
    // A percentage is given back as one, not in pixels: it is of the parent's height.
    const given = win.getComputedStyle(element).minHeight;
    const least = given.endsWith("%") ? (parseFloat(given) / 100) * (element.parentElement?.clientHeight ?? 0) : parseFloat(given);
    if (least >= screen - 1) element.style.setProperty("min-height", `${least}px`, "important");
  }
  const hidden = box ? box.scrollHeight - box.clientHeight : 0;
  return Math.max(doc.documentElement.scrollHeight, win.innerHeight + hidden);
}
