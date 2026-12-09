import { useSyncExternalStore } from "react";

/** What Update ended in. A studio that updated is restarted and its page reloaded, so the page that asked rarely hears "updated". */
export type UpdateResult = { status: "current" | "updated"; commit: string } | { status: "failed"; message: string } | { status: "busy" };

/** What the desktop app offers the studio's page (desktop/preload.cjs). Absent in a browser. */
export type StudioApp = {
  /** The commit the studio is on, short. */
  version: () => Promise<string | null>;
  /** Moves the studio to the newest main, fetching and rewriting only what changed. */
  update: () => Promise<UpdateResult>;
};

declare global {
  interface Window {
    studioApp?: StudioApp;
  }
}

const never = () => () => {};

/** The desktop app, when the studio is open in it. Read after the page has loaded, so a prerendered page stays the same everywhere. */
export function useDesktopApp() {
  return useSyncExternalStore(
    never,
    () => window.studioApp ?? null,
    () => null,
  );
}
