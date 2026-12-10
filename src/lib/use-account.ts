"use client";

import { useSyncExternalStore } from "react";

/**
 * Who is using the studio, as the studio knows them (see /api/auth/me): their GitHub account, with their studio name and picture.
 * `signedIn` is a browser signed in to the deployed studio, which can sign out; on a Mac the studio runs with the app's sign-in.
 * Read once per page load. `undefined` until it is known, `null` when nobody is.
 */
export type Account = { name: string; image: string | null; login: string; signedIn: boolean };

let account: Account | null | undefined;
let asked = false;
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!asked) {
    asked = true;
    void fetch("/api/auth/me", { cache: "no-store" })
      .then((response) => (response.ok ? (response.json() as Promise<Account>) : null))
      .catch(() => null)
      .then((found) => {
        account = found;
        listeners.forEach((one) => one());
      });
  }
  return () => listeners.delete(listener);
}

export const useAccount = () => useSyncExternalStore(subscribe, () => account, () => undefined);

/** Signs this browser out and goes to the door. */
export async function signOut() {
  await fetch("/api/auth/logout", { method: "POST" }).catch(() => undefined);
  // A full load, not a client move: nothing of the signed-in studio stays in memory, and Back doesn't return to it.
  window.location.replace("/unlock");
}
