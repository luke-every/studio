"use client";

import { useSyncExternalStore } from "react";

type Result<T> = { ok: true; value: T } | { ok: false; error: string };
type State<T> = { value: T | null; problem: string | null };

/**
 * Something the studio keeps, read once for the whole page however many parts of it show it (the bell and the
 * notifications page, the sidebar's badge and the Collaborate page), and kept between pages.
 *
 * Read when the first part that shows it arrives, whenever the window is come back to, and every `every` ms while it is
 * in view: never while the tab is hidden. Reads asked for at the same moment (focus and visibility arrive together) are
 * one. `reload()` after a change reads again even if a read is already going, since that one may have started before it.
 * `listen` adds other reasons to read again (a push message, an event); `initial` is what to show before the first read.
 */
export function sharedRead<T>(
  load: () => Promise<Result<T>>,
  { every, listen, initial }: { every?: number; listen?: (again: () => void) => () => void; initial?: () => T | null } = {},
) {
  const EMPTY: State<T> = { value: null, problem: null };
  let state = EMPTY;
  let going: Promise<void> | null = null;
  const listeners = new Set<() => void>();
  let stop = () => {};

  const read = (fresh = false): Promise<void> => {
    if (going) return fresh ? going.then(() => read(true)) : going;
    going = load()
      .then((result) => {
        state = result.ok ? { value: result.value, problem: null } : { ...state, problem: result.error };
      })
      // The studio didn't answer: what is shown stays, and the next look tries again.
      .catch(() => {})
      .finally(() => {
        going = null;
        listeners.forEach((listener) => listener());
      });
    return going;
  };

  const start = () => {
    if (state === EMPTY && initial) {
      const kept = initial();
      if (kept !== null) state = { value: kept, problem: null };
    }
    void read();
    const again = () => document.visibilityState === "visible" && void read();
    window.addEventListener("focus", again);
    document.addEventListener("visibilitychange", again);
    const timer = every ? window.setInterval(again, every) : undefined;
    const unlisten = listen?.(() => void read(true));
    stop = () => {
      window.removeEventListener("focus", again);
      document.removeEventListener("visibilitychange", again);
      window.clearInterval(timer);
      unlisten?.();
    };
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    if (listeners.size === 1) start();
    return () => {
      listeners.delete(listener);
      if (!listeners.size) stop();
    };
  };

  const reload = () => read(true);

  return {
    reload,
    use: () => ({ ...useSyncExternalStore(subscribe, () => state, () => EMPTY), reload }),
  };
}
