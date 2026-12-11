"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

import { MotionModal } from "@/components/motion";
import { ChevronDownIcon, CloseIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import type { Finding, Kind } from "@/lib/cleanup-scan";
import { applyCleanupFixes, keepCleanup, scanCleanup, stepWritten } from "@/lib/registry/actions";

const TABS: { kind: Kind; label: string }[] = [
  { kind: "colour", label: "Colour" },
  { kind: "spacing", label: "Spacing" },
  { kind: "radius", label: "Corners" },
  { kind: "type", label: "Type" },
];

/** The same value for the same thing, wherever it is written: decided once, for every place. */
type Row = { group: string; kind: Kind; property: string; finding: Finding; places: Finding[] };
const KEEP = -1;

/** The value as it is typed in the class: `13px`, `#dad6d2`. */
const valueOf = (token: string) => /\[([^\]]+)\]/.exec(token)?.[1] ?? token;
const hexOf = (value: string) => (/^#[0-9a-f]{3,8}$/i.test(value) ? value : null);

function Swatch({ colour }: { colour: string }) {
  return <span aria-hidden className="size-5 shrink-0 rounded-[var(--r-sm)] border border-border" style={{ background: colour }} />;
}

/**
 * Cleanup as Figma's Check designs is: what in the prototype's own files has a name in its design system, as rows of the value that is there, an arrow, and what it
 * would be. A row is every place that value is written, so one choice is made for all of them; one that is exactly a token's is marked Match. Apply writes them all.
 */
export function CleanupModal({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [kept, setKept] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [tab, setTab] = useState<Kind>("colour");
  // What each row becomes: the option it offers, or Keep. Rows left alone are the first option it offers (what is suggested).
  const [choice, setChoice] = useState<Record<string, number>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // How many each step written updated, so undoing the last says how many it puts back.
  const [steps, setSteps] = useState<number[]>([]);

  const load = useCallback(async () => {
    const result = await scanCleanup(slug);
    if (!result.ok) return setProblem(result.error);
    setFindings(result.value.findings);
    setKept(result.value.kept);
  }, [slug]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the files are read once, when it opens
    void load();
  }, [load]);

  const rows = useMemo<Row[]>(() => {
    const byGroup = new Map<string, Finding[]>();
    for (const one of findings ?? []) byGroup.set(one.group, [...(byGroup.get(one.group) ?? []), one]);
    return [...byGroup].map(([group, places]) => ({ group, kind: places[0].kind, property: places[0].property, finding: places[0], places })).sort((a, b) => a.property.localeCompare(b.property) || b.places.length - a.places.length);
  }, [findings]);
  const shown = rows.filter((one) => one.kind === tab);
  const sections = [...new Set(shown.map((one) => one.property))].map((property) => ({ property, rows: shown.filter((one) => one.property === property) }));

  const chosenOf = (row: Row) => choice[row.group] ?? (row.finding.options.length ? 0 : KEEP);
  const updating = rows.filter((row) => chosenOf(row) !== KEEP);
  const places = updating.reduce((sum, row) => sum + row.places.length, 0);
  const fixed = steps.reduce((sum, one) => sum + one, 0);

  const apply = async () => {
    setBusy(true);
    setProblem(null);
    const fixes = updating.flatMap((row) => row.places.map((one) => ({ id: one.id, option: chosenOf(row) })));
    const keeps = rows.filter((row) => chosenOf(row) === KEEP && choice[row.group] === KEEP).flatMap((row) => row.places.map((one) => one.id));
    const done = fixes.length ? await applyCleanupFixes(slug, fixes) : null;
    if (done && !done.ok) setProblem(done.error);
    if (done?.ok && done.value.applied.length) setSteps((now) => [...now, done.value.applied.length]);
    if (done?.ok && done.value.left.length) setProblem("A file changed while this was open, so some weren't written. They're listed again.");
    if (keeps.length) {
      const result = await keepCleanup(slug, keeps);
      if (!result.ok) setProblem(result.error);
    }
    setChoice({});
    await load();
    setBusy(false);
  };

  const undo = async () => {
    setBusy(true);
    setProblem(null);
    const result = await stepWritten(slug, "undo");
    if (!result.ok) setProblem(result.error);
    else setSteps((now) => now.slice(0, -1));
    await load();
    setBusy(false);
  };

  return (
    <MotionModal open onClose={onClose} label="Cleanup" className="!flex !h-[44rem] !max-w-[38rem] !flex-col !overflow-hidden !p-0">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border pl-6 pr-3">
        <h2 className="text-14 font-medium text-foreground">Cleanup</h2>
        <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>

      <div role="tablist" aria-label="What to clean up" className="flex shrink-0 items-center gap-1 border-b border-border px-4 py-2">
        {TABS.map((one) => {
          const count = rows.filter((row) => row.kind === one.kind).length;
          const on = tab === one.kind;
          return (
            <button
              key={one.kind}
              type="button"
              role="tab"
              aria-selected={on}
              onClick={() => setTab(one.kind)}
              className={`inline-flex h-8 items-center gap-2 rounded-[var(--r-md)] px-3 text-12 font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${on ? "bg-surface-inset text-foreground" : "text-foreground-muted hover:text-foreground"}`}
            >
              {one.label}
              <span className="rounded-[var(--r-sm)] bg-surface-inset px-1.5 text-11 text-foreground-muted">{findings ? count : "–"}</span>
            </button>
          );
        })}
      </div>

      {problem ? (
        <p role="alert" className="shrink-0 border-b border-border px-6 py-3 text-12 text-destructive">
          {problem}
        </p>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto px-6 py-4">
        {findings === null ? (
          <p className="text-12 text-foreground-muted motion-safe:animate-pulse">{problem ? "" : "Reading the files"}</p>
        ) : !sections.length ? (
          <div className="grid h-full place-items-center text-center">
            <div>
              <p className="text-14 font-medium text-foreground">Nothing to clean up here</p>
              <p className="mt-1 text-12 text-foreground-muted">{kept ? `${kept} kept as they are.` : "Everything written by hand has a name in the design system."}</p>
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            {sections.map((section) => (
              <section key={section.property} className="flex flex-col gap-2">
                <h3 className="text-12 font-medium text-foreground-muted">{section.property}</h3>
                {section.rows.map((row) => {
                  const at = chosenOf(row);
                  const option = at === KEEP ? null : row.finding.options[at];
                  const value = valueOf(row.finding.token);
                  const hex = hexOf(value);
                  const exact = row.finding.tier === "auto" && at === 0;
                  return (
                    <div key={row.group} className="flex flex-col gap-2">
                      <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                        <div className="flex h-10 items-center gap-2 rounded-[var(--r-md)] bg-surface-inset px-3 text-14 text-foreground-muted">
                          {hex ? <Swatch colour={hex} /> : null}
                          <span className="min-w-0 flex-1 truncate">{hex ? hex.replace("#", "").toUpperCase() : value}</span>
                          <button
                            type="button"
                            aria-expanded={open === row.group}
                            onClick={() => setOpen(open === row.group ? null : row.group)}
                            className="shrink-0 text-11 text-foreground-subtle transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:text-foreground"
                          >
                            {row.places.length} {row.places.length === 1 ? "place" : "places"}
                          </button>
                        </div>
                        <span aria-hidden className="text-foreground-subtle">
                          →
                        </span>
                        <label className="relative flex h-10 items-center gap-2 rounded-[var(--r-md)] border border-border bg-surface px-3 text-14 text-foreground">
                          {option?.swatch ? <Swatch colour={option.swatch} /> : null}
                          <select
                            aria-label={`What ${value} becomes`}
                            value={at}
                            onChange={(event) => setChoice((now) => ({ ...now, [row.group]: Number(event.target.value) }))}
                            className="absolute inset-0 w-full cursor-pointer appearance-none rounded-[var(--r-md)] bg-transparent pl-3 pr-8 text-transparent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-border-strong"
                          >
                            {row.finding.options.map((to, index) => (
                              <option key={to.replacement} value={index} className="text-foreground">
                                {to.label}
                                {to.note ? ` · ${to.note}` : ""}
                              </option>
                            ))}
                            <option value={KEEP} className="text-foreground">
                              Keep as it is
                            </option>
                          </select>
                          <span className="min-w-0 flex-1 truncate">{option ? option.label : "Keep as it is"}</span>
                          {exact ? <span className="shrink-0 rounded-[var(--r-full)] border border-[var(--success)] px-2 text-11 text-foreground">Match</span> : null}
                          <ChevronDownIcon className="size-4 shrink-0 text-foreground-subtle" />
                        </label>
                      </div>
                      {open === row.group ? (
                        <ul className="flex flex-col gap-2 pl-1">
                          {row.places.map((place) => (
                            <li key={place.id} className="flex items-center gap-3">
                              {/* Where a picture of the component will go. */}
                              <span aria-hidden className="size-10 shrink-0 rounded-[var(--r-md)] border border-dashed border-border" />
                              <span className="min-w-0 text-12 text-foreground-muted">
                                <span className="block truncate text-foreground">{place.file.split("/").pop()}</span>
                                <span className="block truncate text-foreground-subtle">Line {place.line}</span>
                              </span>
                            </li>
                          ))}
                        </ul>
                      ) : null}
                    </div>
                  );
                })}
              </section>
            ))}
          </div>
        )}
      </div>

      <footer className="flex h-16 shrink-0 items-center justify-between gap-4 border-t border-border px-6">
        <p className="min-w-0 truncate text-12 text-foreground-muted">
          {updating.length ? `Update ${updating.length} ${updating.length === 1 ? "value" : "values"} across ${places} ${places === 1 ? "place" : "places"}` : fixed ? `${fixed} ${fixed === 1 ? "place" : "places"} updated` : ""}
        </p>
        <div className="flex shrink-0 items-center gap-2">
          {fixed ? (
            <Button disabled={busy} onClick={() => void undo()}>
              Undo
            </Button>
          ) : null}
          <Button variant="primary" loading={busy} disabled={!updating.length && !Object.values(choice).includes(KEEP)} onClick={() => void apply()}>
            Apply {updating.length || ""}
          </Button>
        </div>
      </footer>
    </MotionModal>
  );
}
