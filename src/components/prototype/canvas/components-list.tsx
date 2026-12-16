"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";

import type { ComponentRecord, Components } from "@/lib/registry/components";

import { ComponentTag } from "@/components/prototype/component-tag";

import { ComponentSheet, stageAddress, stageSeed } from "./component-sheet";
import { ComponentThumb } from "./component-thumb";
import { SectionTitle } from "./flows-list";

/** A component the prototype changes, as the list in Dev view shows it. */
export type ComponentRow = ComponentRecord;
export type { Components };
const NONE: Components = { changed: [], used: [] };

/**
 * The components a version changes. A pushed version holds its own list (`components.json`, made when it was pushed), so it is read from there; the working copy's is worked
 * out from its folder. Asked once when Dev view opens; nothing is shown while it loads or if it can't be read (a version pushed before this has none).
 */
export function useComponents(slug: string | undefined, enabled: boolean, pushed?: string) {
  const [rows, setRows] = useState<Components>(NONE);
  useEffect(() => {
    if (!slug || !enabled) return undefined;
    let stale = false;
    const read = (address: string) =>
      fetch(address)
        .then((response) => response.json() as Promise<{ ok?: boolean } & Partial<Components>>)
        .catch(() => ({}) as { ok?: boolean } & Partial<Components>);
    // A version pushed before dummy content was made holds none. On the machine that made it, the working folder's types give it: the same component by name. Both are waited for,
    // so neither can arrive after the other and undo it.
    void Promise.all([read(pushed ? `${pushed}/components.json` : `/api/components?slug=${encodeURIComponent(slug)}`), pushed ? read(`/api/components?slug=${encodeURIComponent(slug)}`) : Promise.resolve(null)]).then(([body, here]) => {
      if (stale) return;
      if (!(pushed || body.ok)) return setRows(NONE);
      const samples = new Map((here?.ok ? here.changed ?? [] : []).flatMap((one) => (one.sample ? [[one.name, one.sample] as const] : [])));
      const changed = (body.changed ?? []).map((one) => (one.sample || !samples.has(one.name) ? one : { ...one, sample: samples.get(one.name) }));
      setRows({ changed, used: body.used ?? [] });
    });
    return () => {
      stale = true;
    };
  }, [slug, enabled, pushed]);
  return rows;
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What differs from production's, in a few words: "1 prop added, 2 removed". */
function detail(row: ComponentRow) {
  if (row.status === "new" || !row.diff) return plural(row.props.length, "prop");
  const parts = [
    row.diff.added.length ? `${plural(row.diff.added.length, "prop")} added` : "",
    row.diff.removed.length ? `${row.diff.removed.length} removed` : "",
    row.diff.changed.length ? `${row.diff.changed.length} changed` : "",
  ].filter(Boolean);
  return parts.join(", ") || "Code changed";
}

/** The components of the prototype that are new or extended, one under another, between the flows and the layers. */
export function ComponentsList({ components, stage, open, onToggle }: { components: Components; /** The prototype, and the address of its dev server, which draws a component alone. */ stage: { slug: string; base?: string; built?: boolean }; open: boolean; onToggle: () => void }) {
  const [shown, setShown] = useState<ComponentRow | null>(null);
  const [showUsed, setShowUsed] = useState(false);
  // Each thumbnail mounts the whole page in a frame of its own to find what the component is given, and the stage waits only a few seconds for it. So they go one after another,
  // and none is started while a component is open: its own frame must not be starved of the machine, or it gives up on the page and draws with placeholders, which many components can't.
  const [settled, setSettled] = useState<Set<string>>(() => new Set());
  const { changed: rows, used } = components;
  // The stage draws only what the prototype's list names, so the list is written before the first thumbnail asks (a pushed version has its own).
  const [listed, setListed] = useState(!!stage.built);
  useEffect(() => {
    if (stage.built || !stage.base || !rows.length) return undefined;
    let stale = false;
    // The stage is compiled on its first request, which is the slow part: it is asked for once, here, so the thumbnails don't all wait on it at once.
    fetch(`/api/components?slug=${encodeURIComponent(stage.slug)}`, { method: "POST" })
      // The stage mounts the prototype's page to find what a component is given, so its page is compiled too, not only the stage.
      .then(() => Promise.all([`${stage.base!.replace(/\/$/, "")}/studio-stage?warm=1`, `${stage.base!.replace(/\/$/, "")}/`].map((address) => fetch(address, { mode: "no-cors" }).catch(() => undefined))))
      .then(() => !stale && setListed(true))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [stage.built, stage.base, stage.slug, rows.length]);
  if (!rows.length && !used.length) return null;
  return (
    <>
      <SectionTitle title="Components" open={open} onToggle={onToggle} rule />
      {open ? (
        <ul aria-label="Components" data-scroll="" className="flex max-h-64 min-h-0 shrink flex-col overflow-y-auto px-2 pb-2">
          {rows.map((row, index) => (
            <li key={row.name}>
              <button
                type="button"
                onClick={() => setShown(row)}
                className="flex w-full cursor-default items-center gap-3 rounded-[var(--r-md)] p-1 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
              >
                <span className="relative size-16 shrink-0 overflow-hidden rounded-[var(--r-sm)] border border-border bg-surface-inset">
                  {stage.base && listed && (settled.has(row.name) || (!shown && (index === 0 || settled.has(rows[index - 1].name)))) ? (
                    <ComponentThumb src={stageAddress(stage.base, row.name, stageSeed(row), row.file)} title={row.label ?? row.name} priority={index} onSettled={() => setSettled((now) => new Set(now).add(row.name))} />
                  ) : null}
                </span>
                <span className="flex min-w-0 flex-col items-start gap-1">
                  <span className="max-w-full truncate text-12 font-medium text-foreground">{row.label ?? row.name}</span>
                  <ComponentTag component={row} />
                  <span className="max-w-full truncate text-11 text-foreground-subtle">{detail(row)}</span>
                </span>
              </button>
            </li>
          ))}
          {showUsed
            ? used.map((one) => (
                <li key={one.name} title={one.file} className="truncate px-1 py-1 text-12 text-foreground-muted">
                  {one.name}
                </li>
              ))
            : null}
          {used.length ? (
            <li>
              <button
                type="button"
                aria-expanded={showUsed}
                onClick={() => setShowUsed((now) => !now)}
                className="w-full cursor-default rounded-[var(--r-md)] px-1 py-1.5 text-left text-11 text-foreground-subtle transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset hover:text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
              >
                {showUsed ? "Hide" : "Show"} existing components used ({used.length})
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      {shown ? createPortal(<ComponentSheet component={shown} slug={stage.slug} base={stage.base} built={stage.built} listed={listed} onClose={() => setShown(null)} />, document.body) : null}
    </>
  );
}
