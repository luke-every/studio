"use client";

import { useEffect, useMemo, useState } from "react";

import { listSharedCopy } from "@/lib/registry/actions";
import { languageName } from "@/lib/languages";
import { useSwitch } from "@/lib/use-flag";

import type { LanguageColumn } from "./shared-copy";

/**
 * The languages the document has a column for: each is on until it is turned off (remembered), and each on holds that language's words for every line, read while
 * `active`. `toggles` is what the menu lists; `columns` is what the document draws.
 */
export function useDocColumns(token: string, active: boolean) {
  const [offDe, setOffDe] = useSwitch("copy-doc.off.de");
  const [offNl, setOffNl] = useSwitch("copy-doc.off.nl");
  const [offFr, setOffFr] = useSwitch("copy-doc.off.fr");
  const all = [
    { id: "de", off: offDe, set: setOffDe },
    { id: "nl", off: offNl, set: setOffNl },
    { id: "fr", off: offFr, set: setOffFr },
  ] as const;
  const wantedKey = all.filter((one) => !one.off).map((one) => one.id).join(",");
  const [words, setWords] = useState<Record<string, ReadonlyMap<number, string>>>({});
  useEffect(() => {
    if (!active) return undefined;
    let stale = false;
    for (const id of wantedKey.split(",").filter(Boolean)) {
      void listSharedCopy(token, id).then((result) => {
        if (stale || !result.ok) return;
        const map = new Map((result.value ?? []).flatMap((section) => section.entries.map((entry) => [entry.index, entry.other ?? ""] as const)));
        setWords((now) => ({ ...now, [id]: map }));
      });
    }
    return () => {
      stale = true;
    };
  }, [token, wantedKey, active]);
  const columns = useMemo<LanguageColumn[]>(
    () =>
      wantedKey
        .split(",")
        .filter(Boolean)
        .map((id) => ({ id, label: `${languageName(id)} (${id.toUpperCase()})`, words: words[id] ?? new Map<number, string>() })),
    [wantedKey, words],
  );
  const toggles = all.map((one) => ({ id: one.id, name: languageName(one.id), on: !one.off, onToggle: () => one.set(!one.off) }));
  return { columns, toggles };
}
