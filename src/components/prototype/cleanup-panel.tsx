"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";

import { CloseIcon } from "@/components/shell/nav-icons";
import { Button } from "@/components/ui/button";
import type { Finding, Kind } from "@/lib/cleanup-scan";
import { applyCleanupFixes, keepCleanup, scanCleanup, stepWritten } from "@/lib/registry/actions";

import { showCleanupLoc, useCleanupShown } from "./cleanup-highlight";

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "colour", label: "Colour" },
  { kind: "spacing", label: "Spacing" },
  { kind: "type", label: "Type" },
  { kind: "radius", label: "Corners" },
];

/**
 * Cleanup, in the side column beside the prototype: what in its own files has a name in its design system. Choosing a finding outlines the element in the prototype itself
 * (see `cleanup-highlight.tsx`), so it is seen where it is, and offers what to do: the fix, or keep it as it is.
 */
export function CleanupPanel({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [kept, setKept] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [option, setOption] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  // How many each step written fixed, so undoing the last puts back that many.
  const [steps, setSteps] = useState<number[]>([]);
  const fixed = steps.reduce((sum, one) => sum + one, 0);
  const shown = useCleanupShown();

  const load = useCallback(async () => {
    const result = await scanCleanup(slug);
    if (!result.ok) return setProblem(result.error);
    setFindings(result.value.findings);
    setKept(result.value.kept);
    setSelectedId((now) => (result.value.findings.some((one) => one.id === now) ? now : (result.value.findings[0]?.id ?? null)));
  }, [slug]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the files are read once, when it opens
    void load();
  }, [load]);

  const groups = useMemo(() => KINDS.map((one) => ({ ...one, list: (findings ?? []).filter((item) => item.kind === one.kind) })).filter((one) => one.list.length), [findings]);
  const order = useMemo(() => groups.flatMap((one) => one.list), [groups]);
  const selected = order.find((one) => one.id === selectedId) ?? null;
  const sure = order.filter((one) => one.tier === "auto");

  // What is chosen is shown in the prototype; leaving lets it go.
  useEffect(() => {
    showCleanupLoc(selected?.element ?? null);
  }, [selected?.element]);
  useEffect(() => () => showCleanupLoc(null), []);

  const run = async (work: () => Promise<string | null>) => {
    setBusy(true);
    setProblem(null);
    const failed = await work();
    if (failed) setProblem(failed);
    await load();
    setBusy(false);
  };
  const fix = (chosen: { id: string; option: number }[]) =>
    run(async () => {
      const result = await applyCleanupFixes(slug, chosen);
      if (!result.ok) return result.error;
      if (result.value.applied.length) setSteps((now) => [...now, result.value.applied.length]);
      return result.value.left.length ? "A file changed while this was open, so some weren't written. They're listed again." : null;
    });
  const keep = (ids: string[]) =>
    run(async () => {
      const result = await keepCleanup(slug, ids);
      return result.ok ? null : result.error;
    });
  // What follows the one acted on is what is shown next.
  const advance = (from: Finding, gone: string[]) => {
    const left = order.filter((one) => !gone.includes(one.id));
    setSelectedId((left.find((one) => order.indexOf(one) > order.indexOf(from)) ?? left[0])?.id ?? null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || !order.length) return;
    event.preventDefault();
    const at = Math.max(0, order.findIndex((one) => one.id === selectedId));
    setSelectedId(order[Math.min(order.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))].id);
  };

  const same = selected ? order.filter((one) => one.kind === selected.kind && one.token === selected.token) : [];
  const chosen = selected ? (option[selected.id] ?? 0) : 0;
  return (
    <div className="flex min-h-full flex-col gap-4 p-4 sm:p-6 sm:pt-8" onKeyDown={onKeyDown}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-16 font-medium text-foreground">Cleanup</p>
          {findings ? (
            <p className="mt-0.5 text-12 text-foreground-muted">
              {order.length ? `${order.length} to look at` : ""}
              {kept ? `${order.length ? " · " : ""}${kept} kept` : ""}
            </p>
          ) : null}
        </div>
        <button type="button" aria-label="Close" onClick={onClose} className="grid size-8 shrink-0 place-items-center rounded-[var(--r-md)] text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset hover:text-foreground">
          <CloseIcon className="size-4" />
        </button>
      </div>

      {problem ? (
        <p role="alert" className="text-12 text-destructive">
          {problem}
        </p>
      ) : null}

      {sure.length > 1 ? (
        <Button disabled={busy} onClick={() => void fix(sure.map((one) => ({ id: one.id, option: 0 })))}>
          Fix the {sure.length} with one answer
        </Button>
      ) : null}

      {findings === null ? (
        <p className="text-12 text-foreground-muted motion-safe:animate-pulse">{problem ? "" : "Reading the files"}</p>
      ) : !order.length ? (
        <div>
          <p className="text-14 font-medium text-foreground">Nothing to clean up</p>
          <p className="mt-1 text-12 text-foreground-muted">{kept ? `${kept} kept as they are.` : "Every colour, space, size and corner has a name in the design system."}</p>
        </div>
      ) : (
        <div role="listbox" aria-label="Findings" className="-mx-2.5 flex flex-col">
          {groups.map((group) => (
            <div key={group.kind} className="pb-3">
              <p className="px-2.5 py-1.5 text-11 font-medium text-foreground-muted">
                {group.label} · {group.list.length}
              </p>
              {group.list.map((one) => (
                <div key={one.id}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={one.id === selectedId}
                    onClick={() => setSelectedId(one.id)}
                    className={`flex w-full flex-col items-start gap-0.5 rounded-[var(--r-md)] px-2.5 py-1.5 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${one.id === selectedId ? "bg-surface-inset" : "hover:bg-surface-inset/60"}`}
                  >
                    <span className="max-w-full truncate text-12 text-foreground">{one.token}</span>
                    <span className="max-w-full truncate text-11 text-foreground-muted">
                      {one.file.split("/").pop()}:{one.line}
                    </span>
                  </button>
                  {one.id === selectedId && selected ? (
                    <div className="flex flex-col gap-3 px-2.5 pb-2 pt-2">
                      <p className="text-12 text-foreground-muted">{selected.why}</p>
                      {!selected.element ? (
                        <p className="text-11 text-foreground-subtle">It is in a class map, not on one element.</p>
                      ) : !shown.found ? (
                        <p className="text-11 text-foreground-subtle">Not showing in the prototype right now: it may be in something that is closed.</p>
                      ) : null}
                      {selected.options.length ? (
                        <div role="radiogroup" aria-label="What it becomes" className="flex flex-col gap-1.5">
                          {selected.options.map((to, at) => (
                            <button
                              key={to.replacement}
                              type="button"
                              role="radio"
                              aria-checked={chosen === at}
                              onClick={() => setOption((now) => ({ ...now, [selected.id]: at }))}
                              className={`flex items-center justify-between gap-3 rounded-[var(--r-md)] border px-3 py-2 text-left text-12 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${chosen === at ? "border-border-strong bg-surface-inset text-foreground" : "border-border text-foreground-muted hover:text-foreground"}`}
                            >
                              <span>{to.label}</span>
                              {to.note ? <span className="text-11 text-foreground-muted">{to.note}</span> : null}
                            </button>
                          ))}
                        </div>
                      ) : null}
                      <div className="flex flex-wrap items-center gap-2">
                        {selected.options.length ? (
                          <Button
                            variant="primary"
                            loading={busy}
                            onClick={() => {
                              advance(selected, [selected.id]);
                              void fix([{ id: selected.id, option: chosen }]);
                            }}
                          >
                            Fix
                          </Button>
                        ) : null}
                        <Button
                          disabled={busy}
                          onClick={() => {
                            advance(selected, [selected.id]);
                            void keep([selected.id]);
                          }}
                        >
                          Keep
                        </Button>
                        {same.length > 1 ? (
                          <Button
                            disabled={busy}
                            onClick={() => {
                              advance(selected, same.map((item) => item.id));
                              void keep(same.map((item) => item.id));
                            }}
                          >
                            Keep all {same.length} like this
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>
          ))}
        </div>
      )}

      {fixed ? (
        <div className="mt-auto flex items-center justify-between border-t border-divider pt-3">
          <span className="text-12 text-foreground-muted">{fixed} fixed</span>
          <Button
            disabled={busy}
            onClick={() =>
              void run(async () => {
                const result = await stepWritten(slug, "undo");
                if (!result.ok) return result.error;
                setSteps((now) => now.slice(0, -1));
                return null;
              })
            }
          >
            Undo the last fix
          </Button>
        </div>
      ) : null}
    </div>
  );
}
