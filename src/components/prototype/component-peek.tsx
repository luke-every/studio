"use client";

import { useEffect, useRef, useState } from "react";

import { clipOf } from "@/components/prototype/frame-page";
import type { Clip } from "@/lib/handoff-clip";
import { prototypeFrameSrc } from "@/lib/prototype-frame-ref";

const WIDTH = 1280;
const HEIGHT = 800;
const SHOWN = 480;
const SCALE = SHOWN / WIDTH;

/**
 * One component of the page, drawn on its own: the prototype's page loaded again out of sight, the component found in it by its name and cropped out,
 * as a handoff's new components are. It can only be found by name in a page running on its own address (the dev server); anywhere else it says there is no preview.
 */
export function ComponentPeek({ tag }: { tag: string }) {
  const src = prototypeFrameSrc();
  const frame = useRef<HTMLIFrameElement>(null);
  const stop = useRef<() => void>(() => {});
  const started = useRef(false);
  const [clip, setClip] = useState<Clip | "missing" | null>(src ? null : "missing");
  useEffect(() => () => stop.current(), []);

  const loaded = (element: HTMLIFrameElement) => {
    try {
      if (element.contentWindow?.location.href === "about:blank") return;
    } catch {
      // On another address: loaded, and asked through the bridge.
    }
    if (started.current) return;
    started.current = true;
    stop.current = clipOf(element, { classes: [], component: tag }, (found) => setClip(found ?? "missing"));
  };

  const drawn = clip && clip !== "missing" ? clip : null;
  return (
    <div className="relative max-w-full overflow-hidden rounded-[var(--r-control)] border border-border bg-surface-elevated" style={{ width: SHOWN, height: drawn ? drawn.height * SCALE : 96 }}>
      {clip === "missing" ? (
        <p className="absolute inset-0 grid place-items-center text-12 text-foreground-subtle">No preview</p>
      ) : src ? (
        <iframe
          ref={frame}
          src={src}
          sandbox="allow-scripts allow-forms allow-same-origin"
          title={tag}
          aria-hidden
          tabIndex={-1}
          onLoad={(event) => loaded(event.currentTarget)}
          style={{
            width: WIDTH,
            height: drawn ? Math.max(HEIGHT, Math.ceil(drawn.top + drawn.height)) : HEIGHT,
            transform: drawn ? `scale(${SCALE}) translate(${-drawn.left}px, ${-drawn.top}px)` : `scale(${SCALE})`,
            transformOrigin: "0 0",
          }}
          className={`pointer-events-none absolute left-0 top-0 block max-w-none border-0 bg-transparent ${drawn ? "" : "opacity-0"}`}
        />
      ) : null}
      {clip === null ? <span aria-hidden className="pulse-soft absolute inset-0 bg-surface-hover" /> : null}
    </div>
  );
}
