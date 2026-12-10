"use client";

import { useEffect, useState, useSyncExternalStore, type RefObject } from "react";

import type { Box } from "@/lib/anchor";

import { pageOf } from "./frame-page";

/**
 * Cleanup shows a finding where it is: the list names the place in the code (`file:line:col`, which the page's elements carry as `data-studio-loc`) and the frame takes
 * the page to it and rings it. They are two parts of the screen that never meet, so what is chosen is held here, with whether the page had it on screen.
 */
type Shown = { loc: string | null; found: boolean };
let shown: Shown = { loc: null, found: true };
const listeners = new Set<() => void>();
const set = (next: Shown) => {
  if (next.loc === shown.loc && next.found === shown.found) return;
  shown = next;
  listeners.forEach((one) => one());
};

export const showCleanupLoc = (loc: string | null) => set({ loc, found: true });
export const useCleanupShown = () =>
  useSyncExternalStore(
    (on) => {
      listeners.add(on);
      return () => listeners.delete(on);
    },
    () => shown,
    () => shown,
  );

/** How long the ring stays before it fades, and how long it takes to go. */
const HOLD_MS = 1800;
const FADE_MS = 600;
/** How long a page is given to draw the element (it may be arriving, or opening something) before it is said not to be there. */
const WAIT_MS = 8000;

/**
 * Takes the prototype to what is chosen and rings it, then lets the ring fade. The prototype is usually another address (a running one), which can't be reached into: it
 * is asked where the element is, and the ring is drawn here, over the frame, where the answer says. Asked again as the page scrolls to it, and for a moment after.
 */
export function CleanupLayer({ frame, scale }: { frame: RefObject<HTMLIFrameElement | null>; scale: number }) {
  const { loc } = useCleanupShown();
  const [ring, setRing] = useState<{ box: Box; loc: string; fading: boolean } | null>(null);
  useEffect(() => {
    if (!loc) return undefined;
    let stopped = false;
    let timer = 0;
    const began = Date.now();
    // When it last came into the page: each time it appears (the page arriving, a modal being opened) the page is taken to it and it is rung, then the ring fades.
    let appeared = 0;
    const selector = `[data-studio-loc="${loc}"]`;
    const look = async () => {
      const element = frame.current;
      if (!element || stopped) return;
      const box = await pageOf(element).boxOf?.(selector);
      if (stopped) return;
      if (box) {
        if (!appeared) {
          appeared = Date.now();
          // Out of view: the page is scrolled so it is in the middle of what is shown.
          const room = element.clientHeight;
          if (box.top < 0 || box.top + box.height > room) pageOf(element).scrollAt(box.left + box.width / 2, Math.min(Math.max(box.top, 0), room - 1), 0, box.top - (room - box.height) / 2);
        }
        set({ loc, found: true });
        setRing({ box, loc, fading: Date.now() - appeared > HOLD_MS });
      } else {
        appeared = 0;
        setRing(null);
        if (Date.now() - began > WAIT_MS) set({ loc, found: false });
      }
      // Kept up with while it is there for the ring's life, and watched for slowly after: it may come later.
      timer = window.setTimeout(look, box && Date.now() - appeared < HOLD_MS + FADE_MS ? 120 : 500);
    };
    void look();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      setRing(null);
    };
  }, [loc, frame]);
  if (!ring || ring.loc !== loc) return null;
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute rounded-[var(--r-sm)] border-2 border-[var(--selection)] shadow-[0_0_0_4px_color-mix(in_srgb,var(--selection)_25%,transparent)]"
      style={{
        left: ring.box.left * scale - 4,
        top: ring.box.top * scale - 4,
        width: ring.box.width * scale + 8,
        height: ring.box.height * scale + 8,
        opacity: ring.fading ? 0 : 1,
        transition: `opacity ${FADE_MS}ms var(--curve-standard)`,
      }}
    />
  );
}
