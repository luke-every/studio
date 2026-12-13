"use client";

import { useEffect, useMemo, useState } from "react";

import { listSharedCopy } from "@/lib/registry/actions";
import { languageName } from "@/lib/languages";
import { useSwitch } from "@/lib/use-flag";

import type { LanguageColumn } from "./shared-copy";

/**
 * The languages the document has a column for. A language with words for some line is on until it is turned off, and one with none is off until it is turned
 * on (each choice is remembered); every one is read while `active`, which is how the empty ones are known. `toggles` is what the menu lists; `columns` is what the document draws.
 */
export function useDocColumns(token: string, active: boolean) {
  const [offDe, setOffDe] = useSwitch("copy-doc.off.de");
  const [offNl, setOffNl] = useSwitch("copy-doc.off.nl");
  const [offFr, setOffFr] = useSwitch("copy-doc.off.fr");
  const [onDe, setOnDe] = useSwitch("copy-doc.on.de");
  const [onNl, setOnNl] = useSwitch("copy-doc.on.nl");
  const [onFr, setOnFr] = useSwitch("copy-doc.on.fr");
  const [words, setWords] = useState<Record<string, ReadonlyMap<number, string>>>({});
  useEffect(() => {
    if (!active) return undefined;
    let stale = false;
    for (const id of ["de", "nl", "fr"]) {
      void listSharedCopy(token, id).then((result) => {
        if (stale || !result.ok) return;
        const map = new Map((result.value ?? []).flatMap((section) => section.entries.map((entry) => [entry.index, entry.other ?? ""] as const)));
        setWords((now) => ({ ...now, [id]: map }));
      });
    }
    return () => {
      stale = true;
    };
  }, [token, active]);
  // Not shown until it has been read: a column that would be empty is never drawn and taken away again.
  const all = ([
    { id: "de", off: offDe, setOff: setOffDe, on: onDe, setOn: setOnDe },
    { id: "nl", off: offNl, setOff: setOffNl, on: onNl, setOn: setOnNl },
    { id: "fr", off: offFr, setOff: setOffFr, on: onFr, setOn: setOnFr },
  ] as const).map((one) => ({ ...one, shown: !one.off && (one.on || [...(words[one.id]?.values() ?? [])].some((text) => text.trim() !== "")) }));
  const wantedKey = all.filter((one) => one.shown).map((one) => one.id).join(",");
  const columns = useMemo<LanguageColumn[]>(
    () =>
      wantedKey
        .split(",")
        .filter(Boolean)
        .map((id) => ({ id, label: `${languageName(id)} (${id.toUpperCase()})`, words: words[id] ?? new Map<number, string>() })),
    [wantedKey, words],
  );
  const toggles = all.map((one) => ({
    id: one.id,
    name: languageName(one.id),
    on: one.shown,
    onToggle: () => {
      one.setOff(one.shown);
      one.setOn(!one.shown);
    },
  }));
  return { columns, toggles };
}
