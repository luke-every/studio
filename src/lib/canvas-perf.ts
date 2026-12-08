import type { ProfilerOnRenderCallback } from "react";

import type { View } from "@/lib/canvas-camera";
import type { Flow } from "@/lib/flow";

/**
 * Measuring the canvas, asked for in the address and nowhere else: `?perf` shows a readout on the canvas (frame rate, worst
 * frames, how often and how long the canvas draws itself again, what is on it) with a test that pans and zooms the same way
 * each time; `?stress=100` puts that many screens on it, the prototype's own screens over and over. Nothing here runs without
 * them, so it costs a normal canvas nothing.
 */

const query = () => (typeof window === "undefined" ? new URLSearchParams() : new URLSearchParams(window.location.search));

/** Read from the address when asked, not once at load: the page may have been opened before `?perf` was added. */
export const perfOn = () => query().has("perf");
export const stressCount = () => Math.min(500, Math.max(0, Math.floor(Number(query().get("stress")) || 0)));

/** The flow with `?stress` screens: its own, then copies of them under new ids, side by side with nothing joining them. */
export function stressed(flow: Flow): Flow {
  const count = stressCount();
  if (!count || !flow.screens.length) return flow;
  const screens = Array.from({ length: count }, (_, index) => {
    const one = flow.screens[index % flow.screens.length];
    return index < flow.screens.length ? one : { ...one, id: `${one.id}~${index}`, name: `${one.name} ${index + 1}` };
  });
  return { ...flow, screens, edges: [] };
}

/** Each time React drew the canvas again: when, and how long it took. Kept by the `Profiler` round the canvas. */
export const renders: { at: number; ms: number }[] = [];
export const recordRender: ProfilerOnRenderCallback = (_id, _phase, actualDuration) => {
  renders.push({ at: performance.now(), ms: actualDuration });
  if (renders.length > 5000) renders.splice(0, renders.length - 5000);
};

export type Result = {
  kind: "pan" | "zoom";
  /** What was switched off for it, when anything was. */
  label?: string;
  frames: number;
  fps: number;
  p50: number;
  p95: number;
  max: number;
  /** Frames longer than a 120Hz display allows (8.3ms), and than 60Hz (16.7ms). */
  over120: number;
  over60: number;
  redraws: number;
  redrawMs: number;
  redrawMax: number;
};

/** How long a test runs. */
export const TEST_MS = 6000;

/** Pans (and, for `zoom`, zooms as well) along a fixed path from `base`, and says how long each frame took to arrive and what React drew meanwhile. */
export function runTest(set: (view: View) => void, base: View, kind: Result["kind"], limits: { min: number; max: number }): Promise<Result> {
  return new Promise((resolve) => {
    const deltas: number[] = [];
    const from = performance.now();
    let last = 0;
    let start = 0;
    const step = (time: number) => {
      start ||= time;
      if (last) deltas.push(time - last);
      last = time;
      const elapsed = time - start;
      if (elapsed >= TEST_MS) {
        const sorted = [...deltas].sort((a, b) => a - b);
        const at = (share: number) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0;
        const drawn = renders.filter((one) => one.at >= from);
        resolve({
          kind,
          frames: deltas.length,
          fps: 1000 / (deltas.reduce((sum, delta) => sum + delta, 0) / Math.max(deltas.length, 1)),
          p50: at(0.5),
          p95: at(0.95),
          max: sorted.at(-1) ?? 0,
          over120: deltas.filter((delta) => delta > 8.4).length,
          over60: deltas.filter((delta) => delta > 16.8).length,
          redraws: drawn.length,
          redrawMs: drawn.reduce((sum, one) => sum + one.ms, 0),
          redrawMax: Math.max(0, ...drawn.map((one) => one.ms)),
        });
        return;
      }
      const scale = kind === "zoom" ? Math.min(limits.max, Math.max(limits.min, base.scale * (1 + 0.6 * Math.sin(elapsed / 1100)))) : base.scale;
      set({ scale, x: base.x + 220 * Math.sin(elapsed / 650), y: base.y + 140 * Math.cos(elapsed / 800) });
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  });
}

/** Every element on the canvas, counting what is inside each copy's shadow root. */
export function countElements(root: Element) {
  let count = 0;
  const walk = (node: Element | ShadowRoot) => {
    for (const element of node.querySelectorAll("*")) {
      count += 1;
      if (element.shadowRoot) walk(element.shadowRoot);
    }
  };
  walk(root);
  return count;
}
