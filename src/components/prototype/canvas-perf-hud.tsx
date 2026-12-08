"use client";

import { Fragment, Profiler, useEffect, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import type { CanvasCamera } from "@/lib/canvas-camera";
import { countElements, perfOn, recordRender, renders, runTest, stressCount, TEST_MS, type Result } from "@/lib/canvas-perf";

/** Round the canvas: with `?perf`, React says how long each drawing of it took (`renders`); otherwise nothing at all. */
export function CanvasProfiler({ children }: { children: ReactNode }) {
  return perfOn() ? (
    <Profiler id="canvas" onRender={recordRender}>
      {children}
    </Profiler>
  ) : (
    <Fragment>{children}</Fragment>
  );
}

type Counts = { screens: number; drawn: number; live: number; elements: number };

const round = (value: number) => Math.round(value * 10) / 10;

const lineOf = (one: Result) =>
  `${one.kind}: ${Math.round(one.fps)} fps · p50 ${round(one.p50)}ms · p95 ${round(one.p95)}ms · worst ${round(one.max)}ms · over 8.3ms ${one.over120}/${one.frames} · over 16.7ms ${one.over60} · redraws ${one.redraws} (${round(one.redrawMs)}ms, worst ${round(one.redrawMax)}ms)`;

/**
 * The canvas's own numbers, for `?perf` (see lib/canvas-perf.ts): the frame rate as it is now, a test that pans or zooms
 * from where the view is for six seconds, what is on the canvas, and a line to copy that says it all.
 */
export function CanvasPerfHud({ camera, world, limits }: { camera: CanvasCamera; world: RefObject<HTMLDivElement | null>; limits: { min: number; max: number } }) {
  const [now, setNow] = useState({ fps: 0, worst: 0, redraws: 0 });
  const [counts, setCounts] = useState<Counts | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [testing, setTesting] = useState<Result["kind"] | null>(null);
  const [copied, setCopied] = useState(false);

  // The last second's frames, said twice a second.
  useEffect(() => {
    const deltas: { at: number; ms: number }[] = [];
    let last = 0;
    let frame = 0;
    let said = 0;
    const tick = (time: number) => {
      if (last) deltas.push({ at: time, ms: time - last });
      last = time;
      while (deltas.length && deltas[0].at < time - 1000) deltas.shift();
      if (time - said > 500) {
        said = time;
        const total = deltas.reduce((sum, one) => sum + one.ms, 0);
        setNow({ fps: deltas.length ? 1000 / (total / deltas.length) : 0, worst: Math.max(0, ...deltas.map((one) => one.ms)), redraws: renders.filter((one) => one.at > time - 1000).length });
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, []);

  const count = () => {
    const root = world.current;
    if (!root) return;
    const screens = [...root.querySelectorAll<HTMLElement>(":scope > [data-screen]")];
    setCounts({
      screens: screens.length,
      drawn: screens.filter((one) => (one.firstElementChild as HTMLElement | null)?.style.visibility !== "hidden" && one.style.display !== "none").length,
      live: root.querySelectorAll("iframe").length,
      elements: countElements(root),
    });
  };

  const test = async (kind: Result["kind"]) => {
    setTesting(kind);
    const result = await runTest((view) => camera.set(view), camera.target, kind, limits);
    setTesting(null);
    setResults((before) => [result, ...before].slice(0, 6));
    count();
  };

  const report = () => {
    const lines = [
      `Canvas: ${stressCount() || "own"} screens · ${navigator.userAgent.includes("Safari") && !navigator.userAgent.includes("Chrome") ? "Safari" : navigator.userAgent.includes("Chrome") ? "Chrome" : "other"} · ${process.env.NODE_ENV} build · zoom ${round(camera.target.scale)}`,
      counts ? `On canvas: ${counts.screens} screens, ${counts.drawn} drawn, ${counts.live} live pages, ${counts.elements} elements` : "",
      ...results.map(lineOf),
    ].filter(Boolean);
    void navigator.clipboard.writeText(lines.join("\n")).then(() => {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  const button = "rounded-[var(--r-control)] border border-border px-2 py-1 text-12 text-foreground hover:bg-surface-hover disabled:opacity-50";
  // On the page itself, above everything: nothing the canvas draws over its corners can hide it.
  return createPortal(
    <div className="pointer-events-auto fixed bottom-4 left-4 z-[var(--z-toast)] flex w-80 flex-col gap-2 rounded-[var(--r-lg)] border border-border bg-surface p-3 text-12 text-foreground-subtle" onPointerDown={(event) => event.stopPropagation()} onWheel={(event) => event.stopPropagation()}>
      <p className="text-foreground">
        {Math.round(now.fps)} fps · worst {round(now.worst)}ms · {now.redraws} redraws/s
      </p>
      {counts ? (
        <p>
          {counts.screens} screens · {counts.drawn} drawn · {counts.live} live · {counts.elements.toLocaleString()} elements
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={button} disabled={!!testing} onClick={() => void test("pan")}>
          {testing === "pan" ? `Panning for ${TEST_MS / 1000}s…` : "Test pan"}
        </button>
        <button type="button" className={button} disabled={!!testing} onClick={() => void test("zoom")}>
          {testing === "zoom" ? `Zooming for ${TEST_MS / 1000}s…` : "Test zoom"}
        </button>
        <button type="button" className={button} onClick={count}>
          Count
        </button>
        <button type="button" className={button} disabled={!results.length} onClick={report}>
          {copied ? "Copied" : "Copy results"}
        </button>
      </div>
      {results.map((one, index) => (
        <p key={index} className="leading-snug">
          {lineOf(one)}
        </p>
      ))}
    </div>,
    document.body,
  );
}
