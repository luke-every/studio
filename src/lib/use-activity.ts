"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";

import { isFor, type Activity } from "./activity";
import type { AccessRequest } from "./registry/access";
import { allowAccessRequest, listAccessRequests, listActivity } from "./registry/actions";
import { sharedRead } from "./shared-read";
import { useStudioData } from "./data/studio-store";
import { VERDICTS } from "./reviews";
import { useCollaborate } from "./use-collaborate";
import { useFeedback } from "./use-feedback";
import { useUser } from "./use-user";

/**
 * One notification: a comment, a reply or a like from the activity feed, copy handed in for review, or a review finished on a request this person
 * made (from the review requests, `doneAt`). `href` is where it opens; `text` is what it said (the comment, the comment liked, the verdict).
 */
export type Entry = {
  id: string;
  at: string;
  author: string;
  slug: string;
  prototype: string;
  kind: "comment" | "reply" | "like" | "copy" | "note" | "review";
  text?: string;
  href: string;
  /** Where its Review button goes, when it has one: copy opens its words to be read, as the workflow menu's Review X lines does. */
  reviewHref?: string;
  /** Copy or a review still to be looked at: nothing handed in has been taken yet, or the review request is still open. Offers Review. */
  pending?: boolean;
};

const entryOf = (item: Activity): Entry => ({
  id: item.id,
  at: item.at,
  author: item.author,
  slug: item.slug,
  prototype: item.prototype,
  kind: item.content ? "copy" : item.note ? "note" : item.like ? "like" : item.reply ? "reply" : "comment",
  text: item.text,
  href: `/prototypes/${item.slug}?v=${item.version}${item.content || item.note || item.doc ? "&content=1" : item.comment ? `&comment=${item.comment}` : ""}`,
  ...(item.content ? { reviewHref: `/prototypes/${item.slug}?v=${item.version}&review-copy=${item.version}` } : {}),
});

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
  const others = all.filter((item) => isFor(item, { name: me }));
  const isNew = (item: { at: string }) => seen !== null && item.at > seen;
  // Reviews finished on the requests this person made: somebody else's answer, waiting to be read.
  const { reviews } = useFeedback();
  const { prototypes } = useStudioData();
  const nameOf = (slug: string) => prototypes.find((prototype) => prototype.slug === slug)?.name ?? slug;
  const reviewed: Entry[] = (reviews ?? [])
    .filter((review) => !!me && review.by.toLowerCase() === me)
    .flatMap((review) =>
      review.reviewers
        .filter((reviewer) => reviewer.doneAt && reviewer.name.toLowerCase() !== me)
        .map((reviewer) => ({
          id: `review:${review.id}:${reviewer.name}`,
          at: reviewer.doneAt!,
          author: reviewer.name,
          slug: review.slug,
          prototype: nameOf(review.slug),
          kind: "review" as const,
          text: reviewer.verdict ? VERDICTS[reviewer.verdict] : undefined,
          href: `/prototypes/${review.slug}?v=${review.version}&comments=1`,
          pending: !review.closedAt,
        })),
    );
  // Copy handed in is still to be looked at while a request on that version has lines nobody has taken. Copy with no request to go by (handed in
  // from Content mode by anyone) is offered until the requests say otherwise; nothing is offered before they have been read.
  const { rows: requests } = useCollaborate();
  const copyPending = (entry: Entry, version: string) => {
    if (!requests) return false;
    const mine = requests.filter((row) => row.kind === "copy" && row.slug === entry.slug && row.version === version);
    return mine.length ? mine.some((row) => !row.closedAt && (row.waiting ?? 0) > 0) : true;
  };
  const entries = [...others.map((item) => {
    const entry = entryOf(item);
    return entry.kind === "copy" ? { ...entry, pending: copyPending(entry, item.version) } : entry;
  }), ...reviewed].sort((a, b) => b.at.localeCompare(a.at));
  return {
    items: others,
    /** Everything to show, newest first. */
    entries,
    // An ask waits for an answer, so it counts until it has one.
    unread: entries.filter(isNew).length + asks.length,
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
    readAll: () => entries.length && markSeen([all[0]?.at ?? "", entries[0].at].sort().pop()!),
  };
}

export type ActivityFeed = ReturnType<typeof useActivity>;
