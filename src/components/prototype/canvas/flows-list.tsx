"use client";

import { LivePreview } from "@/components/home/live-preview";
import { ChevronDownIcon } from "@/components/shell/nav-icons";

/** A flow made on the canvas, as the list in Dev view shows it: the first screen, its name and when it was last saved. */
export type FlowRow = { id: string; name: string; /** When it was last saved, if it was kept since this was written down. */ edited?: string; /** The address of its first screen. */ src: string };

/** "Edited 4 days ago": worked out here, outside a render, so it is the time as it is asked. */
function editedAgo(iso: string) {
  const minutes = Math.round((Date.now() - new Date(iso).getTime()) / 60_000);
  if (minutes < 1) return "Edited just now";
  if (minutes < 60) return `Edited ${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `Edited ${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  const days = Math.round(hours / 24);
  if (days < 14) return `Edited ${days} ${days === 1 ? "day" : "days"} ago`;
  const weeks = Math.round(days / 7);
  return `Edited ${weeks} weeks ago`;
}

/** A section's title in the left panel: it folds the section away and opens it again. */
export function SectionTitle({ title, open, onToggle, rule = false }: { title: string; open: boolean; onToggle: () => void; rule?: boolean }) {
  return (
    <button
      type="button"
      aria-expanded={open}
      onClick={onToggle}
      className={`flex h-8 w-full shrink-0 cursor-default items-center gap-1 px-3 text-left text-12 font-medium text-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)] ${rule ? "border-t border-divider" : ""}`}
    >
      <ChevronDownIcon className={`size-3.5 text-foreground-subtle transition-transform duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${open ? "" : "-rotate-90"}`} />
      {title}
    </button>
  );
}

/** The flows of the canvas, one under another, above the layers: each opens the canvas on it. */
export function FlowsList({ rows, onOpen, open, onToggle }: { rows: FlowRow[]; onOpen: (id: string) => void; open: boolean; onToggle: () => void }) {
  if (!rows.length) return null;
  return (
    <>
      <SectionTitle title="Flows" open={open} onToggle={onToggle} />
      {open ? <FlowItems rows={rows} onOpen={onOpen} /> : null}
    </>
  );
}

function FlowItems({ rows, onOpen }: { rows: FlowRow[]; onOpen: (id: string) => void }) {
  return (
    <ul aria-label="Flows" data-scroll="" className="flex max-h-64 shrink-0 flex-col gap-1 overflow-y-auto px-2 pb-2">
      {rows.map((row) => (
        <li key={row.id}>
          <button
            type="button"
            onClick={() => onOpen(row.id)}
            className="flex w-full cursor-default items-center gap-3 rounded-[var(--r-md)] p-1 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
          >
            <span className="relative size-16 shrink-0 overflow-hidden rounded-[var(--r-sm)] border border-border bg-surface-inset">
              <LivePreview src={row.src} title={row.name} />
            </span>
            <span className="flex min-w-0 flex-col gap-0.5">
              <span className="truncate text-12 font-medium text-foreground">{row.name}</span>
              {row.edited ? <span className="truncate text-11 text-foreground-subtle">{editedAgo(row.edited)}</span> : null}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}
