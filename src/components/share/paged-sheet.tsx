"use client";

import { useState, type ReactNode } from "react";

import { CheckIcon, ChevronRightIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";

import { AboutSheet } from "./about-sheet";

/** A page a row of the sheet's first page leads to: its title, and what is on it. */
export type SheetPage = { title: string; body: ReactNode };

/**
 * One sheet from the bottom of the screen whose first page is a list of rows, each leading to a page of its own, the way Settings does:
 * the sheet stays where it is and only what is in it moves, forward to the left and back to the right. As tall as the page showing, up to
 * 90% of the screen, scrolling beyond that. Starts on the first page each time it opens.
 */
export function PagedSheet({
  open,
  onClose,
  label,
  home,
  pages,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  /** The first page, given the way to open another. */
  home: (go: (id: string) => void) => ReactNode;
  pages: Record<string, SheetPage>;
}) {
  const [at, setAt] = useState<{ id: string | null; forward: boolean }>({ id: null, forward: true });
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setAt({ id: null, forward: true });
  }
  const page = at.id ? pages[at.id] : undefined;

  return (
    <AboutSheet open={open} onClose={onClose} label={label}>
      {/* Keyed by the page, so each one arrives: from the right going in, from the left coming back. */}
      <div key={at.id ?? "home"} className={`${at.forward ? "step-in-right" : "step-in-left"} [--step-delay:0s]`}>
        <div data-step-body className="flex flex-col gap-6">
          {page ? (
            <>
              <div className="-ml-2 flex items-center gap-1">
                <IconButton label="Back" onClick={() => setAt({ id: null, forward: false })}>
                  <ChevronRightIcon className="size-4 rotate-180" />
                </IconButton>
                <h2 className="text-16 font-medium text-foreground">{page.title}</h2>
              </div>
              {page.body}
            </>
          ) : (
            home((id) => setAt({ id, forward: true }))
          )}
        </div>
      </div>
    </AboutSheet>
  );
}

/** Rows in one card with a hairline between each, as in Settings. */
export function SheetRows({ children }: { children: ReactNode }) {
  return <div className="flex flex-col divide-y divide-divider overflow-hidden rounded-[var(--r-group)] border border-divider bg-surface-elevated">{children}</div>;
}

const rowClass = "flex min-h-12 w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] active:bg-surface-hover";

/** A row that leads to a page: its name, what is chosen there now, and a chevron. */
export function SheetRow({ label, value, onClick }: { label: string; value?: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className={rowClass}>
      <span className="text-14 text-foreground">{label}</span>
      <span className="flex min-w-0 items-center gap-2">
        {value ? <span className="truncate text-14 text-foreground-muted">{value}</span> : null}
        <ChevronRightIcon className="size-4 shrink-0 text-foreground-muted" />
      </span>
    </button>
  );
}

/** One of a list to choose from: ticked when it is the one chosen. */
export function SheetChoice({ label, detail, on, onClick }: { label: string; detail?: string; on: boolean; onClick: () => void }) {
  return (
    <button type="button" role="radio" aria-checked={on} onClick={onClick} className={rowClass}>
      <span className={`text-14 ${on ? "text-foreground" : "text-foreground-muted"}`}>{label}</span>
      <span className="flex items-center gap-2">
        {detail ? <span className="text-12 uppercase text-foreground-subtle">{detail}</span> : null}
        <CheckIcon className={`size-4 text-foreground ${on ? "" : "invisible"}`} />
      </span>
    </button>
  );
}
