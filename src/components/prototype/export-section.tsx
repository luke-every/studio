"use client";

import { useState } from "react";

import { ChevronDownIcon, MinusIcon, PlusIcon } from "@/components/shell/nav-icons";
import { Section, PanelButton } from "@/components/prototype/edit-fields";
import type { ExportSetting } from "@/lib/canvas-saved";
import { parseSize } from "@/lib/export-layer";

const SIZES = ["0.5x", "1x", "1.5x", "2x", "3x", "4x"];
const FORMATS: { value: ExportSetting["format"]; label: string }[] = [
  { value: "webp", label: "WebP" },
  { value: "png", label: "PNG" },
  { value: "jpeg", label: "JPEG" },
];
const well = "bg-surface-inset rounded-[var(--r-md)]";

const fresh = (): ExportSetting => ({ id: Math.random().toString(36).slice(2, 8), size: "1x", format: "webp", quality: 80 });

/** The size, typed (`1500w`, `500h`, `2x`) or picked from the list beside it. It keeps what is typed until it is a size, and goes back to the last good one if it is left as not. */
function SizeBox({ value, onCommit }: { value: string; onCommit: (size: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  const shown = draft ?? value;
  const bad = draft !== null && !parseSize(draft);
  const commit = () => {
    if (draft !== null && parseSize(draft)) onCommit(draft.trim().toLowerCase());
    setDraft(null);
  };
  return (
    <span className={`${well} relative flex h-6 min-w-0 flex-1 items-center focus-within:ring-1 focus-within:ring-[var(--selection)] ${bad ? "ring-1 ring-[var(--selection)]" : ""}`}>
      <input
        aria-label="Export size"
        aria-invalid={bad}
        value={shown}
        spellCheck={false}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === "Enter") event.currentTarget.blur();
          if (event.key === "Escape") setDraft(null);
        }}
        className="h-full min-w-0 flex-1 bg-transparent px-2 text-11 text-foreground outline-none"
      />
      <span className="relative grid size-6 shrink-0 place-items-center text-foreground-subtle">
        <ChevronDownIcon className="size-3.5" />
        <select aria-label="Export scale" value="" onChange={(event) => event.target.value && (setDraft(null), onCommit(event.target.value))} className="absolute inset-0 size-full cursor-pointer opacity-0">
          <option value="" hidden />
          {SIZES.map((one) => (
            <option key={one} value={one}>
              {one}
            </option>
          ))}
        </select>
      </span>
    </span>
  );
}

/**
 * A layer's Export, as Figma has it: a row for each file it makes (a size, a format, how hard it is compressed), and one button that makes them all.
 * The rows are the layer's own, kept with it; `onExport` draws them.
 */
export function ExportSection({ name, settings, onChange, onExport }: { name: string; settings: ExportSetting[] | undefined; onChange: (next: ExportSetting[] | undefined) => void; onExport: (settings: ExportSetting[]) => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState("");
  const rows = settings ?? [];
  const patch = (id: string, change: Partial<ExportSetting>) => onChange(rows.map((one) => (one.id === id ? { ...one, ...change } : one)));
  const run = async () => {
    setBusy(true);
    setProblem("");
    try {
      await onExport(rows);
    } catch {
      setProblem("That couldn't be drawn. Try a smaller size.");
    }
    setBusy(false);
  };
  return (
    <Section
      title="Export"
      applied={!!rows.length}
      onAdd={() => onChange([fresh()])}
      action={
        <PanelButton label="Add an export" onClick={() => onChange([...rows, { ...fresh(), size: rows.length === 1 ? "2x" : "1x" }])}>
          <PlusIcon className="size-4" />
        </PanelButton>
      }
    >
      {rows.map((row) => (
        <div key={row.id} className="flex flex-col gap-1.5">
          <div className="flex items-center gap-1.5">
            <SizeBox value={row.size} onCommit={(size) => patch(row.id, { size })} />
            <select aria-label="Export format" value={row.format} onChange={(event) => patch(row.id, { format: event.target.value as ExportSetting["format"] })} className={`${well} h-6 w-[4.5rem] shrink-0 px-1.5 text-11 text-foreground outline-none focus-visible:ring-1 focus-visible:ring-[var(--selection)]`}>
              {FORMATS.map((one) => (
                <option key={one.value} value={one.value}>
                  {one.label}
                </option>
              ))}
            </select>
            <PanelButton label="Remove this export" onClick={() => onChange(rows.length > 1 ? rows.filter((one) => one.id !== row.id) : undefined)}>
              <MinusIcon className="size-4" />
            </PanelButton>
          </div>
          {row.format === "png" ? null : (
            <label className="flex items-center gap-2 text-11 text-foreground-muted">
              <span className="w-12 shrink-0">Quality</span>
              <input type="range" min={10} max={100} step={5} value={row.quality} aria-label="Export quality" onChange={(event) => patch(row.id, { quality: Number(event.target.value) })} className="min-w-0 flex-1 accent-[var(--selection)]" />
              <span className="w-8 shrink-0 text-right tabular-nums text-foreground">{row.quality}%</span>
            </label>
          )}
        </div>
      ))}
      <button type="button" disabled={busy} onClick={() => void run()} className={`${well} h-8 w-full truncate px-3 text-11 text-foreground transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset/70 disabled:opacity-60`}>
        {busy ? "Exporting" : `Export ${name}`}
      </button>
      {problem ? (
        <p role="alert" className="text-11 text-foreground">
          {problem}
        </p>
      ) : null}
    </Section>
  );
}
