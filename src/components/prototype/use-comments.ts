"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";

import { setupOf, type Anchor, type Comment, type CommentKind } from "@/lib/comments";
import { useUser } from "@/lib/use-user";
import { addComment, addSharedComment, deleteComment, editNote, likeComment, likeSharedComment, listComments, listSharedComments, resolveComment, undoClaudeChange } from "@/lib/registry/actions";

import { REVIEW_COMMENTED } from "@/lib/review-events";
import { useSharedComments } from "./shared-comments";

const SHOW_KEY = "proto.show-comments";
const showListeners = new Set<() => void>();

/** Whether pins are drawn. Per person, so it is browser state: on unless somebody turned it off. */
function readShown() {
  try {
    return localStorage.getItem(SHOW_KEY) !== "off";
  } catch {
    return true;
  }
}

export function useShowComments() {
  const shown = useSyncExternalStore(
    (listener) => {
      showListeners.add(listener);
      return () => void showListeners.delete(listener);
    },
    readShown,
    () => true,
  );
  const set = useCallback((next: boolean) => {
    try {
      localStorage.setItem(SHOW_KEY, next ? "on" : "off");
    } catch {
      // Blocked storage: it lasts until the page is left.
    }
    showListeners.forEach((listener) => listener());
  }, []);
  return [shown, set] as const;
}

/** Comments with a save in flight (deleting, resolving), wherever they are drawn: the save waits on the store, and what it is saving should show it. */
const working = new Set<string>();
const workingListeners = new Set<() => void>();
const setWorking = (id: string, on: boolean) => {
  if (on) working.add(id);
  else working.delete(id);
  workingListeners.forEach((listener) => listener());
};

export function useWorking(id: string) {
  return useSyncExternalStore(
    (listener) => {
      workingListeners.add(listener);
      return () => void workingListeners.delete(listener);
    },
    () => working.has(id),
    () => false,
  );
}

/** Saves of this person's own in flight, and how many have been started: a read that overlapped one may be older than what it would overwrite. */
let inflight = 0;
let started = 0;
const track = <T,>(save: Promise<T>) => {
  inflight++;
  started++;
  return save.finally(() => void inflight--);
};

/** The review request this page is for, if any (its address is /r/<prototype>/<request>): comments left here are offered to it (the server keeps the tag only if it fits). */
const reviewOpened = () => /^\/r\/[^/]+\/([^/]+)/.exec(window.location.pathname)?.[1];

const POLL_MS = 20_000;
/** While Claude is at work on a thread (a live version), so its answer shows soon after it is written. */
const WORKING_POLL_MS = 3_000;

/**
 * The comments on the other versions of a prototype, by version key, read when the panel is opened and whenever the
 * window is come back to. Read only: they are somebody else's history, and changing one happens on its own version.
 */
export function useOtherComments(slug: string | undefined, keys: string[], active: boolean) {
  const sharedAs = useSharedComments();
  const wanted = keys.join(" ");
  const [found, setFound] = useState<Record<string, Comment[]>>({});

  useEffect(() => {
    if (!slug || !wanted || !active || sharedAs) return;
    let current = true;
    const read = () => {
      if (document.visibilityState === "hidden") return;
      for (const key of wanted.split(" ")) {
        void listComments(slug, key).then((result) => {
          if (current && result.ok) setFound((now) => (JSON.stringify(now[key]) === JSON.stringify(result.value) ? now : { ...now, [key]: result.value }));
        });
      }
    };
    read();
    window.addEventListener("focus", read);
    return () => {
      current = false;
      window.removeEventListener("focus", read);
    };
  }, [slug, wanted, active, sharedAs]);

  return found;
}

/**
 * The comments on one version. Read when it is opened, again whenever the
 * window is come back to, and every twenty seconds while it is in view, which is
 * how somebody else's comments and likes show up without a refresh. (The
 * store is a repository, so there is nothing to push from: asking is the
 * boring way, and it stops while the tab is hidden.) A list grows, and
 * comments get resolved or deleted.
 */
export function useComments(slug: string | undefined, version: string | undefined, chosenBy: string, variant?: string, active = true) {
  const { profileOf } = useUser();
  const sharedAs = useSharedComments();
  // On a review link, comments are left as the person it is for, whoever this browser has chosen to be.
  const by = sharedAs?.as ?? chosenBy;
  const avatar = by ? profileOf(by).avatar : undefined;
  const target = slug && version ? { slug, version } : undefined;
  const key = target ? `${slug}/${version}` : "";
  const [loaded, setLoaded] = useState<{ key: string; list: Comment[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Claude is answering a thread here; and a count bumped after posting, since a post may be what asked it.
  const claudeBusy = !!loaded?.list.some((item) => item.claude);
  const [posted, setPosted] = useState(0);
  // Claude's reply whose change has just arrived while this page was watching it work: said once, with a way to undo it.
  const [changed, setChanged] = useState<Comment | null>(null);
  const seen = useRef<Comment[]>([]);
  useEffect(() => {
    seen.current = loaded?.key === key ? loaded.list : [];
  });

  useEffect(() => {
    if (!slug || !version) return;
    let current = true;
    const read = () => {
      if (document.visibilityState === "hidden") return;
      const before = started;
      void (sharedAs ? listSharedComments(sharedAs.token, version === "doc") : listComments(slug, version)).then((result) => {
        // One that overlapped a save of ours would put back what the save has just changed; the next one will be right.
        if (!current || inflight || started !== before) return;
        if (result.ok) {
          const arrived = result.value.find((item) => item.undo === "offered" && seen.current.some((was) => was.id === item.id && was.claude));
          if (arrived) setChanged(arrived);
          setLoaded((now) => (now && now.key === key && JSON.stringify(now.list) === JSON.stringify(result.value) ? now : { key, list: result.value }));
        } else setError(result.error);
      });
    };
    read();
    // Read once whatever happens (the count on the bar needs it); kept fresh only while the comments are in play.
    if (!active) {
      return () => {
        current = false;
      };
    }
    const timer = window.setInterval(read, claudeBusy ? WORKING_POLL_MS : POLL_MS);
    window.addEventListener("focus", read);
    document.addEventListener("visibilitychange", read);
    return () => {
      current = false;
      window.clearInterval(timer);
      window.removeEventListener("focus", read);
      document.removeEventListener("visibilitychange", read);
    };
  }, [slug, version, key, active, sharedAs, claudeBusy, posted]);

  const replace = (next: Comment) =>
    setLoaded((now) => (now && now.key === key ? { key, list: now.list.map((item) => (item.id === next.id ? next : item)) } : now));

  /**
   * Posts a comment; the comment, or null if it couldn't be saved. It is on the list at once, as a comment still being saved
   * (which breathes), and is swapped for the saved one when that lands or taken away again if it fails.
   */
  const add = async (text: string, anchor: Anchor, setup?: string, device?: string, note?: boolean, kind?: CommentKind) => {
    if (!target) return null;
    const pendingId = `pending-${crypto.randomUUID()}`;
    const kept = setupOf(setup === undefined ? variant : setup);
    setLoaded((now) => {
      const list = now && now.key === key ? now.list : [];
      const n = Math.max(0, ...list.filter((item) => setupOf(item.variant) === kept && !item.note === !note).map((item) => item.n)) + 1;
      const pending: Comment = { id: pendingId, n, author: { login: "pending", name: by || "Someone" }, at: new Date().toISOString(), text: text.trim(), anchor, variant: kept, device, note: note || undefined, kind: kind && kind !== "feedback" ? kind : undefined };
      return { key, list: [...list, pending] };
    });
    setWorking(pendingId, true);
    const result = await track(sharedAs ? addSharedComment(sharedAs.token, { text, anchor, variant: kept, device, note, kind, by, avatar, review: reviewOpened() }, version === "doc") : addComment({ ...target, text, anchor, variant: kept, device, note, kind, by, avatar, review: reviewOpened() })).finally(() => setWorking(pendingId, false));
    if (!result.ok) {
      setLoaded((now) => (now && now.key === key ? { key, list: now.list.filter((item) => item.id !== pendingId) } : now));
      setError(result.error);
      return null;
    }
    setError(null);
    if (sharedAs?.as) window.dispatchEvent(new Event(REVIEW_COMMENTED));
    setPosted((count) => count + 1);
    // Swapped in place; if a refresh has dropped the pending one meanwhile, the saved comment is added unless it is already there.
    setLoaded((now) => {
      if (!now || now.key !== key) return now;
      if (now.list.some((item) => item.id === pendingId)) return { key, list: now.list.map((item) => (item.id === pendingId ? result.value : item)) };
      return now.list.some((item) => item.id === result.value.id) ? now : { key, list: [...now.list, result.value] };
    });
    return result.value;
  };

  const reply = async (parent: Comment, text: string) => {
    if (!target) return false;
    const result = await track(sharedAs ? addSharedComment(sharedAs.token, { text, parentId: parent.id, by, avatar }, version === "doc") : addComment({ ...target, text, parentId: parent.id, by, avatar }));
    if (!result.ok) {
      setError(result.error);
      return false;
    }
    setError(null);
    setPosted((count) => count + 1);
    setLoaded((now) => ({ key, list: [...(now && now.key === key ? now.list : []), result.value] }));
    return true;
  };

  /** Liking or unliking shows at once, and is put back if it couldn't be saved. */
  const like = async (comment: Comment, liked: boolean) => {
    if (!target || !by) return;
    const others = (comment.likes ?? []).filter((name) => name !== by);
    replace({ ...comment, likes: liked ? [...others, by] : others });
    const result = await track(sharedAs ? likeSharedComment(sharedAs.token, { id: comment.id, by, liked, avatar }, version === "doc") : likeComment({ ...target, id: comment.id, by, liked, avatar }));
    if (result.ok) replace(result.value);
    else {
      replace(comment);
      setError(result.error);
    }
  };

  /** Resolving or reopening shows at once, and is put back if it couldn't be saved. */
  const resolve = async (comment: Comment, resolved: boolean) => {
    if (!target || sharedAs) return;
    replace({ ...comment, resolvedAt: resolved ? new Date().toISOString() : undefined });
    const result = await track(resolveComment({ ...target, id: comment.id, resolved }));
    if (result.ok) replace(result.value);
    else {
      replace(comment);
      setError(result.error);
    }
  };

  /** Puts back what Claude changed for a reply of its (a live version), or makes the change again, without running Claude. What stopped it, in words, or null. */
  const undo = async (reply: Comment, redo = false) => {
    if (!target) return null;
    const result = await track(undoClaudeChange({ slug: target.slug, id: reply.id, redo }));
    // Read again either way: a change that couldn't be put back is no longer offered.
    setPosted((count) => count + 1);
    return result.ok ? null : result.error;
  };

  /** Rewrites a note at once; put back if it can't be saved. */
  const edit = async (note: Comment, text: string) => {
    if (!target || sharedAs || !text.trim() || text.trim() === note.text) return;
    replace({ ...note, text: text.trim() });
    const result = await track(editNote({ ...target, id: note.id, text }));
    if (result.ok) replace(result.value);
    else {
      replace(note);
      setError(result.error);
    }
  };

  const remove = async (comment: Comment) => {
    if (!target || sharedAs) return;
    setWorking(comment.id, true);
    const result = await track(deleteComment({ ...target, id: comment.id })).finally(() => setWorking(comment.id, false));
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setLoaded((now) =>
      now && now.key === key ? { key, list: now.list.filter((item) => item.id !== comment.id && item.parentId !== comment.id) } : now,
    );
  };

  // Comments are what has pins and rows; a reply belongs to the comment it answers.
  const every = loaded && loaded.key === key ? loaded.list : [];
  // Pins belong to the setup they were left on; the list of every comment on the version is not so particular.
  const all = every.filter((item) => setupOf(item.variant) === setupOf(variant));
  const replies: Record<string, Comment[]> = {};
  for (const item of every) if (item.parentId) (replies[item.parentId] ??= []).push(item);

  return { comments: all.filter((item) => !item.parentId), everything: every.filter((item) => !item.parentId), replies, error, add, reply, resolve, like, remove, edit, undo, changed, refresh: () => setPosted((count) => count + 1) };
}
