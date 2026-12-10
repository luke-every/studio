"use client";

import { useEffect, useSyncExternalStore, type RefObject } from "react";

/**
 * Cleanup shows a finding where it is: the panel names the place in the code (`file:line:col`, which the page's elements carry as `data-studio-loc`) and the frame outlines
 * it in the prototype and scrolls to it. They are two parts of the page that never meet, so what is chosen is held here, with whether the page had it on screen.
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

const MARK = "data-studio-cleanup";
const STYLE = "studio-cleanup-style";

/** The outline, drawn in the page itself so the browser moves it with the element as the page scrolls. Only an attribute on the element and one style in the head. */
function paint(doc: Document, loc: string | null) {
  const marked = [...doc.querySelectorAll(`[${MARK}]`)];
  const now = loc ? [...doc.querySelectorAll(`[data-studio-loc="${CSS.escape(loc)}"]`)] : [];
  for (const one of marked) if (!now.includes(one)) one.removeAttribute(MARK);
  if (!now.length) return [];
  if (!doc.getElementById(STYLE)) {
    // The page has none of the studio's variables: the colour is carried over as it is here.
    const edge = getComputedStyle(document.documentElement).getPropertyValue("--selection").trim() || "#7c5cff";
    const style = doc.createElement("style");
    style.id = STYLE;
    style.textContent = `[${MARK}]{outline:2px solid ${edge} !important;outline-offset:2px !important;border-radius:2px;transition:outline-color .2s}`;
    doc.head.appendChild(style);
  }
  for (const one of now) if (!one.hasAttribute(MARK)) one.setAttribute(MARK, "");
  return now;
}

/** Outlines what the panel has chosen in the prototype, and brings it into view when it is not. A prototype on another address can't be reached from here: it is said not to be shown. */
export function CleanupLayer({ frame }: { frame: RefObject<HTMLIFrameElement | null> }) {
  const { loc } = useCleanupShown();
  useEffect(() => {
    if (!loc) return undefined;
    let scrolled: string | null = null;
    const look = () => {
      const doc = frame.current?.contentDocument;
      const found = doc?.body ? paint(doc, loc) : [];
      set({ loc, found: found.length > 0 });
      const view = doc?.defaultView;
      if (found[0] && view && scrolled !== loc) {
        scrolled = loc;
        const box = found[0].getBoundingClientRect();
        if (box.top < 0 || box.bottom > view.innerHeight) found[0].scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    };
    look();
    // A page that draws again (a change saved, a state opened) is looked at again: the outline is put back, or found for the first time.
    const timer = window.setInterval(look, 400);
    return () => {
      window.clearInterval(timer);
      const doc = frame.current?.contentDocument;
      if (doc?.body) paint(doc, null);
    };
  }, [loc, frame]);
  return null;
}
