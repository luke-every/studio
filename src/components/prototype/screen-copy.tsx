"use client";

import { useCallback, useEffect, useMemo, useRef, type CSSProperties } from "react";

import { copyPage, measureCopy } from "./copy-page";
import type { FramePage } from "./frame-page";

import type { Snapshot } from "@/lib/dom-snapshot";
import type { Device } from "@/lib/phone";
import { trace } from "@/lib/trace";

/** One constructed sheet per distinct stylesheet text: every screen of a prototype shares the same one. */
const sheets = new Map<string, CSSStyleSheet>();
const sheetFor = (css: string) => {
  let sheet = sheets.get(css);
  if (!sheet) {
    sheet = new CSSStyleSheet();
    sheet.replaceSync(css);
    sheets.set(css, sheet);
  }
  return sheet;
};

/**
 * A screen drawn as a static copy of its page (see lib/dom-snapshot.ts) instead of the page running in a frame: the same
 * elements and styles, nothing running. It sits in a shadow root, so the studio's own styles can't reach it and the page's
 * can't leak out, and in a box that is contained, so a fixed header or bar is placed against the screen and not the window.
 */
export function ScreenCopy({
  snapshot,
  device,
  pageHeight,
  scale,
  known,
  onReady,
  onMeasured,
  register,
  scrolls = false,
}: {
  snapshot: Snapshot;
  device: Device;
  /** How tall the screen is drawn, in the page's own pixels. */
  pageHeight: number;
  scale: number;
  /** Whether the canvas already knows this page's height (it was measured live before); if not, the copy's is used. */
  known: boolean;
  onReady: () => void;
  onMeasured?: (height: number) => void;
  /** Offers the copy as a page the canvas can ask what is where (see `copy-page.ts`); told null when it goes. */
  register?: (page: FramePage | null) => void;
  /** Takes the wheel, so what scrolls inside the page (a dialog) can be scrolled. Nothing else is live: a press on it does nothing. */
  scrolls?: boolean;
}) {
  const template = useMemo(() => {
    const made = document.createElement("template");
    made.innerHTML = snapshot.html;
    return made;
  }, [snapshot]);
  const shadow = useRef<ShadowRoot | null>(null);
  const attach = useCallback(
    (host: HTMLDivElement | null) => {
      if (!host) return;
      // A copy read again (its page changed) is drawn over what was there, in the same shadow root: a host has only one.
      shadow.current = host.shadowRoot ?? host.attachShadow({ mode: "open" });
      shadow.current.adoptedStyleSheets = snapshot.css ? [sheetFor(snapshot.css)] : [];
      shadow.current.replaceChildren(template.content.cloneNode(true));
    },
    [template, snapshot.css],
  );

  // TEMPORARY trace: the width a component's box is drawn at, each time it changes.
  useEffect(() => {
    if (device.id === "stage") trace("copy host", { width: device.width, height: pageHeight });
  }, [device.id, device.width, pageHeight]);
  // Told once per copy: how tall it is (if nobody knew) and that it is there, on the frame after it is drawn.
  const latest = useRef({ known, onReady, onMeasured, register });
  useEffect(() => {
    latest.current = { known, onReady, onMeasured, register };
  });
  useEffect(() => {
    if (!shadow.current) return undefined;
    latest.current.register?.(copyPage(snapshot, shadow.current));
    return () => latest.current.register?.(null);
  }, [snapshot, device.width, pageHeight]);
  useEffect(() => {
    if (!latest.current.known) latest.current.onMeasured?.(Math.max(snapshot.css && shadow.current ? measureCopy(shadow.current).height : snapshot.height, device.height));
    const frame = requestAnimationFrame(() => latest.current.onReady());
    return () => cancelAnimationFrame(frame);
  }, [snapshot, device.height]);

  return (
    <div
      ref={attach}
      style={{ width: device.width, height: pageHeight, background: device.id === "stage" ? "transparent" : snapshot.background, transform: `scale(${scale})`, transformOrigin: "top left", overflow: "clip", contain: "content", containerType: snapshot.css ? "size" : undefined, ...(snapshot.css ? { "--dvh": `${pageHeight / 100}px` } : {}) } as CSSProperties}
      data-copy=""
      // A copy that takes the wheel keeps its scrolling boxes; any other has them only clip (see `sheetOf` in dom-snapshot.ts).
      data-scrolls={scrolls ? "" : undefined}
      className={scrolls ? "block" : "pointer-events-none block"}
    />
  );
}
