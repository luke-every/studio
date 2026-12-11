"use client";

import { useEffect, useState } from "react";

import type { ComponentRecord } from "@/lib/registry/components";

import { SectionTitle } from "./flows-list";

/** A component the prototype changes, as the list in Dev view shows it. */
export type ComponentRow = Pick<ComponentRecord, "name" | "status" | "props" | "diff">;

/** The components a live version changes. Asked once when Dev view opens; nothing is shown while it loads or if it can't be read. */
export function useComponents(slug: string | undefined, enabled: boolean) {
  const [rows, setRows] = useState<ComponentRow[]>([]);
  useEffect(() => {
    if (!slug || !enabled) return undefined;
    let stale = false;
    fetch(`/api/components?slug=${encodeURIComponent(slug)}`)
      .then((response) => response.json())
      .then((body: { ok?: boolean; components?: ComponentRow[] }) => !stale && setRows(body.ok ? (body.components ?? []) : []))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [slug, enabled]);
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
export function ComponentsList({ rows, open, onToggle }: { rows: ComponentRow[]; open: boolean; onToggle: () => void }) {
  if (!rows.length) return null;
  return (
    <>
      <SectionTitle title="Components" open={open} onToggle={onToggle} rule />
      {open ? (
        <ul aria-label="Components" className="flex max-h-64 shrink-0 flex-col overflow-y-auto px-2 pb-2">
          {rows.map((row) => (
            <li key={row.name} className="flex flex-col gap-0.5 rounded-[var(--r-md)] px-1 py-1.5">
              <span className="flex items-center gap-2">
                <span className="truncate text-12 font-medium text-foreground">{row.name}</span>
                <span className="shrink-0 rounded-[var(--r-sm)] border border-border px-1 text-11 text-foreground-subtle">{row.status === "new" ? "New" : "Extended"}</span>
              </span>
              <span className="truncate text-11 text-foreground-subtle">{detail(row)}</span>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );
}
