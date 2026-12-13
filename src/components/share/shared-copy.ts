"use client";

import { useCallback, useEffect, useState } from "react";

import { kept, keep } from "@/lib/kept";
import { listSharedCopy, sharedCopyVersion } from "@/lib/registry/actions";
import type { CopySection } from "@/lib/registry/content";

/**
 * What the copy document reads and is drawn from, kept apart from the document's editor (`copy-doc.tsx`) so a page that
 * only needs to know about the words doesn't download the editor with them: it is loaded when the document is opened.
 */

/** The version's words, read once the document is wanted. `none`: the version carries no copy file to list. `refreshing`: what is shown is what this browser kept from last time, and the words are being read again. */
export type SharedCopy = {
  status: "idle" | "loading" | "ready" | "none";
  sections: CopySection[];
  refreshing?: boolean;
  /** What changed in the copy since this browser last marked the document as seen: lines it didn't have and lines whose English is different. Null when nothing has. */
  news: { since: string; added: number; changed: number } | null;
  /** Takes what is there as seen: the marks go until the words change again. */
  markSeen: () => void;
};

export function useSharedCopy(
  token: string,
  on: boolean,
  language = "en",
  /** Only the lines a copywriter was asked for, not every line of the copy. */
  scoped = false,
): SharedCopy {
  // The version this person last read to its end: what is marked is what changed since. Kept in this browser; a first visit has nothing to be told about.
  const seenKey = `copy-seen:${token}`;
  const [looked, setLooked] = useState(0);
  const [since, setSince] = useState<string | null>(null);
  const key = `copy-doc:${token}:${language}${scoped ? ":asked" : ""}:${since ?? ""}`;
  useEffect(() => {
    if (!on) return undefined;
    let stale = false;
    const seen = kept<string>(seenKey);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- what this browser kept is read after the page is there
    setSince(seen);
    if (!seen)
      void sharedCopyVersion(token).then((result) => {
        if (!stale && result.ok) keep(seenKey, result.value);
      });
    return () => {
      stale = true;
    };
  }, [token, on, seenKey, looked]);
  const [loaded, setLoaded] = useState<{
    key: string;
    sections: CopySection[] | null;
    fresh: boolean;
  } | null>(null);
  useEffect(() => {
    if (!on) return undefined;
    let stale = false;
    // What was kept is of every line, or of the lines asked for at the time: a copywriter's list is read fresh, or it shows sections they were never asked for until the read comes back.
    const before = scoped ? null : kept<CopySection[]>(key);
    if (before?.length)
      // eslint-disable-next-line react-hooks/set-state-in-effect -- what was kept is read in the browser, after the page is there
      setLoaded((now) =>
        now?.key === key ? now : { key, sections: before, fresh: false },
      );
    void listSharedCopy(token, language, scoped, since ?? undefined).then((result) => {
      if (stale) return;
      const sections = result.ok ? result.value : null;
      if (sections?.length && !scoped) keep(key, sections);
      // The same words as are shown change nothing, so the document is not drawn again.
      setLoaded((now) =>
        now?.key === key &&
        JSON.stringify(now.sections) === JSON.stringify(sections)
          ? { ...now, fresh: true }
          : { key, sections, fresh: true },
      );
    });
    return () => {
      stale = true;
    };
  }, [token, on, language, key, scoped, since]);
  const markSeen = useCallback(() => {
    void sharedCopyVersion(token).then((result) => {
      if (!result.ok) return;
      keep(seenKey, result.value);
      setLooked((one) => one + 1);
    });
  }, [token, seenKey]);
  if (!on) return { status: "idle", sections: [], news: null, markSeen };
  if (loaded?.key !== key) return { status: "loading", sections: [], news: null, markSeen };
  const entries = (loaded.sections ?? []).flatMap((group) => group.entries);
  const added = entries.filter((entry) => entry.flag === "new").length;
  const changed = entries.filter((entry) => entry.flag === "changed").length;
  const news = since && (added || changed) ? { since, added, changed } : null;
  return loaded.sections?.length
    ? { status: "ready", sections: loaded.sections, refreshing: !loaded.fresh, news, markSeen }
    : { status: "none", sections: [], news: null, markSeen };
}

/** The languages shown as columns after English's: one column each, headed with its name and code, holding its words for each line (by the line's number). */
export type LanguageColumn = {
  id: string;
  label: string;
  words: ReadonlyMap<number, string>;
};
