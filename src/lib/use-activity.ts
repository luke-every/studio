"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import type { Activity } from "./activity";
import type { AccessRequest } from "./registry/access";
import { allowAccessRequest, listAccessRequests, listActivity } from "./registry/actions";
import { sharedRead } from "./shared-read";
import { useUser } from "./use-user";

const SEEN_KEY = "proto.activity-seen";
const CHANGED = "proto:activity-seen";
const REFRESH_MS = 60_000;

function useSeen() {
  const subscribe = useCallback((listener: () => void) => {
    window.addEventListener("storage", listener);
    window.addEventListener(CHANGED, listener);
    return () => {
      window.removeEventListener("storage", listener);
      window.removeEventListener(CHANGED, listener);
    };
  }, []);
  return useSyncExternalStore(
    subscribe,
    () => {
      try {
        return localStorage.getItem(SEEN_KEY);
      } catch {
        return null;
      }
    },
    () => null,
  );
}

/** The feed, read once for the page however many parts show it (the bell, the notifications page). A push from the service worker reads it again. */
const feed = sharedRead(listActivity, {
  every: REFRESH_MS,
  listen: (again) => {
    const onPush = (event: MessageEvent) => event.data?.refresh && again();
    navigator.serviceWorker?.addEventListener("message", onPush);
    return () => navigator.serviceWorker?.removeEventListener("message", onPush);
  },
});
const NONE: Activity[] = [];
/** Who is waiting to be let into the studio's repositories (from the Mac app's setup). */
const asking = sharedRead(listAccessRequests, { every: REFRESH_MS });
const NO_ASKS: AccessRequest[] = [];

/**
 * What others have done lately, and how much of it this person hasn't looked
 * at. Which of it is read is this browser's own (per-person state stays on
 * the client); the list itself comes from the studio, on arrival, whenever
 * the tab is looked at again, and once a minute while it stays open.
 */
export function useActivity() {
  const { name } = useUser();
  const seen = useSeen();
  const all = feed.use().value ?? NONE;
  const asks = asking.use().value ?? NO_ASKS;

  const markSeen = useCallback((at: string) => {
    try {
      localStorage.setItem(SEEN_KEY, at);
    } catch {
      // Blocked storage: everything shows as new again next visit.
    }
    window.dispatchEvent(new Event(CHANGED));
  }, []);

  // A first visit isn't greeted with a backlog: everything already there counts as read.
  useEffect(() => {
    if (seen === null && all.length) markSeen(all[0].at);
  }, [seen, all, markSeen]);

  const me = name.toLowerCase();
  const others = all.filter((item) => item.author.toLowerCase() !== me && (!item.to || item.to.toLowerCase() === me));
  const isNew = (item: Activity) => seen !== null && item.at > seen;
  return {
    items: others,
    // An ask waits for an answer, so it counts until it has one.
    unread: others.filter(isNew).length + asks.length,
    asks,
    /** Lets someone in. Says what went wrong, or null. */
    allow: async (login: string) => {
      const result = await allowAccessRequest(login);
      if (!result.ok) return result.error;
      asking.reload();
      return null;
    },
    isNew,
    /** Everything shown so far is now read. */
    readAll: () => all.length && markSeen(all[0].at),
  };
}

export type ActivityFeed = ReturnType<typeof useActivity>;
