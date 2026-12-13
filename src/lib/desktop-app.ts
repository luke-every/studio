import { useSyncExternalStore } from "react";

/** What Update ended in. A studio that updated is restarted and its page reloaded, so the page that asked rarely hears "updated". */
export type UpdateResult = { status: "current" | "updated"; commit: string } | { status: "failed"; message: string } | { status: "busy" };

/** What the desktop app offers the studio's page (desktop/preload.cjs). Absent in a browser. */
export type StudioApp = {
  /** The app's strip above the studio carries the sidebar toggle and back and forward. Missing in an app built before it. */
  stripControls?: boolean;
  /** The commit the studio is on, short. */
  version: () => Promise<string | null>;
  /** Moves the studio to the newest main, fetching and rewriting only what changed. */
  update: () => Promise<UpdateResult>;
  /** The commit the website's code (what prototypes take their components from) is on, short. Missing in an app built before it. */
  website?: () => Promise<string | null>;
  /** Pulls the website's newest main, and its packages if they changed; never over edits that aren't pushed. */
  updateWebsite?: () => Promise<UpdateResult>;
  /** The commit team-conventions (the conventions and the team's skills) is on, short. */
  conventions: () => Promise<string | null>;
  /** Pulls the newest conventions and skills; never over edits that aren't pushed. */
  updateConventions: () => Promise<UpdateResult>;
  /** How the studio runs: a finished build (the default) or in development. Missing in an app built before it. */
  mode?: () => Promise<"production" | "development" | null>;
  /** Changes how the studio runs: builds it if it needs to, starts it again and reloads the page. */
  setMode?: (mode: "production" | "development") => Promise<{ status: "changed" | "current"; mode: "production" | "development" } | { status: "failed"; message: string } | { status: "busy" }>;
  /** The GitHub account the app is signed in as. Missing in an app built before it could say. */
  github?: () => Promise<{ login: string; avatar: string | null } | null>;
  /** Forgets the GitHub sign-in and starts the app again, to sign in as someone (or the same person) afresh. Missing in an app built before it. */
  signOut?: () => Promise<void>;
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
