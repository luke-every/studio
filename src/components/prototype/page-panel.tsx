"use client";

import { useState, useSyncExternalStore } from "react";

import { EyeIcon, EyeOffIcon } from "@/components/shell/nav-icons";
import type { CanvasPage } from "@/lib/canvas-saved";

import { ColorField, Section } from "./edit-fields";

const noSubscription = () => () => {};

/**
 * The properties of the canvas itself, shown when nothing is selected, as Figma's page has: the colour behind everything, how see-through it is,
 * and an eye to put it away. It belongs to this canvas alone, and is kept with it. Until one is chosen the studio's own background shows, and
 * that is the colour offered.
 */
export function PagePanel({ page, onChange }: { page: CanvasPage | undefined; onChange: (next: CanvasPage) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  // Read in the browser only: during hydration it is what the server drew, so the swatch doesn't disagree with it.
  const studio = useSyncExternalStore(noSubscription, () => getComputedStyle(document.documentElement).getPropertyValue("--background").trim(), () => "");
  const color = page?.color ?? (studio || "#ffffff");
  const percent = Math.round((page?.opacity ?? 1) * 100);
  const hidden = !!page?.hidden;
  const set = (patch: Partial<CanvasPage>) => onChange({ color, ...page, ...patch });

  const commitPercent = (text: string) => {
    setDraft(null);
    const typed = Number.parseInt(text, 10);
    if (Number.isFinite(typed)) set({ opacity: Math.min(100, Math.max(0, typed)) / 100 });
  };

  return (
    // Shown when nothing is selected, it is the last thing in the panel.
    <Section title="Page" last>
      <ColorField
        label="Page colour"
        value={color}
        onCommit={(css) => set({ color: css })}
        trailing={
          <span className="flex shrink-0 items-center gap-1">
            <span aria-hidden className="h-4 w-px bg-border" />
            <input
              type="text"
              inputMode="numeric"
              aria-label="Page opacity"
              value={draft ?? String(percent)}
              onFocus={(event) => event.target.select()}
              onChange={(event) => setDraft(event.target.value)}
              onBlur={(event) => draft !== null && commitPercent(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter") event.currentTarget.blur();
                if (event.key === "Escape") setDraft(null);
              }}
              className="h-full w-7 bg-transparent text-right text-foreground outline-none"
            />
            <span className="text-foreground-muted">%</span>
            <button
              type="button"
              aria-label={hidden ? "Show the page colour" : "Hide the page colour"}
              aria-pressed={hidden}
              onClick={() => set({ hidden: !hidden })}
              className="grid size-5 place-items-center rounded-[var(--r-xs)] text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:text-foreground"
            >
              {hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
            </button>
          </span>
        }
      />
    </Section>
  );
}
