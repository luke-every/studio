"use client";

import { useEffect, useState } from "react";

import { kept, keep } from "@/lib/kept";
import { listSharedCopy } from "@/lib/registry/actions";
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
};

export function useSharedCopy(
  token: string,
  on: boolean,
  language = "en",
  /** Only the lines a copywriter was asked for, not every line of the copy. */
  scoped = false,
): SharedCopy {
  const key = `copy-doc:${token}:${language}${scoped ? ":asked" : ""}`;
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
    void listSharedCopy(token, language, scoped).then((result) => {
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
  }, [token, on, language, key, scoped]);
  if (!on) return { status: "idle", sections: [] };
  if (loaded?.key !== key) return { status: "loading", sections: [] };
  return loaded.sections?.length
    ? { status: "ready", sections: loaded.sections, refreshing: !loaded.fresh }
    : { status: "none", sections: [] };
}

/** The languages shown as columns after English's: one column each, headed with its name and code, holding its words for each line (by the line's number). */
export type LanguageColumn = {
  id: string;
  label: string;
  words: ReadonlyMap<number, string>;
};
