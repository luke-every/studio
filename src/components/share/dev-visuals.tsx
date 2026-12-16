import type { CSSProperties } from "react";

import { PanelTitle, Section } from "@/components/prototype/edit-fields";
import { SparkleIcon } from "@/components/shell/nav-icons";

/** The pictures on dev mode's three cards: made up, placeholders only, drawn the way the canvas draws the real things. */

/** A screen as a few grey blocks: bar, picture, two lines, a button. */
function Screen({ name, picked = false }: { name: string; picked?: boolean }) {
  return (
    <div className="flex w-16 shrink-0 flex-col gap-1.5">
      <span className="truncate text-11 text-foreground-muted">{name}</span>
      <div className={`flex h-28 flex-col gap-1.5 rounded-[var(--r-lg)] border bg-surface p-1.5 ${picked ? "border-[var(--dev)]" : "border-border"}`}>
        <span className="h-2 w-6 rounded-[var(--r-xs)] bg-surface-hover" />
        <span className="h-10 rounded-[var(--r-sm)] bg-surface-hover" />
        <span className="h-1.5 w-full rounded-[var(--r-xs)] bg-surface-inset" />
        <span className="h-1.5 w-8 rounded-[var(--r-xs)] bg-surface-inset" />
        <span className="mt-auto h-4 rounded-[var(--r-sm)] bg-[var(--dev)] opacity-70" />
      </div>
    </div>
  );
}

/** Three screens in a column of the canvas, an arrow for each tap, with the label of the first on it: the flow as the canvas draws it. */
export function FlowVisual() {
  return (
    <div className="relative flex w-72 scale-90 items-end justify-between px-2 pb-1">
      <Screen name="Product" />
      <Screen name="Bag" picked />
      <Screen name="Checkout" />
      <svg aria-hidden viewBox="0 0 288 40" className="pointer-events-none absolute inset-x-0 bottom-[3.75rem] h-10 w-full overflow-visible text-foreground-subtle">
        <defs>
          <marker id="welcome-flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
            <path d="M1 1.5 9 5 1 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </marker>
        </defs>
        <path d="M72 20 C84 20 88 20 100 20" fill="none" stroke="currentColor" strokeWidth="1.5" markerEnd="url(#welcome-flow-arrow)" />
        <path d="M184 20 C196 20 200 20 212 20" fill="none" stroke="var(--foreground)" strokeWidth="1.5" markerEnd="url(#welcome-flow-arrow)" style={{ color: "var(--foreground)" }} />
      </svg>
      <span className="absolute bottom-[4.5rem] left-[35%] -translate-x-1/2 rounded-[var(--r-full)] bg-surface px-2 py-0.5 text-11 text-foreground-muted">Add to bag</span>
    </div>
  );
}

const Row = ({ label, value, hint }: { label: string; value: string; hint?: string }) => (
  <div className="flex items-baseline justify-between gap-4 py-1">
    <span className="shrink-0 text-11 text-foreground-muted">{label}</span>
    <span className="min-w-0 truncate text-right text-12 text-foreground">
      {value}
      {hint ? <span className="ml-1.5 text-11 text-foreground-muted">{hint}</span> : null}
    </span>
  </div>
);

/** A panel with a button picked: where it is written, then its size, spacing, type and fill, as the dev panel lists them. */
export function InspectVisual() {
  return (
    <div className="flex w-56 shrink-0 scale-90 flex-col overflow-hidden rounded-[var(--r-popover)] border border-border bg-surface-elevated pb-0 shadow-floating">
      <PanelTitle name="Button" note="primary" />
      <Section title="Code">
        <Row label="File" value="button.tsx" hint="L24" />
        <Row label="Classes" value="h-10 px-4 rounded-md" />
      </Section>
      <Section title="Layout">
        <Row label="Width" value="132px" />
        <Row label="Padding" value="0 16px" hint="px-4" />
      </Section>
      <Section title="Fill" last>
        <div className="flex items-center justify-between gap-4 py-1">
          <span className="text-11 text-foreground-muted">Colour</span>
          <span className="flex items-center gap-1.5 text-12 text-foreground">
            <span aria-hidden className="size-3 rounded-[var(--r-xs)] border border-border bg-[var(--dev)]" />
            dev/500
          </span>
        </div>
      </Section>
    </div>
  );
}

/** Bars leaving a button, up and down. Each column starts a little after the last, and each is half a beat behind its mirror. */
const COLUMNS = [-36, -18, 0, 18, 36];

function Stream({ dir }: { dir: -1 | 1 }) {
  return (
    <div aria-hidden className={`absolute left-1/2 ${dir < 0 ? "bottom-1/2 mb-6" : "top-1/2 mt-6"} h-0 w-0`}>
      {COLUMNS.flatMap((x, column) =>
        [0, 1].map((n) => (
          <span
            key={`${x}-${n}`}
            style={{ left: x, "--dir": dir, "--i": column + n * 3 + (dir > 0 ? 0.5 : 0) } as CSSProperties}
            className={`data-stream absolute h-3 w-0.5 rounded-full bg-[var(--dev)] ${dir < 0 ? "bottom-0 origin-bottom" : "top-0 origin-top"}`}
          />
        )),
      )}
    </div>
  );
}

/** The "copy for your agent" button, with data streaming out of it above and below. */
export function AgentVisual() {
  return (
    <div className="relative h-40 w-56">
      <Stream dir={-1} />
      <Stream dir={1} />
      <span className="absolute left-1/2 top-1/2 flex h-9 -translate-x-1/2 -translate-y-1/2 items-center gap-2 whitespace-nowrap rounded-[var(--r-control)] bg-[var(--dev)] px-3 text-12 font-medium text-[var(--dev-foreground)] shadow-floating">
        <SparkleIcon className="size-4" />
        Copy for agent
      </span>
    </div>
  );
}
