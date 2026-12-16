"use client";

import { useEffect, useRef, useState } from "react";

import { useLoadSlot } from "@/components/handoff/preview-queue";

/** The room a thumbnail has, and the stage's own padding round a component (see the stage page), which is drawn with it. */
const BOX = 64;
const PAD = 48;
const MAX_WIDTH = 1280;
/** A component that hasn't said how big it is by now is taken not to be drawn. */
const GIVE_UP_MS = 12_000;

/**
 * One component of the prototype, drawn alone and shrunk to fit a small square, as a flow's first screen is beside its name: the prototype's own stage (what the
 * playground draws) asked for the component and left running out of reach. The stage says how big the component is, and the frame is made that size and scaled to fit.
 * Loaded a few at a time (see `useLoadSlot`), nearest the top of the list first.
 */
export function ComponentThumb({ src, title, priority }: { src: string; title: string; priority: number }) {
  const { go, done } = useLoadSlot(priority);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | "none" | null>(null);

  useEffect(() => {
    if (size) done();
  }, [size, done]);

  useEffect(() => {
    if (!go) return undefined;
    const take = (event: MessageEvent) => {
      const data = event.data as { type?: string; width?: unknown; height?: unknown } | null;
      if (event.source !== frame.current?.contentWindow || data?.type !== "studio:stage-size" || typeof data.width !== "number" || typeof data.height !== "number") return;
      setSize({ width: data.width, height: data.height });
    };
    window.addEventListener("message", take);
    const timer = window.setTimeout(() => setSize((now) => now ?? "none"), GIVE_UP_MS);
    return () => {
      window.removeEventListener("message", take);
      window.clearTimeout(timer);
    };
  }, [go]);

  const drawn = size && size !== "none" ? size : null;
  const view = drawn ? { width: Math.min(drawn.width + PAD, MAX_WIDTH), height: drawn.height + PAD } : { width: 375, height: 375 };
  const scale = Math.min(1, BOX / view.width, BOX / view.height);
  return (
    <span role="img" aria-label={title} className="relative grid size-full place-items-center overflow-hidden">
      {size === "none" ? (
        <span className="px-1 text-center text-11 text-foreground-subtle">No preview</span>
      ) : (
        <>
          <span style={{ width: view.width * scale, height: view.height * scale }} className={`relative block overflow-hidden ${drawn ? "" : "opacity-0"}`}>
            {go ? (
              <iframe
                ref={frame}
                src={src}
                title={title}
                aria-hidden
                tabIndex={-1}
                style={{ width: view.width, height: view.height, transform: `scale(${scale})`, transformOrigin: "0 0" }}
                className="pointer-events-none absolute left-0 top-0 block max-w-none border-0 bg-transparent"
              />
            ) : null}
          </span>
          {drawn ? null : <span aria-hidden className="pulse-soft absolute inset-0 bg-surface-hover" />}
        </>
      )}
    </span>
  );
}
