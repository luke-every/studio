// TEMPORARY: finding what makes a pick or an edit on the canvas slow. Marks, React render times, long tasks and the browser's own timing of each
// click and key press are sent to the helper (`/trace` in scripts/terminal-server.mjs), which appends them to studio-trace.log in the temp folder.
import { TERMINAL_HOST } from "@/lib/terminal";

const lines: string[] = [];
let timer = 0;
const flush = () => {
  timer = 0;
  if (!lines.length) return;
  const body = lines.splice(0).join("\n");
  void fetch(`http://${TERMINAL_HOST}/trace`, { method: "POST", body, keepalive: true }).catch(() => {});
};

export function trace(what: string, data?: Record<string, unknown>) {
  if (typeof window === "undefined") return;
  lines.push(JSON.stringify({ t: Math.round(performance.now()), what, ...data }));
  if (!timer) timer = window.setTimeout(flush, 500);
}

/** A React Profiler's onRender: renders slower than 8ms are traced. */
export function traceRender(id: string, phase: string, actual: number) {
  if (actual > 8) trace("render", { id, phase, ms: Math.round(actual) });
}

let started = false;
export function startTracing() {
  if (started || typeof window === "undefined" || typeof PerformanceObserver === "undefined") return;
  started = true;
  trace("start", { href: location.pathname });
  window.addEventListener("keydown", (event) => trace("key down", { key: event.key, repeat: event.repeat }), true);
  window.addEventListener("keyup", (event) => trace("key up", { key: event.key }), true);
  // Where each press lands, before anything handles it (a press that never reaches a handler shows here alone).
  window.addEventListener(
    "pointerdown",
    (event) => {
      const element = event.target as HTMLElement | null;
      const name = (one: Element | null) => (one ? `${one.tagName.toLowerCase()}${one.id ? `#${one.id}` : ""}${one.getAttribute("aria-label") ? `[${one.getAttribute("aria-label")}]` : ""}.${String(one.className).slice(0, 60)}` : null);
      trace("press", { target: name(element), parent: name(element?.parentElement ?? null), inCopy: !!element?.closest("[data-copy]"), inert: !!element?.closest("[inert]"), pointerEvents: element ? getComputedStyle(element).pointerEvents : null });
    },
    true,
  );
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) trace("longtask", { at: Math.round(entry.startTime), ms: Math.round(entry.duration) });
    }).observe({ type: "longtask", buffered: false });
  } catch {
    // Not offered here.
  }
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as PerformanceEventTiming[]) {
        if (!["pointerdown", "pointerup", "click", "keydown", "input", "change", "dblclick"].includes(entry.name)) continue;
        const target = (entry.target as HTMLElement | null) ?? null;
        trace("event", {
          name: entry.name,
          at: Math.round(entry.startTime),
          inputDelay: Math.round(entry.processingStart - entry.startTime),
          processing: Math.round(entry.processingEnd - entry.processingStart),
          toPaint: Math.round(entry.startTime + entry.duration - entry.processingEnd),
          total: Math.round(entry.duration),
          target: target ? `${target.tagName?.toLowerCase()}${target.getAttribute?.("aria-label") ? `[${target.getAttribute("aria-label")}]` : ""}` : null,
        });
      }
    }).observe({ type: "event", durationThreshold: 16, buffered: false } as PerformanceObserverInit);
  } catch {
    // Not offered here.
  }
}
