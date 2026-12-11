"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import type { Finding, Kind } from "@/lib/cleanup-scan";
import { applyCleanupFixes, keepCleanup, mapCleanup, scanCleanup, stepWritten } from "@/lib/registry/actions";
import type { Recipe } from "@/lib/registry/explore";
import { replaySteps, type Step } from "@/lib/state-replay";
import { useDevice, useFit, useZoom } from "@/lib/use-device";

import { CleanupLayer, showCleanupLoc, useCleanupShown } from "./cleanup-highlight";
import { playAcross } from "./frame-page";
import { ViewMenu } from "./view-menu";

const KINDS: { kind: Kind; label: string }[] = [
  { kind: "colour", label: "Colour" },
  { kind: "spacing", label: "Spacing" },
  { kind: "type", label: "Type" },
  { kind: "radius", label: "Corners" },
];

/**
 * Cleanup, laid out as the copy review is: the list of what in the prototype's own files has a name in its design system, and beside it the prototype itself. Choosing a
 * finding outlines its element in the prototype and takes the page to it (see `cleanup-highlight.tsx`), so it is seen where it is; then the fix, or keep it as it is.
 */
export function CleanupModal({ slug, url, onClose }: { slug: string; /** The running prototype's address. */ url: string; onClose: () => void }) {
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
  const frame = useRef<HTMLIFrameElement>(null);

  // How the page is previewed: the same device, size and fit as anywhere else, drawn to fit the room beside the list.
  const [device, chooseDevice] = useDevice();
  const [zoom, chooseZoom] = useZoom();
  const [fit, chooseFit] = useFit();
  const area = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = area.current;
    if (!element) return undefined;
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const PAD = 48;
  const scale = room ? (fit ? Math.max(0.1, Math.min((room.width - PAD) / device.width, (room.height - PAD) / device.height)) : zoom) : null;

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

  // Where each element is drawn and what opens it, found once by a browser of its own going through the prototype (a minute or two the first time). Null while it does.
  const [map, setMap] = useState<Record<string, Recipe> | null>(null);
  useEffect(() => {
    let stale = false;
    void mapCleanup(slug, device.width).then((result) => {
      if (stale) return;
      if (!result.ok) setProblem(result.error);
      setMap(result.ok ? result.value : {});
    });
    return () => {
      stale = true;
    };
    // The map is made at the width the modal opened at.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);
  // What is chosen is shown in the prototype: it is taken to the page and the state that draw it (the presses that open its modal are played), and the element is rung.
  const want = selected?.element ?? null;
  const recipe = want && map ? (map[want] ?? null) : null;
  const wanted = recipe ? JSON.stringify([recipe.route, recipe.steps]) : null;
  const [target, setTarget] = useState<{ key: string; route: string; steps: Step[] }>({ key: JSON.stringify(["/", []]), route: "/", steps: [] });
  if (recipe && wanted && target.key !== wanted) setTarget({ key: wanted, route: recipe.route, steps: recipe.steps });
  useEffect(() => {
    showCleanupLoc(want);
  }, [want]);
  useEffect(() => () => showCleanupLoc(null), []);
  const address = target.route !== "/" ? `${url}${url.includes("?") ? "&" : "?"}go=${encodeURIComponent(target.route)}` : url;
  // Each time the page is loaded afresh the presses that open what the element is in are played into it.
  const play = () => {
    const element = frame.current;
    if (!element || !target.steps.length) return;
    if (element.contentDocument) void replaySteps(element, target.steps);
    else void playAcross(element, target.steps);
  };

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
    if ((event.key !== "ArrowDown" && event.key !== "ArrowUp") || !order.length || (event.target as HTMLElement).closest("input,textarea")) return;
    event.preventDefault();
    const at = Math.max(0, order.findIndex((one) => one.id === selectedId));
    setSelectedId(order[Math.min(order.length - 1, Math.max(0, at + (event.key === "ArrowDown" ? 1 : -1)))].id);
  };

  const same = selected ? order.filter((one) => one.kind === selected.kind && one.token === selected.token) : [];
  const chosen = selected ? (option[selected.id] ?? 0) : 0;
  return (
    <MotionModal open onClose={onClose} label="Cleanup" fill onKeyDown={onKeyDown}>
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border px-6">
        <h2 className="min-w-0 flex-1 text-14 font-medium text-foreground">
          Cleanup{" "}
          {findings ? (
            <span className="font-normal text-foreground-muted">
              {order.length ? `· ${order.length} to look at` : ""}
              {kept ? ` · ${kept} kept` : ""}
            </span>
          ) : null}
        </h2>
        {fixed ? (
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
        ) : null}
        <ViewMenu icon device={device} zoom={zoom} fit={fit} fitted={scale} onDevice={chooseDevice} onZoom={chooseZoom} onFit={chooseFit} />
        {sure.length > 1 ? (
          <Button variant="primary" disabled={busy} onClick={() => void fix(sure.map((one) => ({ id: one.id, option: 0 })))}>
            Fix {sure.length}
          </Button>
        ) : null}
        <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>

      {problem ? (
        <p role="alert" className="border-b border-border px-6 py-3 text-12 text-destructive">
          {problem}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 w-96 shrink-0 overflow-y-auto border-r border-border" role="listbox" aria-label="Findings">
          {findings === null ? (
            problem ? null : <p className="p-6 text-12 text-foreground-muted motion-safe:animate-pulse">Reading the files</p>
          ) : !order.length ? (
            <div className="p-6">
              <p className="text-14 font-medium text-foreground">Nothing to clean up</p>
              <p className="mt-1 text-12 text-foreground-muted">{kept ? `${kept} kept as they are.` : "Every colour, space, size and corner has a name in the design system."}</p>
            </div>
          ) : (
            groups.map((group) => (
              <div key={group.kind}>
                <p className="border-b border-border px-4 py-2 text-11 font-medium text-foreground-muted">
                  {group.label} · {group.list.length}
                </p>
                <ul className="flex flex-col divide-y divide-border border-b border-border">
                  {group.list.map((one) => (
                    <li key={one.id} className={one.id === selectedId ? "bg-surface-hover" : ""}>
                      <button
                        type="button"
                        role="option"
                        aria-selected={one.id === selectedId}
                        onClick={() => setSelectedId(one.id)}
                        className="flex w-full flex-col items-start gap-0.5 px-4 py-3 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-border-strong"
                      >
                        <span className="max-w-full truncate text-14 text-foreground">{one.token}</span>
                        <span className="max-w-full truncate text-12 text-foreground-subtle">
                          {one.file.split("/").pop()}:{one.line}
                        </span>
                      </button>
                      {one.id === selectedId && selected ? (
                        <div className="flex flex-col gap-3 px-4 pb-4">
                          <p className="text-12 text-foreground-muted">{selected.why}</p>
                          {!selected.element ? (
                            <p className="text-12 text-foreground-subtle">It is in a class map, not on one element.</p>
                          ) : map === null ? (
                            <p className="text-12 text-foreground-subtle motion-safe:animate-pulse">Looking through the prototype to find where this is. A minute the first time.</p>
                          ) : !recipe ? (
                            <p className="text-12 text-foreground-subtle">Nothing in the prototype draws this: it may be code that is not used.</p>
                          ) : !shown.found ? (
                            <p className="text-12 text-foreground-subtle motion-safe:animate-pulse">Opening it</p>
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
                    </li>
                  ))}
                </ul>
              </div>
            ))
          )}
        </div>

        <div ref={area} className="relative flex min-w-0 flex-1 overflow-auto bg-tile p-6">
          <div className="m-auto flex shrink-0 items-start">
            {scale ? (
              <div className="relative shrink-0 overflow-hidden rounded-[var(--r-tile)] bg-surface" style={{ width: device.width * scale, height: device.height * scale }}>
                <iframe
                  // Another state or page is a fresh load, so nothing from the last is left open.
                  key={target.key}
                  ref={frame}
                  src={address}
                  onLoad={play}
                  title="Prototype"
                  className="absolute left-0 top-0 border-0"
                  style={{ width: device.width, height: device.height, transform: `scale(${scale})`, transformOrigin: "top left" }}
                />
                <CleanupLayer frame={frame} scale={scale} />
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </MotionModal>
  );
}
