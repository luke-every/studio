"use client";

import { Fragment, Profiler, useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { createPortal } from "react-dom";

import type { CanvasCamera, View } from "@/lib/canvas-camera";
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

/**
 * What in the copies costs a frame: the pan test with one kind of thing in every copy on view made plain, each time. A copy can't be scrolled, so a
 * scrolling box (a carousel, `overflow: auto`) can be a box that only clips, and a sticky element an ordinary one; pictures are hidden only to measure
 * them. Each sets itself up, and gives back how to move, how to put everything back, and how many elements it changed. Only for `?perf`.
 */
type Drive = { label?: string; start: (camera: CanvasCamera, world: HTMLDivElement) => { set: (view: View) => void; end: () => void; changed?: number } };
const raw = (form: (view: View) => string) => (_camera: CanvasCamera, world: HTMLDivElement) => {
  const before = { transform: world.style.transform, willChange: world.style.willChange, backface: world.style.backfaceVisibility };
  world.style.willChange = "transform";
  return {
    set: (view: View) => void (world.style.transform = form(view)),
    end: () => {
      world.style.transform = before.transform;
      world.style.willChange = before.willChange;
      world.style.backfaceVisibility = before.backface;
    },
  };
};
type Plain = "scrollers" | "sticky" | "images";
/** Each element of the copies on view that is of a kind, given an inline style; the elements and what they had, to put back. */
const plainOf: Record<Plain, { is: (element: Element, style: CSSStyleDeclaration) => boolean; property: string; value: string }> = {
  scrollers: { is: (_element, style) => /auto|scroll/.test(style.overflowX + style.overflowY), property: "overflow", value: "hidden" },
  sticky: { is: (_element, style) => style.position === "sticky", property: "position", value: "relative" },
  images: { is: (element) => element instanceof HTMLImageElement || element instanceof HTMLVideoElement || element.tagName === "PICTURE", property: "visibility", value: "hidden" },
};
const plain = (kinds: Plain[]) => (camera: CanvasCamera, world: HTMLDivElement) => {
  const changed: { element: HTMLElement; property: string; was: string; priority: string }[] = [];
  for (const copy of world.querySelectorAll<HTMLElement>("[data-copy]")) {
    if (!copy.shadowRoot || copy.style.contentVisibility === "hidden" || copy.style.display === "none") continue;
    for (const element of copy.shadowRoot.querySelectorAll<HTMLElement>("*")) {
      const style = getComputedStyle(element);
      for (const kind of kinds) {
        const { is, property, value } = plainOf[kind];
        if (!is(element, style)) continue;
        changed.push({ element, property, was: element.style.getPropertyValue(property), priority: element.style.getPropertyPriority(property) });
        element.style.setProperty(property, value, "important");
      }
    }
  }
  return {
    set: (view: View) => camera.set(view),
    end: () => changed.reverse().forEach(({ element, property, was, priority }) => (was ? element.style.setProperty(property, was, priority) : element.style.removeProperty(property))),
    changed: changed.length,
  };
};
const RUNS: Drive[] = [
  { start: (camera) => ({ set: (view) => camera.set(view), end: () => {} }) },
  { label: "no scrolling boxes", start: plain(["scrollers"]) },
  { label: "no sticky", start: plain(["sticky"]) },
  { label: "no pictures", start: plain(["images"]) },
  { label: "all three plain", start: plain(["scrollers", "sticky", "images"]) },
];
// What the canvas would cost with each screen a picture: every copy's insides skipped and a flat fill drawn in its place (one thing to draw, as an image is).
RUNS.push({
  label: "screens as pictures, simulated",
  start: (camera, world) => {
    const move = raw((v) => `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.scale})`)(camera, world);
    const copies = [...world.querySelectorAll<HTMLElement>("[data-copy]")];
    const before = copies.map((one) => ({ visibility: one.style.contentVisibility, background: one.style.background }));
    for (const one of copies) {
      one.style.contentVisibility = "hidden";
      one.style.background = "linear-gradient(var(--surface-hover), var(--border))";
    }
    return {
      set: move.set,
      end: () => {
        move.end();
        copies.forEach((one, index) => {
          one.style.contentVisibility = before[index].visibility;
          one.style.background = before[index].background;
        });
      },
    };
  },
});
// The canvas alone: everything on the page that isn't the world or on the way to it (the app's bars and panels, the canvas's overlays, this readout) is
// hidden while it pans, to see whether what is drawn over the moving world is what has Chrome lay out its layers again every frame.
const alone = (camera: CanvasCamera, world: HTMLDivElement) => {
  const hidden: { element: HTMLElement; was: string }[] = [];
  for (let node: HTMLElement | null = world; node && node !== document.body; node = node.parentElement) {
    for (const other of node.parentElement?.children ?? []) {
      if (other === node || !(other instanceof HTMLElement)) continue;
      hidden.push({ element: other, was: other.style.visibility });
      other.style.visibility = "hidden";
    }
  }
  return { set: (view: View) => camera.set(view), end: () => hidden.forEach(({ element, was }) => (element.style.visibility = was)) };
};
RUNS.push({ label: "canvas alone, nothing over it", start: alone });
// The pictures run differs from the rest in three ways: it moves the world itself (so the dot grid, the canvas's own background, isn't repainted, and no copy
// is culled or comes back), as well as skipping the copies' insides. These two take those apart: the copies as they are, moved the same way; then the camera
// as usual, with every copy left drawn, so none is ever hidden or brought back.
RUNS.push({ label: "copies as they are, grid still, no culling", start: raw((v) => `translate3d(${v.x}px, ${v.y}px, 0) scale(${v.scale})`) });
RUNS.push({
  label: "camera as usual, no culling",
  start: (camera, world) => {
    const copies = [...world.querySelectorAll<HTMLElement>("[data-copy]")];
    const show = () => copies.forEach((one) => one.style.visibility === "hidden" && ((one.style.visibility = ""), (one.style.contentVisibility = "")));
    show();
    return { set: (view: View) => (camera.set(view), show()), end: () => {} };
  },
});
const pause = (ms: number) => new Promise((done) => window.setTimeout(done, ms));

/** A screen for the live-world experiment: where it is on the canvas at its page's own size, and the query that places it. */
export type LiveScreen = { id: string; x: number; y: number; width: number; height: number; search: string };

type Counts = { screens: number; drawn: number; live: number; elements: number };

const round = (value: number) => Math.round(value * 10) / 10;

const lineOf = (one: Result) =>
  `${one.kind}${one.label ? ` (${one.label})` : ""}:${Math.round(one.fps)} fps · p50 ${round(one.p50)}ms · p95 ${round(one.p95)}ms · worst ${round(one.max)}ms · over 8.3ms ${one.over120}/${one.frames} · over 16.7ms ${one.over60} · redraws ${one.redraws} (${round(one.redrawMs)}ms, worst ${round(one.redrawMax)}ms)`;

/**
 * The canvas's own numbers, for `?perf` (see lib/canvas-perf.ts): the frame rate as it is now, a test that pans or zooms
 * from where the view is for six seconds, what is on the canvas, and a line to copy that says it all.
 */
export function CanvasPerfHud({ camera, world, limits, base, screenScale, liveScreens }: { camera: CanvasCamera; world: RefObject<HTMLDivElement | null>; limits: { min: number; max: number }; base: string; screenScale: number; liveScreens: () => LiveScreen[] }) {
  const [now, setNow] = useState({ fps: 0, worst: 0, redraws: 0 });
  const [counts, setCounts] = useState<Counts | null>(null);
  const [results, setResults] = useState<Result[]>([]);
  const [testing, setTesting] = useState<Result["kind"] | "all" | null>(null);
  const [copied, setCopied] = useState(false);
  const [watched, setWatched] = useState<string[]>([]);
  const [watching, setWatching] = useState(false);

  /**
   * The live-world experiment: the prototype's own /screens page (one app running every screen) is put in the world as one frame, each screen
   * where it is on the canvas, and the copies are taken out, so the tests measure screens that are live instead of copied. It is loaded through
   * another host than the studio's (`?livehost=`, default 127.0.0.1): to Chrome that is another site, so the frame runs in a process of its own and
   * is one layer to the studio's page, however much is in it. Only for a working copy whose prototype has a /screens page (the spike).
   */
  const [live, setLive] = useState<{ state: "off" | "loading" | "on" | "failed"; count?: number; why?: string }>({ state: "off" });
  const liveEnd = useRef<(() => void) | null>(null);
  useEffect(() => () => liveEnd.current?.(), []);
  const startLive = () => {
    const root = world.current;
    if (!root || liveEnd.current) return;
    const screens = liveScreens();
    const right = Math.max(1, ...screens.map((one) => one.x + one.width));
    const bottom = Math.max(1, ...screens.map((one) => one.y + one.height));
    const address = new URL(base, window.location.origin);
    address.hostname = new URLSearchParams(window.location.search).get("livehost") ?? (window.location.hostname === "127.0.0.1" ? "localhost" : "127.0.0.1");
    address.searchParams.set("go", "/screens?studio");
    const frame = document.createElement("iframe");
    frame.title = "Live screens";
    frame.style.cssText = `position:absolute;left:0;top:0;width:${right}px;height:${bottom}px;border:0;background:transparent;pointer-events:none;transform:scale(${screenScale});transform-origin:0 0`;
    frame.src = address.href;
    // Over the screens, and the screens' own boxes (their fill, their placeholder) out of sight as well as their copies: the live frame is all there is of them.
    root.append(frame);
    const copies = [...root.querySelectorAll<HTMLElement>("[data-copy]")];
    const shown = copies.map((one) => one.style.display);
    for (const one of copies) one.style.display = "none";
    const boxes = [...root.querySelectorAll<HTMLElement>(":scope > [data-screen]")];
    const seen = boxes.map((one) => one.style.visibility);
    for (const one of boxes) one.style.visibility = "hidden";
    const onMessage = (event: MessageEvent) => {
      if (event.source !== frame.contentWindow || event.data?.type !== "studio:screens:ready") return;
      window.clearTimeout(never);
      frame.contentWindow?.postMessage({ type: "studio:screens", screens }, "*");
      setLive({ state: "on", count: screens.length });
    };
    window.addEventListener("message", onMessage);
    const never = window.setTimeout(() => setLive({ state: "failed", why: `${address.host} didn't answer. Is the prototype's dev server running, and does it have a /screens page?` }), 60000);
    liveEnd.current = () => {
      window.clearTimeout(never);
      window.removeEventListener("message", onMessage);
      frame.remove();
      copies.forEach((one, index) => (one.style.display = shown[index]));
      boxes.forEach((one, index) => (one.style.visibility = seen[index]));
      liveEnd.current = null;
      setLive({ state: "off" });
    };
    setLive({ state: "loading", count: screens.length });
  };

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
    setResults((before) => [{ ...result, label: live.state === "on" ? `live world, ${live.count} screens` : undefined }, ...before].slice(0, 6));
    count();
  };

  // The pan test from the same place five times, the world moved a different way each time, so the differences say what a frame costs.
  const findCause = async () => {
    const root = world.current;
    if (!root) return;
    setTesting("all");
    const base = { ...camera.target };
    const found: Result[] = [];
    for (const run of RUNS) {
      const drive = run.start(camera, root);
      drive.set(base);
      await pause(400);
      found.push({ ...(await runTest(drive.set, base, "pan", limits)), label: run.label && drive.changed !== undefined ? `${run.label}, ${drive.changed} elements` : run.label });
      drive.end();
    }
    camera.set(base);
    setTesting(null);
    setResults(found);
    count();
  };

  // Ten seconds of the page left to the person (hover, tap, nothing moving): every frame Chrome took over 50ms on, and what in it took the time.
  const watch = () => {
    type Script = { duration: number; invoker: string; sourceURL: string; sourceFunctionName: string };
    type Long = PerformanceEntry & { renderStart: number; styleAndLayoutStart: number; blockingDuration: number; scripts: Script[] };
    const frames: Long[] = [];
    const from = performance.now();
    const observer = new PerformanceObserver((list) => frames.push(...(list.getEntries() as Long[])));
    try {
      observer.observe({ type: "long-animation-frame" });
    } catch {
      setWatched(["This browser can't report slow frames: try Chrome."]);
      return;
    }
    setWatching(true);
    setWatched([]);
    window.setTimeout(() => {
      observer.disconnect();
      setWatching(false);
      const drawn = renders.filter((one) => one.at >= from);
      const ms = (n: number) => `${Math.round(n)}ms`;
      const lines = [
        `Watch: ${frames.length} frames over 50ms in 10s, longest ${ms(Math.max(0, ...frames.map((one) => one.duration)))} · React redrew the canvas ${drawn.length} times (${ms(drawn.reduce((sum, one) => sum + one.ms, 0))}, longest ${ms(Math.max(0, ...drawn.map((one) => one.ms)))})`,
      ];
      const scripts = new Map<string, number>();
      let script = 0;
      let styleLayout = 0;
      for (const one of frames) {
        const end = one.startTime + one.duration;
        for (const run of one.scripts) {
          script += run.duration;
          const name = `${run.invoker} · ${run.sourceFunctionName || "?"} · ${run.sourceURL.split("/").pop()?.slice(0, 40) ?? ""}`;
          scripts.set(name, (scripts.get(name) ?? 0) + run.duration);
        }
        if (one.renderStart) {
          styleLayout += one.styleAndLayoutStart ? end - one.styleAndLayoutStart : 0;
        }
      }
      const total = frames.reduce((sum, one) => sum + one.duration, 0);
      lines.push(`In them: ${ms(total)} in all · scripts ${ms(script)} · style, layout and drawing ${ms(styleLayout)} · other ${ms(Math.max(0, total - script - styleLayout))}`);
      for (const [name, time] of [...scripts].sort((a, b) => b[1] - a[1]).slice(0, 5)) lines.push(`  ${ms(time)} ${name}`);
      setWatched(lines);
    }, 10_000);
  };

  const report = () => {
    const lines = [
      `Canvas: ${stressCount() || "own"} screens · ${navigator.userAgent.includes("Safari") && !navigator.userAgent.includes("Chrome") ? "Safari" : navigator.userAgent.includes("Chrome") ? "Chrome" : "other"} · ${process.env.NODE_ENV} build · zoom ${round(camera.target.scale)}`,
      counts ? `On canvas: ${counts.screens} screens, ${counts.drawn} drawn, ${counts.live} live pages, ${counts.elements} elements` : "",
      ...results.map(lineOf),
      ...watched,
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
        <button type="button" className={button} disabled={!!testing} onClick={() => void findCause()}>
          {testing === "all" ? `Testing, ${(RUNS.length * (TEST_MS + 400)) / 1000}s…` : "Find the cause"}
        </button>
        <button type="button" className={button} onClick={count}>
          Count
        </button>
        <button type="button" className={button} disabled={!!testing || watching} onClick={watch}>
          {watching ? "Watching for 10s, hover and tap…" : "Watch"}
        </button>
        <button type="button" className={button} disabled={!results.length && !watched.length} onClick={report}>
          {copied ? "Copied" : "Copy results"}
        </button>
        <button type="button" className={button} disabled={!!testing} onClick={() => (live.state === "off" ? startLive() : liveEnd.current?.())}>
          {live.state === "off" ? "Show live world" : "Back to copies"}
        </button>
      </div>
      {live.state === "loading" ? <p>Loading {live.count} live screens…</p> : null}
      {live.state === "on" ? <p className="text-foreground">Live world: {live.count} screens in one frame. Test once they have all drawn.</p> : null}
      {live.state === "failed" ? <p className="text-foreground">{live.why}</p> : null}
      {watched.map((line, index) => (
        <p key={`w${index}`} className="leading-snug">
          {line}
        </p>
      ))}
      {results.map((one, index) => (
        <p key={index} className="leading-snug">
          {lineOf(one)}
        </p>
      ))}
    </div>,
    document.body,
  );
}
