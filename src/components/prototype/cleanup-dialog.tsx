"use client";

import { useCallback, useEffect, useMemo, useState, type KeyboardEvent } from "react";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { Button } from "@/components/ui/button";
import type { Finding, Kind } from "@/lib/cleanup-scan";
import { applyCleanupFixes, keepCleanup, reviewToken, scanCleanup, stepWritten } from "@/lib/registry/actions";

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "colour", label: "Colour" },
  { kind: "spacing", label: "Spacing" },
  { kind: "type", label: "Type" },
  { kind: "radius", label: "Corners" },
];

/** The value typed in, drawn as it is: for a spot the prototype doesn't show (a modal that is shut, a state not reached) there is no picture to take, and this is still a visual. */
function Sample({ finding }: { finding: Finding }) {
  const value = /\[([^\]]+)\]/.exec(finding.token)?.[1] ?? "";
  const box = "grid size-24 place-items-center border border-border-strong bg-surface text-12 text-foreground-muted";
  if (finding.kind === "colour") return <div className="size-24 rounded-[var(--r-md)] border border-border" style={{ background: value }} />;
  if (finding.kind === "radius") return <div className={box} style={{ borderRadius: value }}>{value}</div>;
  if (finding.kind === "type") return <p className="text-foreground" style={{ fontSize: value, lineHeight: 1.2 }}>Aa Every meal, ready</p>;
  return (
    <div className="border border-dashed border-border-strong" style={{ padding: value }}>
      <div className="bg-surface-inset px-3 py-1 text-12 text-foreground-muted">{value}</div>
    </div>
  );
}

/** A picture of the element a finding is on, taken from the running prototype; when it can't be taken, the value drawn and why. */
function Picture({ finding, slug, folder }: { finding: Finding; slug: string; folder: string }) {
  const [shot, setShot] = useState<{ url: string } | { why: string } | null>(finding.element ? null : { why: "It is in a class map, which isn't one place on a page." });
  useEffect(() => {
    if (!finding.element) return undefined;
    let stale = false;
    let made: string | null = null;
    void (async () => {
      const minted = await reviewToken(slug, folder);
      if (!minted.ok) return stale ? undefined : setShot({ why: minted.error });
      const response = await fetch(`/api/handoff/shot?${new URLSearchParams({ slug, version: folder, token: minted.value, width: "390", loc: finding.element! })}`).catch(() => null);
      if (stale) return undefined;
      if (!response?.ok) return setShot({ why: response ? await response.text() : "The picture couldn't be taken." });
      made = URL.createObjectURL(await response.blob());
      setShot({ url: made });
    })();
    return () => {
      stale = true;
      if (made) URL.revokeObjectURL(made);
    };
  }, [finding.element, slug, folder]);
  return (
    <div className="relative grid min-h-48 place-items-center overflow-hidden rounded-[var(--r-md)] border border-border bg-surface-inset p-6">
      {shot === null ? (
        <span className="text-12 text-foreground-muted motion-safe:animate-pulse">Taking the picture</span>
      ) : "url" in shot ? (
        // eslint-disable-next-line @next/next/no-img-element -- a picture taken on demand by the studio, not a page's image
        <img src={shot.url} alt={`${finding.token} in ${finding.file}`} className="max-h-80 max-w-full object-contain" />
      ) : (
        <div className="flex flex-col items-center gap-4">
          <Sample finding={finding} />
          <p className="max-w-sm text-center text-11 text-foreground-subtle">{shot.why}</p>
        </div>
      )}
    </div>
  );
}

export function CleanupDialog({ slug, folder, onClose }: { slug: string; folder: string; onClose: () => void }) {
  const [findings, setFindings] = useState<Finding[] | null>(null);
  const [kept, setKept] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [option, setOption] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  // How many each step written fixed, so undoing the last puts back that many.
  const [steps, setSteps] = useState<number[]>([]);
  const fixed = steps.reduce((sum, one) => sum + one, 0);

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

  // What follows the one acted on, or what precedes it at the end, is what is shown next.
  const next = (from: Finding, left: Finding[]) => left.find((one) => order.indexOf(one) > order.indexOf(from)) ?? left[0] ?? null;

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
      return result.value.left.length ? "A file changed while it was open, so some weren't written. They're listed again." : null;
    });
  const keep = (ids: string[]) =>
    run(async () => {
      const result = await keepCleanup(slug, ids);
      return result.ok ? null : result.error;
    });
  const advance = (from: Finding, gone: string[]) => setSelectedId(next(from, order.filter((one) => !gone.includes(one.id)))?.id ?? null);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || !order.length || (event.target as HTMLElement).closest("input,select,textarea")) return;
    event.preventDefault();
    const at = Math.max(0, order.findIndex((one) => one.id === selectedId));
    setSelectedId(order[Math.min(order.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))].id);
  };

  const chosenOption = selected ? (option[selected.id] ?? 0) : 0;
  return (
    <MotionModal open onClose={onClose} label="Cleanup" fill onKeyDown={onKeyDown}>
      <div className="flex h-full min-h-0 flex-col">
        <div className="flex h-12 shrink-0 items-center justify-between gap-4 border-b border-divider pl-5 pr-2">
          <div className="flex items-baseline gap-3">
            <h2 className="text-14 font-medium text-foreground">Cleanup</h2>
            {findings ? <span className="text-12 text-foreground-muted">{order.length ? `${order.length} to look at` : ""}{kept ? `${order.length ? " · " : ""}${kept} kept` : ""}</span> : null}
          </div>
          <div className="flex items-center gap-2">
            {sure.length > 1 ? (
              <Button disabled={busy} onClick={() => void fix(sure.map((one) => ({ id: one.id, option: 0 })))}>
                Fix the {sure.length} with one answer
              </Button>
            ) : null}
            <button type="button" aria-label="Close" onClick={onClose} className="grid size-8 place-items-center rounded-[var(--r-md)] text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset hover:text-foreground">
              <CloseIcon className="size-4" />
            </button>
          </div>
        </div>

        {problem ? (
          <p role="alert" className="border-b border-divider px-5 py-2 text-12 text-destructive">
            {problem}
          </p>
        ) : null}

        {findings === null ? (
          <p className="grid flex-1 place-items-center text-12 text-foreground-muted motion-safe:animate-pulse">{problem ? "" : "Reading the files"}</p>
        ) : !order.length ? (
          <div className="grid flex-1 place-items-center px-6 text-center">
            <div>
              <p className="text-14 font-medium text-foreground">Nothing to clean up</p>
              <p className="mt-1 text-12 text-foreground-muted">{kept ? `${kept} kept as they are.` : "Every colour, space, size and corner has a name in the design system."}</p>
            </div>
          </div>
        ) : (
          <div className="grid min-h-0 flex-1 grid-cols-[minmax(0,18rem)_minmax(0,1fr)]">
            <div className="min-h-0 overflow-y-auto border-r border-divider py-2" role="listbox" aria-label="Findings">
              {groups.map((group) => (
                <div key={group.kind} className="pb-2">
                  <p className="px-5 py-2 text-11 font-medium text-foreground-muted">
                    {group.label} · {group.list.length}
                  </p>
                  {group.list.map((one) => (
                    <button
                      key={one.id}
                      type="button"
                      role="option"
                      aria-selected={one.id === selectedId}
                      onClick={() => setSelectedId(one.id)}
                      className={`flex w-full flex-col items-start gap-0.5 px-5 py-2 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${one.id === selectedId ? "bg-surface-inset" : "hover:bg-surface-inset/60"}`}
                    >
                      <span className="max-w-full truncate text-12 text-foreground">{one.token}</span>
                      <span className="max-w-full truncate text-11 text-foreground-muted">
                        {one.file.split("/").pop()}:{one.line}
                      </span>
                    </button>
                  ))}
                </div>
              ))}
            </div>

            {selected ? (
              <div className="flex min-h-0 flex-col overflow-y-auto p-6">
                <Picture key={selected.id} finding={selected} slug={slug} folder={folder} />
                <div className="mt-5">
                  <h3 className="text-14 font-medium text-foreground">{selected.token}</h3>
                  <p className="mt-0.5 text-12 text-foreground-muted">{selected.why}</p>
                  <p className="mt-0.5 text-11 text-foreground-subtle">
                    {selected.file}:{selected.line}
                  </p>
                </div>
                {selected.options.length ? (
                  <div role="radiogroup" aria-label="What it becomes" className="mt-4 flex flex-col gap-2">
                    {selected.options.map((one, at) => (
                      <button
                        key={one.replacement}
                        type="button"
                        role="radio"
                        aria-checked={chosenOption === at}
                        onClick={() => setOption((now) => ({ ...now, [selected.id]: at }))}
                        className={`flex items-center justify-between gap-3 rounded-[var(--r-md)] border px-3 py-2 text-left text-12 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${chosenOption === at ? "border-border-strong bg-surface-inset text-foreground" : "border-border text-foreground-muted hover:text-foreground"}`}
                      >
                        <span>{one.label}</span>
                        {one.note ? <span className="text-11 text-foreground-muted">{one.note}</span> : null}
                      </button>
                    ))}
                  </div>
                ) : null}
                <div className="mt-5 flex flex-wrap items-center gap-2">
                  {selected.options.length ? (
                    <Button
                      variant="primary"
                      loading={busy}
                      onClick={() => {
                        advance(selected, [selected.id]);
                        void fix([{ id: selected.id, option: chosenOption }]);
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
                  {order.filter((one) => one.kind === selected.kind && one.token === selected.token).length > 1 ? (
                    <Button
                      disabled={busy}
                      onClick={() => {
                        const same = order.filter((one) => one.kind === selected.kind && one.token === selected.token).map((one) => one.id);
                        advance(selected, same);
                        void keep(same);
                      }}
                    >
                      Keep all {order.filter((one) => one.kind === selected.kind && one.token === selected.token).length} like this
                    </Button>
                  ) : null}
                </div>
              </div>
            ) : null}
          </div>
        )}

        {fixed ? (
          <div className="flex h-12 shrink-0 items-center justify-between border-t border-divider px-5">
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
    </MotionModal>
  );
}
