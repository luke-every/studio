"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { askOf, bridgeOf, designSystemNames } from "@/components/prototype/frame-page";
import { snapshotOf, snapshotOfDocument, type Snapshot } from "@/lib/dom-snapshot";
import { TERMINAL_HOST } from "@/lib/terminal";
import type { Step } from "@/lib/state-replay";
import { loadQueue } from "@/lib/load-queue";
import { LOCAL_STUDIO } from "@/lib/local-mode";

/**
 * Static copies of the canvas's screens (see dom-snapshot.ts).
 *
 * A screen that is live and loaded on the canvas is read where it stands (`donate`): no second load, no waiting for a
 * page to settle again. The reads are done one after another, with the page left to breathe between them, and what has been
 * read is kept for the session, so switching to copies and back costs nothing the second time. A page the studio can't
 * read (it is on another port) comes back `unavailable`, and its screen stays live.
 */

export type Copy = { state: "reading" | "ready" | "unavailable"; snapshot?: Snapshot; error?: string; /** Whether the design system's component names were known when it was read: without them it has no components in it. */ named?: boolean; /** For a state of a screen: whether the presses that reach it were all played (false: the page has changed since). */ reached?: boolean };

const copies = new Map<string, Copy>();
const listeners = new Map<string, Set<() => void>>();
const jobs: { key: string; frame: HTMLIFrameElement; generation: number; components?: string[]; /** Lower is read first. */ rank: number }[] = [];
/** A copy styled by its page's own stylesheet (see `Snapshot.css`) serves every width of its screen: kept by address alone. */
const styled = new Map<string, Copy>();
const fontsAdded = new Set<string>();
let draining = false;
/** Counts how often everything was forgotten, so a read that was under way then isn't kept. */
let generation = 0;

// `height`: for a screen whose height is its own to be given (a flow's, pulled taller by hand), the copy is of the page at that height; 0 for the rest.
const keyOf = (src: string, width: number, height = 0) => `${width}x${height}|${src}`;
const tell = (key: string) => listeners.get(key)?.forEach((listener) => listener());
const addressOf = (key: string) => key.slice(key.indexOf("|") + 1);
const put = (key: string, copy: Copy) => {
  copies.set(key, copy);
  if (copy.state === "ready" && copy.snapshot?.css) {
    const address = addressOf(key);
    styled.set(address, copy);
    // Every width of the screen is now drawn from it.
    for (const other of listeners.keys()) if (addressOf(other) === address) tell(other);
  } else tell(key);
};
/** Whether a copy of `src` that lays itself out at any width already exists, so no other width needs reading. */
export const hasStyledCopy = (src: string) => styled.has(src);

/** A page's fonts belong to the document that shows its copies, once however many screens use them. */
export function addFonts(css: string) {
  if (!css || fontsAdded.has(css)) return;
  fontsAdded.add(css);
  const style = document.createElement("style");
  style.dataset.studioCopyFonts = "";
  style.textContent = css;
  document.head.appendChild(style);
}

async function drain() {
  if (draining) return;
  draining = true;
  while (jobs.length) {
    // What is nearest the middle of the view goes first.
    jobs.sort((a, b) => a.rank - b.rank);
    const job = jobs.shift()!;
    // Gone before its turn (its screen was drawn another way): forgotten, so whichever frame is there next can be read.
    if (!job.frame.isConnected) {
      copies.delete(job.key);
      tell(job.key);
      continue;
    }
    try {
      // The names are taken once, before the read: a copy read without them is marked so, even if they arrive while it is being read.
      const names = [...(designSystemNames() ?? []), ...(job.components ?? [])];
      const snapshot = await snapshotOf(job.frame, { components: names.length ? names : null });
      if (job.generation === generation) {
        addFonts(snapshot.fonts);
        addFonts(snapshot.hoisted ?? "");
        put(job.key, { state: "ready", snapshot, named: names.length > 0 });
      }
    } catch (error) {
      if (job.generation === generation) put(job.key, { state: "unavailable", error: error instanceof Error ? error.message : "Couldn't read the page." });
    }
    // The page is left to breathe between screens.
    await new Promise((done) => setTimeout(done, 0));
  }
  draining = false;
}

/** Reads a live, loaded frame into the copy of `src` at `width`, unless that is already being or has been done. */
/** `components`: names to take as components in the copy besides the design system's (a component put on the canvas is one, whatever the page calls it). */
export function donate(src: string, width: number, frame: HTMLIFrameElement, components?: string[], height = 0, rank = 0) {
  const key = keyOf(src, width, height);
  if (copies.has(key) || styled.has(src)) return;
  put(key, { state: "reading" });
  jobs.push({ key, frame, generation, components, rank });
  void drain();
}

/**
 * Keeps the copy of a live page on another address in step with it: read through its bridge now, and again each time the page says it changed (its code was
 * changed, or it was edited). The old copy stays until the new one is ready. `to` is where the studio reaches the page's files. Returns a stop.
 */
export function followCopy(src: string, width: number, frame: HTMLIFrameElement, to: string) {
  let stopped = false;
  let reading = false;
  let again = false;
  const read = async () => {
    if (reading) return void (again = true);
    reading = true;
    try {
      if (!(await bridgeOf(frame.contentWindow, 4000))) throw new Error("The page can't be read from the studio.");
      const names = designSystemNames() ?? [];
      const answer = await askOf<{ snapshot: Snapshot; origin: string } | null>(frame.contentWindow, { what: "snapshot", components: names.length ? names : undefined }, 40000, null);
      if (!stopped && answer?.snapshot) seedCopy(src, width, answer.snapshot, { from: answer.origin, to });
    } catch {
      // Not read this time: the copy there is kept, or the page itself stays in view.
    }
    reading = false;
    if (again && !stopped) {
      again = false;
      void read();
    }
  };
  const onMessage = (event: MessageEvent) => {
    if (event.source === frame.contentWindow && event.data?.type === "studio:page:changed") void read();
  };
  window.addEventListener("message", onMessage);
  void read();
  return () => {
    stopped = true;
    window.removeEventListener("message", onMessage);
  };
}

/** One stream of changes per prototype from the helper (see `/made/watch`), shared by every component made on its canvas. */
const madeStreams = new Map<string, { source: EventSource; listeners: Set<(ids: string[]) => void> }>();
function onMadeChange(slug: string, listener: (ids: string[]) => void) {
  let stream = madeStreams.get(slug);
  if (!stream) {
    const source = new EventSource(`http://${TERMINAL_HOST}/made/watch?slug=${encodeURIComponent(slug)}`);
    stream = { source, listeners: new Set() };
    const own = stream;
    source.onmessage = (event) => {
      let ids: string[] = [];
      try {
        ids = JSON.parse(String(event.data)) as string[];
      } catch {
        return;
      }
      for (const one of own.listeners) one(ids);
    };
    madeStreams.set(slug, stream);
  }
  stream.listeners.add(listener);
  return () => {
    stream.listeners.delete(listener);
    if (stream.listeners.size) return;
    stream.source.close();
    madeStreams.delete(slug);
  };
}

/**
 * Lays out what the helper made of a component's file in a page of the studio's own (blank, and sandboxed: nothing in it runs) and reads it as any
 * screen is read. Its fonts are the prototype's, from the helper.
 */
async function layOutMade(made: { html: string; css: string; fonts: string }, width: number, texts: string | null) {
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  frame.setAttribute("sandbox", "allow-same-origin");
  frame.style.cssText = `position:fixed;left:0;top:0;width:${width}px;height:100px;border:0;opacity:0;z-index:-1;pointer-events:none`;
  document.body.appendChild(frame);
  try {
    await new Promise<void>((resolve) => {
      frame.onload = () => resolve();
      frame.srcdoc = `<!doctype html><html><head><style>${made.fonts}</style><style>${made.css}</style><style>html,body{background:transparent!important;margin:0}</style></head><body>${made.html}</body></html>`;
    });
    const doc = frame.contentDocument;
    const view = frame.contentWindow as (Window & typeof globalThis) | null;
    if (!doc?.body || !view) throw new Error("It couldn't be laid out.");
    // Words typed over in an instance that aren't one of its props: put where they were typed, as its stage page did.
    try {
      for (const [selector, words] of Object.entries(JSON.parse(texts || "{}") as Record<string, string>)) {
        const element = doc.querySelector(selector);
        if (element && typeof words === "string") element.textContent = words;
      }
    } catch {
      // Words that don't parse, or a selector that finds nothing, change nothing.
    }
    void doc.body.offsetHeight;
    await doc.fonts.ready;
    return await snapshotOfDocument(doc, view, document, { width });
  } finally {
    frame.remove();
  }
}

/**
 * A component made on the canvas, drawn from its file (no dev server, no page of it running): read now, and again whenever its file (or the prototype's
 * stylesheet) changes, whoever changed it. The copy there stays until the new one is ready. `notMade` is told when it isn't one made on the canvas (a fork
 * of a production component, which needs its dev server). Returns a stop.
 */
export function followMade(src: string, width: number, slug: string, id: string, notMade: () => void) {
  // What an instance is given rides in its address, as it did to its stage page (see `pieceScreen`): its props, and words typed over by where they are.
  const address = new URL(src, window.location.href);
  const given = { props: address.searchParams.get("props"), texts: address.searchParams.get("texts") };
  let stopped = false;
  let reading = false;
  let again = false;
  const read = async () => {
    if (reading) return void (again = true);
    reading = true;
    const began = performance.now();
    try {
      const response = await fetch(`http://${TERMINAL_HOST}/made?slug=${encodeURIComponent(slug)}&id=${encodeURIComponent(id)}${given.props ? `&props=${encodeURIComponent(given.props)}` : ""}`, { cache: "no-store" });
      if (response.status === 404) {
        if (!stopped) notMade();
        return;
      }
      const made = (await response.json()) as { html: string; css: string; fonts: string; error?: string };
      if (!response.ok) throw new Error(made.error ?? "It couldn't be read.");
      const fetched = performance.now();
      const snapshot = await layOutMade(made, width, given.texts);
      if (!stopped) seedCopy(src, width, snapshot, { from: "", to: "" });
    } catch (error) {
      // A file that is half written (Claude is in the middle of it) keeps the copy there; with none yet, it is drawn from its page instead.
      if (!stopped && !styled.has(src)) giveUpCopy(src, width, error instanceof Error ? error.message : "It couldn't be read.");
    } finally {
      reading = false;
      if (again && !stopped) {
        again = false;
        void read();
      }
    }
  };
  void read();
  const stop = onMadeChange(slug, (ids) => {
    if (ids.includes(id) || ids.includes("*")) void read();
  });
  return () => {
    stopped = true;
    stop();
  };
}

/** A screen's copy is on its way from a page that makes them (the one-app page): shown as being read until it arrives. */
export function expectCopy(src: string, width: number, height = 0) {
  const key = keyOf(src, width, height);
  if (!copies.has(key) && !styled.has(src)) put(key, { state: "reading" });
}

/** A copy that couldn't be made by the one-app page: its screen is drawn from the page itself instead of being waited for. */
export function giveUpCopy(src: string, width: number, error: string, height = 0) {
  put(keyOf(src, width, height), { state: "unavailable", error });
}

/**
 * A copy read somewhere else (inside the one-app page) and handed over. `from` is the address that page was on and `to` where the studio reaches it: its
 * fonts are asked for through the studio, which says they may be used (a font from another address is refused, and the copy would be drawn in another one).
 */
/**
 * What a recorded screen looked like when it was taken (see `record-page.ts`), by the screen's id: the flow's viewer and the canvas it is saved to draw the same copy, so nothing is
 * read twice. Held for the session only, never kept with the flow: a flow opened later reads its screens from the page, as any does.
 */
export const seenScreens = new Map<string, { snapshot: Snapshot; origin: string }>();

export function seedCopy(src: string, width: number, snapshot: Snapshot, route: { from: string; to: string }, height = 0, reached?: boolean) {
  const fonts = snapshot.fonts.split(`${route.from}/`).join(`${route.to}/`);
  addFonts(fonts);
  addFonts(snapshot.hoisted ?? "");
  put(keyOf(src, width, height), { state: "ready", snapshot: { ...snapshot, fonts }, named: true, reached });
}

/**
 * Screens of a working copy, which runs on a dev server the studio can't look into: a few hidden frames (not one for every screen) load them in turn, nearest first, and each is read from inside by
 * the prototype's own bridge (see `comment-bridge.ts`). A page without the bridge, or one that doesn't answer, is given up on and its screen is drawn from the page itself, live.
 */
const BRIDGE_POOL = 3;
type Bridged = { key: string; src: string; width: number; height: number; /** How far down the page it is scrolled before it is read (a screen shown from where its press was made). */ scroll?: number; /** A state of a screen: what is pressed in the page before it is read. */ steps?: Step[]; viewport: number; to: string; rank: number; generation: number };
const bridgeQueue: Bridged[] = [];
/** An address being read or waiting: its other widths wait for it, since one styled copy serves them all. */
const bridgePending = new Map<string, Bridged[]>();
let bridging = 0;

async function bridgeRead(job: Bridged) {
  // Timed in development, to see where a slow canvas spends its time: the page loading, the bridge answering, or the snapshot being taken.
  const timing = process.env.NODE_ENV === "development" ? { began: performance.now(), loaded: 0, bridged: 0 } : null;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.tabIndex = -1;
  // Inside the window, behind everything, and clear: a page out of the window is held still by the browser.
  frame.style.cssText = `position:fixed;left:0;top:0;width:${job.width}px;height:${job.viewport}px;border:0;opacity:0;z-index:-1;pointer-events:none`;
  document.body.appendChild(frame);
  try {
    await new Promise<void>((resolve, reject) => {
      const timer = window.setTimeout(() => reject(new Error("The page didn't load.")), 30000);
      frame.onload = () => {
        window.clearTimeout(timer);
        resolve();
      };
      frame.src = job.src;
    });
    if (timing) timing.loaded = performance.now();
    if (!(await bridgeOf(frame.contentWindow, 4000))) throw new Error("The page can't be read from the studio.");
    if (timing) timing.bridged = performance.now();
    const names = designSystemNames() ?? [];
    const answer = await askOf<{ snapshot: Snapshot; origin: string; reached?: boolean } | null>(frame.contentWindow, { what: "snapshot", components: names.length ? names : undefined, steps: job.steps?.length ? job.steps : undefined, ...(job.scroll ? { scroll: job.scroll } : {}) }, 40000, null);
    if (job.generation !== generation) return;
    if (!answer?.snapshot) throw new Error("The page didn't answer.");
    seedCopy(job.src, job.width, answer.snapshot, { from: answer.origin, to: job.to }, job.height, answer.reached);
  } catch (error) {
    if (job.generation === generation) giveUpCopy(job.src, job.width, error instanceof Error ? error.message : "Couldn't read the page.", job.height);
  } finally {
    if (timing) {
      const ms = (n: number) => Math.round(n);
      console.info(`[canvas] ${job.src.split("?")[1]?.slice(0, 60) ?? job.src}: load ${ms(timing.loaded - timing.began)}ms, bridge ${ms(timing.bridged - timing.loaded)}ms, snapshot ${ms(performance.now() - timing.bridged)}ms (${bridging} reading, ${bridgeQueue.length} waiting)`);
    }
    frame.remove();
  }
}

function bridgePump() {
  while (bridging < BRIDGE_POOL && bridgeQueue.length) {
    bridgeQueue.sort((a, b) => a.rank - b.rank);
    const job = bridgeQueue.shift()!;
    bridging++;
    void bridgeRead(job).finally(() => {
      bridging--;
      const others = bridgePending.get(job.src) ?? [];
      bridgePending.delete(job.src);
      // One styled copy serves every width. If this one was a baked copy (for its own width only) the others are read themselves; if it couldn't be read at all, they can't be either.
      if (!styled.has(job.src) && job.generation === generation) {
        if (copies.get(job.key)?.state === "ready") bridgeQueue.push(...others);
        else for (const other of others) giveUpCopy(other.src, other.width, copies.get(job.key)?.error ?? "Couldn't read the page.", other.height);
      }
      bridgePump();
    });
  }
}

/** Reads a screen of a working copy through a hidden frame and its bridge: nothing is loaded here for a screen that already has, or is getting, its copy. */
export function readThroughBridge(screen: { src: string; width: number; height: number; scroll?: number; steps?: Step[]; viewport: number; to: string; rank: number }) {
  const key = keyOf(screen.src, screen.width, screen.height);
  if (copies.has(key) || styled.has(screen.src)) return;
  put(key, { state: "reading" });
  const job: Bridged = { key, ...screen, generation };
  const waiting = bridgePending.get(screen.src);
  if (waiting) return void waiting.push(job);
  bridgePending.set(screen.src, []);
  bridgeQueue.push(job);
  bridgePump();
}

/**
 * Forgets the copies read before the design system's component names were known (they have no components in them), so each is read again with them.
 * The names of a live version come from the studio's server a moment after its pages load, and a copy can be read first.
 */
export function refreshCopies() {
  for (const [key, copy] of [...copies]) {
    if (copy.state !== "ready" || copy.named) continue;
    copies.delete(key);
    styled.delete(addressOf(key));
    tell(key);
  }
}

/** Forgets every copy, so each is read again the next time its screen offers its frame. */
export function forgetCopies() {
  generation++;
  copies.clear();
  styled.clear();
  jobs.length = 0;
  bridgeQueue.length = 0;
  bridgePending.clear();
  for (const key of listeners.keys()) tell(key);
}

/** The copy of `src` at `width`, once it has been read: null until it is. Nothing is looked at unless `wanted`. */
export function useScreenCopy(src: string, width: number, wanted: boolean, height = 0): Copy | null {
  const key = keyOf(src, width, height);
  const subscribe = useCallback(
    (listener: () => void) => {
      let set = listeners.get(key);
      if (!set) listeners.set(key, (set = new Set()));
      set.add(listener);
      return () => {
        set.delete(listener);
      };
    },
    [key],
  );
  const copy = useSyncExternalStore(
    subscribe,
    () => {
      const own = copies.get(key) ?? null;
      return own?.state === "ready" ? own : (styled.get(addressOf(key)) ?? own);
    },
    () => null,
  );
  return wanted ? copy : null;
}

/**
 * Which screens may load their page to be copied, and when. Without this every screen without a copy loaded its own page at once, a whole app each,
 * duplicates too (ten screens of one page loaded it ten times, for one copy). Now one screen of each address loads it, a few addresses at a time, nearest
 * the view first (see lib/load-queue.ts); the others wait, and take the copy it makes (a styled copy serves every width). A screen whose page was loaded
 * but couldn't give a copy is drawn from its own page, as before.
 */
const joinLoadQueue = loadQueue(4, 20000);

/** Whether a screen that wants a copy may load its page now (`wants` false: it has its copy, or isn't waiting for one, and gives up any turn). */
export function useLoadTurn(src: string, wants: boolean, rank: () => number) {
  const [turn, setTurn] = useState(false);
  const rankNow = useRef(rank);
  useEffect(() => {
    rankNow.current = rank;
  });
  useEffect(() => {
    if (!wants) return undefined;
    const leave = joinLoadQueue(src, () => rankNow.current(), () => setTurn(true));
    return () => {
      leave();
      // Wanting a copy again later (it was forgotten) is a new place in the queue, not the old turn.
      setTurn(false);
    };
  }, [src, wants]);
  return wants && turn;
}

/**
 * Screens on the canvas are drawn as copies unless the person switched that off. The switch itself is offered only while
 * developing; `COPIES_ENABLED` false takes copies away entirely (every screen is its page).
 */
export const COPIES_ENABLED = true;
export const COPIES_OFFERED = COPIES_ENABLED && LOCAL_STUDIO;
/** A switch remembered for this person in this browser (`localStorage`), the same in every tab and every part of the page that reads it. */
function useRememberedSwitch(flag: string, fallback: boolean): [boolean, (on: boolean) => void] {
  const changed = `${flag}:changed`;
  const subscribe = useCallback(
    (listener: () => void) => {
      window.addEventListener("storage", listener);
      window.addEventListener(changed, listener);
      return () => {
        window.removeEventListener("storage", listener);
        window.removeEventListener(changed, listener);
      };
    },
    [changed],
  );
  const on = useSyncExternalStore(
    subscribe,
    () => {
      try {
        const kept = localStorage.getItem(flag);
        return kept === null ? fallback : kept === "1";
      } catch {
        return fallback;
      }
    },
    () => fallback,
  );
  const set = useCallback(
    (next: boolean) => {
      try {
        localStorage.setItem(flag, next ? "1" : "0");
      } catch {
        // Blocked storage: it lasts until the page is closed.
      }
      window.dispatchEvent(new Event(changed));
    },
    [flag, changed],
  );
  return [on, set];
}

export function useCopiesChoice(): [boolean, (on: boolean) => void] {
  const [on, set] = useRememberedSwitch("proto:canvas-copies", true);
  return [COPIES_ENABLED && on, set];
}

/** Whether each screen's name on the canvas says if it is a copy or its page running: a debugging aid, off until switched on (the prototype's name menu). */
export const useScreenKindLabels = () => useRememberedSwitch("proto:canvas-kind-labels", false);
