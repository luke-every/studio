import { selectorFor } from "@/lib/edit-dom";
import { snapshotOfDocument, type Snapshot } from "@/lib/dom-snapshot";
import { pressedOf, settle, wordsOf, type Step } from "@/lib/state-replay";

/**
 * Recording a flow, in a page on the studio's own address (a pushed version, `/p/<slug>/<version>`). A screen is not a picture of the page: it is where the prototype is,
 * which is its address (the conventions have a prototype write its place there as it moves), or a dialog that has opened on one, which is that address and the few presses
 * since that reach it. Both are drawn live afterwards, so nothing is stored of how a screen looks, and nothing can disagree with it.
 */
/** What was pressed to come to a screen. */
export type Via = { words: string; selector: string; /** How far down the page was when it was pressed. */ scroll?: number };
export type Captured = {
  id: string;
  /** A new address, or a dialog opened on the same one. */
  kind: "page" | "overlay";
  /** The page's path, and the parameters of its address that are the prototype's own. */
  url: string;
  params: Record<string, string>;
  /** The page's whole height: what its scrolling needs, a dialog's own scrolling included. */
  height: number;
  /** For a dialog: the presses since the address was reached that open it. A page has none. */
  steps: Step[];
  via: Via | null;
  /** The screen as it was when taken, so the studio shows it as it was at once, with nothing to load or replay. Not kept: a flow that is opened again reads its screens as it does any. */
  seen?: Seen;
  /** The screen this was pressed on, as it was when pressed (scrolled down, its fixed bars where they were): read at the press, as the page changes after it. Only when it was scrolled. */
  leaving?: Seen;
};
/** A page read as a copy, with the address it was on (its fonts are asked for through the studio). */
export type Seen = { snapshot: Snapshot; origin: string };

/** The most screens one recording keeps: past that, a person has forgotten to stop. */
export const MOST_SCREENS = 40;
const MOST_HEIGHT = 6000;
/** A press counts as what led to a screen only if the screen came soon after it. */
const SOON_MS = 6000;

/** What isn't the prototype's own in an address: how the studio asks for a preview. */
const NOISE = /^(preview|studio.*|_rsc)$/;
const OVERLAYS = '[role="dialog"], [role="alertdialog"], [aria-modal="true"], dialog[open]';

function addressOf(win: Window) {
  const params: Record<string, string> = {};
  new URLSearchParams(win.location.search).forEach((value, key) => {
    if (!NOISE.test(key)) params[key] = value;
  });
  return { url: win.location.pathname, params };
}
const keyOf = (where: { url: string; params: Record<string, string> }) => `${where.url}?${new URLSearchParams(Object.entries(where.params).sort()).toString()}`;

/** The dialogs showing now. */
function overlaysOf(doc: Document) {
  const win = doc.defaultView;
  if (!win) return [];
  return [...doc.querySelectorAll(OVERLAYS)].filter((one) => {
    const box = one.getBoundingClientRect();
    const style = win.getComputedStyle(one);
    return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && Number(style.opacity) > 0.05;
  });
}

/** How tall the page needs to be to show all of it: its own scrolling, and a dialog's (which scrolls inside itself and adds nothing to the page's). */
function heightOf(doc: Document, overlays: Element[]) {
  const win = doc.defaultView;
  // With a dialog open the page behind it is out of reach (the dialog holds the scroll), so the screen is the window, and a dialog fixed to its bottom edge is at the bottom of what is seen.
  let height = overlays.length && win ? win.innerHeight : Math.max(doc.documentElement.scrollHeight, doc.body?.scrollHeight ?? 0);
  if (win) {
    for (const overlay of overlays) {
      for (const one of [overlay, ...overlay.querySelectorAll("*")]) {
        const extra = one.scrollHeight - one.clientHeight;
        if (extra > 8 && /auto|scroll/.test(win.getComputedStyle(one).overflowY)) height = Math.max(height, win.innerHeight + extra);
      }
    }
  }
  return Math.min(MOST_HEIGHT, Math.ceil(height));
}

/** Waits for what is moving on the page to stop (a transition, a slide in, a fade). Ones that never end (a spinner) are not waited for. */
async function still(doc: Document, most = 3000) {
  const end = performance.now() + most;
  for (;;) {
    const moving = doc.getAnimations().filter((one) => one.playState === "running" && Number.isFinite(one.effect?.getComputedTiming().endTime ?? Infinity));
    const left = end - performance.now();
    if (!moving.length || left <= 0) break;
    await Promise.race([Promise.all(moving.map((one) => one.finished.catch(() => undefined))), new Promise((done) => setTimeout(done, left))]);
  }
  // One more frame, for what the last of them set going.
  await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
}

/**
 * What a screen says, briefly: its headings, and failing those its words. A dialog of several steps has the same selector at each, so it is told apart by this; and a choice made
 * on a screen (an option ticked, a button that turns on) changes its look and its address but not what it says, so is not taken for a new screen.
 */
const wordsIn = (roots: Element[]) =>
  roots
    .map((root) => {
      const heads = [...root.querySelectorAll('h1, h2, h3, h4, [role="heading"]')].map((one) => (one.textContent ?? "").replace(/\s+/g, " ").trim()).filter(Boolean);
      if (heads.length) return heads.join("|");
      const text = (root.textContent ?? "").replace(/\s+/g, " ").trim();
      return `${text.length}:${text.slice(0, 60)}:${text.slice(-60)}`;
    })
    .join("||");

/** The page being recorded, as the recorder asks for it: its document and window now (they change when it loads again), whoever holds them. */
export type RecordHost = { doc: () => Document | null; win: () => (Window & typeof globalThis) | null; /** Where the page is read as a copy, when it can be: the studio's own document for a frame it can see, the page's own inside a page on another address. */ host?: Document };

/**
 * Records what is done in a page until `stop` is called, from the studio into a page it can see (`recordFrame`) or from inside a page on another address,
 * which tells the studio what it finds (see `comment-bridge.ts`). `onLoad` is told how to hear of the page loading again, if the page can say so.
 * `capture` takes the screen the page is on now, whether or not anything looked new: for a state the recorder
 * didn't see (a dialog's second step that kept its selector and most of its words).
 */
export function recordPage(host: RecordHost, emit: (state: Captured) => void, onLoad?: (loaded: () => void) => () => void) {
  let count = 0;
  let live = true;
  let busy = false;
  const seenOf = async (doc: Document, win: Window & typeof globalThis): Promise<Seen | undefined> => {
    if (!host.host) return undefined;
    try {
      return { snapshot: await snapshotOfDocument(doc, win, host.host, { width: win.innerWidth }), origin: win.location.origin };
    } catch {
      return undefined;
    }
  };
  // Where the prototype is, and which dialog is open on it, as last told.
  let here = "";
  let open = "";
  // What the open dialog said when it was last taken as a screen: a press that leaves it saying something else is a new screen.
  let openWords = "";
  // What the page said when its address was last taken as a screen.
  let hereWords = "";
  // The presses since the address was reached, and the last one, which is what led to the next screen if one comes soon.
  let since: Step[] = [];
  let pressed: { via: Via; at: number; seen?: Promise<Seen | undefined> } | null = null;
  let watched: Document | null = null;

  // A press or a capture asked for while a screen is being read is read afterwards: that screen is the one it led to, and it is not lost. A poll is not kept, as the next one comes round.
  let again: "press" | "force" | null = null;
  const read = async (how: "poll" | "press" | "force" = "poll") => {
    const doc = host.doc();
    const win = host.win();
    if (!live || !doc || !win || count >= MOST_SCREENS) return;
    if (busy) {
      if (how !== "poll") again = how;
      return;
    }
    // A page that loaded again is a new document: its presses are heard from here on.
    if (doc !== watched) attach();
    // A frame starts as a blank page before its own loads.
    if (doc.URL === "about:blank" || doc.readyState !== "complete") return;
    busy = true;
    try {
      await doc.fonts?.ready;
      await still(doc);
      const where = addressOf(win);
      const overlays = overlaysOf(doc);
      const shown = overlays.map((one) => selectorFor(one)).join("|");
      const said = wordsIn(overlays);
      const spoken = wordsIn(doc.body ? [doc.body] : []);
      const via = pressed && Date.now() - pressed.at < SOON_MS ? pressed.via : null;
      const leaving = pressed && via ? await pressed.seen : undefined;
      if (keyOf(where) !== here && how !== "force" && here && spoken === hereWords) {
        // The address moved but the page says the same (an answer chosen, written into it): the same screen, as it was first reached.
        here = keyOf(where);
      } else if (keyOf(where) !== here) {
        // A new address: a screen of its own, with a recipe of its own from here.
        here = keyOf(where);
        hereWords = spoken;
        open = shown;
        openWords = said;
        since = [];
        pressed = null;
        emit({ id: `state-${++count}`, kind: "page", ...where, height: heightOf(doc, overlays), steps: [], via, leaving, seen: await seenOf(doc, win) });
      } else if ((shown && (shown !== open || (how === "press" && said !== openWords))) || how === "force") {
        // A dialog opened on the same address (or went on to its next step): the address, and the presses that reach it.
        open = shown;
        openWords = said;
        pressed = null;
        emit({ id: `state-${++count}`, kind: "overlay", ...where, height: heightOf(doc, overlays), steps: [...since], via, leaving, seen: await seenOf(doc, win) });
      } else open = shown;
    } catch (error) {
      console.warn("[studio] A screen couldn't be recorded:", error);
    } finally {
      busy = false;
      const next = again;
      again = null;
      if (next) void read(next);
    }
  };

  const click = (event: MouseEvent) => {
    // Not `instanceof Element`: the target belongs to the frame's window, whose `Element` is not the studio's.
    const target = event.target as Element | null;
    if (!event.isTrusted || !live || target?.nodeType !== 1) return;
    const doc = target.ownerDocument;
    const control = pressedOf(target);
    const scroll = Math.round(doc.scrollingElement?.scrollTop ?? 0);
    const step: Step = { click: selectorFor(control), words: wordsOf(control), ...(scroll > 0 ? { scroll } : {}) };
    since.push(step);
    // Read now, before the press changes the page: the copy of a screen shown from partway down (the bar that follows the page is where it was).
    const win = doc.defaultView as (Window & typeof globalThis) | null;
    pressed = { via: { words: step.words ?? "", selector: step.click, ...(scroll > 0 ? { scroll } : {}) }, at: Date.now(), ...(scroll > 0 && win ? { seen: seenOf(doc, win) } : {}) };
    void settle(doc, 500, 3000).then(() => read("press"));
  };
  const attach = () => {
    watched?.removeEventListener("click", click, true);
    watched = host.doc();
    watched?.addEventListener("click", click, true);
  };
  attach();
  // A prototype writes its place into its address with replaceState, which tells nobody: so it is looked at, as well as after each press and each load.
  const timer = window.setInterval(() => void read(), 300);
  const loaded = () => {
    attach();
    void read();
  };
  const unload = onLoad?.(loaded);
  void read();

  const stop = () => {
    live = false;
    window.clearInterval(timer);
    watched?.removeEventListener("click", click, true);
    unload?.();
  };
  const capture = async () => {
    // One already being read finishes first.
    for (let waited = 0; busy && waited < 40; waited++) await new Promise((done) => setTimeout(done, 50));
    await read("force");
  };
  return { stop, capture };
}

/** Records what is done in a frame on the studio's own address, until `stop` is called. */
export function recordFrame(frame: HTMLIFrameElement, emit: (state: Captured) => void) {
  return recordPage(
    { doc: () => frame.contentDocument, win: () => frame.contentWindow as (Window & typeof globalThis) | null, host: document },
    emit,
    (loaded) => {
      frame.addEventListener("load", loaded);
      return () => frame.removeEventListener("load", loaded);
    },
  );
}
