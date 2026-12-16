"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { MotionModal } from "@/components/motion";
import { ComponentPlayground } from "@/components/prototype/canvas/component-sheet";
import { CleanupPanel } from "@/components/prototype/cleanup-modal";
import { runServer, type Server } from "@/components/prototype/version-menu";
import { CloseIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import { useStudioActions } from "@/lib/data/studio-store";
import { scanCleanup } from "@/lib/registry/actions";
import type { Components, VariantOption } from "@/lib/registry/components";

type Done = Components & { at: string };

/** What was read the last time this prototype's handoff was opened in this session, so opening it again shows that at once and checks it in the background. */
const session = new Map<string, { components: Done; only: string[] }>();
const sessionKey = (slug: string, update: boolean) => `${slug}|${update ? "update" : "handoff"}`;
/** The same components as before: only the time it was read differs. */
const sameRead = (a: Done, b: Done) => JSON.stringify({ ...a, at: "" }) === JSON.stringify({ ...b, at: "" });

/** How many previews ahead of the one that has just loaded are started: the first one compiles the stage, the rest are quick, so they load side by side. */
const PRELOAD = 3;

const rowClass = "flex h-10 cursor-default items-center gap-3 rounded-[var(--r-control)] px-3 text-14 text-foreground hover:bg-surface-inset";

/**
 * Handoff to dev: asks which variants go, works out the components the prototype adds or extends, writes what the pushed site needs to draw each one alone, and keeps the answer in the prototype's
 * folder. The designer then goes through the components one at a time, each drawn alone as a developer will see it (breakpoints, props, states), and confirms at the last. A push takes what it made along
 * when it is there, and does nothing about it when it isn't.
 */
export function PrepareModal({ slug, version, base, update = false, onClose, onConfirm }: { slug: string; /** The pushed version it was opened from, null on Live. */ version: string | null; /** The address of the prototype's dev server, when it is running: what draws each component. */ base?: string; onClose: () => void; /** The designer confirmed what was read: the step is marked. */ onConfirm: (variants: string[]) => Promise<void>; /** A handoff was made before: only what is new or changed since is gone through, with the change shown. */ update?: boolean }) {
  const router = useRouter();
  const { notify } = useStudioActions();
  const [at, setAt] = useState(0);
  // How many previews, from the first, have been started: the next starts when the last one has loaded (or after a while if it never says).
  const [loaded, setLoaded] = useState(0);
  const [server, setServer] = useState<Server>("stopped");
  const key = sessionKey(slug, update);
  const [done, setDone] = useState<Done | null>(() => session.get(key)?.components ?? null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // The variants it can be limited to, and which are chosen: null while asking, none when the prototype has no variants (it goes straight on).
  const [options, setOptions] = useState<VariantOption[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [started, setStarted] = useState(false);

  // Cleanup comes after the scan, so it looks only at what the handoff covers (new and extended components, in the variants chosen); what is already in the code is left for the developers.
  const [cleaning, setCleaning] = useState(false);
  const cleaned = useRef(false);
  const variants = useRef<string[]>(session.get(key)?.only ?? []);
  const ask = useCallback((only: string[]) => {
    setStarted(true);
    variants.current = only;
    fetch(`/api/components?slug=${encodeURIComponent(slug)}&prepare${update ? "&since=1" : ""}${only.length ? `&only=${encodeURIComponent(only.join(","))}` : ""}`, { method: "POST" })
      .then((response) => response.json())
      .then(async (body: { ok?: boolean; error?: string; components?: Done }) => {
        if (!(body.ok && body.components)) return setProblem(body.error ?? "It didn't work. Try again.");
        // Nothing changed since it was last read: what is on screen (its previews drawn) stays as it is.
        const before = session.get(key)?.components;
        if (before && sameRead(before, body.components)) return;
        const found = body.components.changed.length && !cleaned.current ? await scanCleanup(slug, body.components.changed.map((one) => one.file)) : null;
        setDone(body.components);
        if (found?.ok && found.value.findings.length) return setCleaning(true);
        session.set(key, { components: body.components, only });
      })
      .catch(() => setProblem("The studio didn't answer. Try again."));
  }, [slug, update, key]);
  // The prototype's server compiles the stage on its first request, which is the slow part: ask for it as soon as the dialog opens, behind the first step.
  useEffect(() => {
    if (!base) return;
    fetch(`/api/components?slug=${encodeURIComponent(slug)}`, { method: "POST" })
      .then(() => fetch(`${base.replace(/\/$/, "")}/studio-stage?warm=1`, { mode: "no-cors" }))
      .catch(() => undefined);
  }, [base, slug]);
  // Cleanup wrote into the files, so what was read of them is read again before the walk-through.
  const afterCleanup = () => {
    cleaned.current = true;
    setCleaning(false);
    setDone(null);
    setLoaded(0);
    setAt(0);
    ask(variants.current);
  };

  // Which variants there are is asked first; with none to choose between it goes straight on. An update goes on with the ones the handoff was made for.
  useEffect(() => {
    if (update) {
      fetch(`/api/components?slug=${encodeURIComponent(slug)}&handoff`)
        .then((response) => response.json())
        .then((body: { handoff?: { variants: string[] } | null }) => ask(body.handoff?.variants ?? []))
        .catch(() => setProblem("The studio didn't answer. Try again."));
      return;
    }
    // Read before in this session: shown as it was, and read again behind it.
    const before = session.get(key);
    if (before) {
      void Promise.resolve().then(() => ask(before.only));
      return;
    }
    fetch(`/api/components?slug=${encodeURIComponent(slug)}&variants`)
      .then((response) => response.json())
      .then((body: { variants?: VariantOption[] }) => {
        const list = body.variants ?? [];
        setOptions(list);
        setChosen(list.map((one) => one.value));
        if (!list.length) ask([]);
      })
      .catch(() => setProblem("The studio didn't answer. Try again."));
  }, [slug, ask, update, key]);
  useEffect(() => {
    if (!done || loaded >= done.changed.length - 1) return undefined;
    const timer = window.setTimeout(() => setLoaded((now) => now + 1), 10_000);
    return () => window.clearTimeout(timer);
  }, [done, loaded]);
  // The same list while it is open: cleanup reads its files again whenever it changes.
  const files = useMemo(() => done?.changed.map((changed) => changed.file) ?? [], [done]);
  const reviewing = !!done && !cleaning && done.changed.length > 0;
  const one = reviewing ? done.changed[Math.min(at, done.changed.length - 1)] : null;
  const last = !done || at >= done.changed.length - 1;
  const notes = [
    done && version ? `Read from the version running on this machine, not ${version}.` : "",
    done?.scope && !done.scope.resolved ? "Couldn't tell which components belong to which variant, so all of them are listed." : "",
    update && done && !done.since ? "This handoff was made before changes were kept, so everything is listed." : "",
    done?.since ? `${done.since.unchanged} unchanged since the handoff${done.since.gone.length ? ` · no longer changed: ${done.since.gone.join(", ")}` : ""}` : "",
    done?.scope?.left.length ? `Left out, only in the other variants: ${done.scope.left.join(", ")}` : "",
  ].filter(Boolean);
  const confirm = () => {
    setConfirming(true);
    onConfirm(variants.current).finally(() => setConfirming(false));
  };
  // A handoff made before the components were kept has nothing to compare with: what is here now is taken as what was handed off, and the list is read again against it.
  const [baselining, setBaselining] = useState(false);
  const baseline = async () => {
    setBaselining(true);
    await fetch(`/api/components?slug=${encodeURIComponent(slug)}&save${variants.current.length ? `&only=${encodeURIComponent(variants.current.join(","))}` : ""}`, { method: "POST" }).catch(() => undefined);
    setBaselining(false);
    setDone(null);
    setLoaded(0);
    setAt(0);
    ask(variants.current);
  };
  const retry = () => {
    setProblem(null);
    setDone(null);
    setStarted(false);
    if (options?.length) return;
    ask([]);
  };
  const toggle = (value: string) => setChosen((now) => (now.includes(value) ? now.filter((one) => one !== value) : [...now, value]));

  return (
    <MotionModal open onClose={onClose} label={update ? "Update handoff" : "Handoff to dev"} className={`!flex !flex-col !overflow-hidden !p-0 ${reviewing ? "!h-[44rem] !max-w-[64rem]" : cleaning ? "!h-[44rem] !max-w-[38rem]" : "!h-[28rem] !max-w-[28rem]"}`}>
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border pl-6 pr-3">
        <h2 className="flex items-center gap-2 text-14 font-medium text-foreground">
          {one ? one.label ?? one.name : cleaning ? "Cleanup" : update ? "Update handoff" : "Handoff to dev"}
          {one ? <span className="rounded-[var(--r-sm)] border border-border px-1 text-11 font-normal text-foreground-subtle">{one.since ? (one.since.status === "new" ? (one.status === "new" ? "New since handoff" : "Extended since handoff") : "Changed since handoff") : one.status === "new" ? "New" : "Extended"}</span> : null}
        </h2>
        <div className="flex items-center gap-2">
          {reviewing ? <span className="text-12 text-foreground-subtle">{at + 1} of {done.changed.length}</span> : null}
          <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
      </header>
      {/* The previews load as soon as the components are known (while cleanup is open, if it is), one after another, and stay up: Back and Next show one that is already drawn. */}
      {done && base && done.changed.length ? (
        <div className={reviewing ? "relative flex min-h-0 flex-1" : "pointer-events-none invisible fixed left-0 top-0 -z-10 h-[40rem] w-[60rem]"} aria-hidden={!reviewing}>
          {done.changed.map((changed, index) =>
            index <= loaded || index === at ? (
              <div key={changed.name} className={index === at ? "flex min-h-0 flex-1" : "pointer-events-none invisible absolute inset-0 flex"}>
                <ComponentPlayground
                  component={changed}
                  slug={slug}
                  base={base}
                  listed
                  onLoad={() => setLoaded((now) => Math.max(now, index + PRELOAD))}
                />
              </div>
            ) : null,
          )}
        </div>
      ) : null}
      {cleaning && done ? (
        <CleanupPanel slug={slug} only={files} onContinue={afterCleanup} />
      ) : one ? (
        base ? null : (
          <div className="m-auto flex flex-col items-center gap-3">
            <p role="status" className="text-12 text-foreground-muted">{server === "starting" ? "Starting" : "The prototype isn't running"}</p>
            <Button variant="secondary" loading={server === "starting"} onClick={() => void runServer(slug, "start", setServer, notify, () => router.refresh())}>Start</Button>
          </div>
        )
      ) : (
        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-6">
          {problem ? (
            <>
              <p role="alert" className="text-12 text-destructive">{problem}</p>
              <Button variant="secondary" onClick={retry} className="self-start">Try again</Button>
            </>
          ) : options?.length && !started ? (
            <>
              <p className="text-12 font-medium text-foreground">Which variants go to dev?</p>
              <div role="group" aria-label="Variants" className="flex flex-col">
                {options.map((choice) => (
                  <label key={choice.value} className={rowClass}>
                    <input type="checkbox" checked={chosen.includes(choice.value)} onChange={() => toggle(choice.value)} className="size-4 accent-[var(--accent)]" />
                    {choice.label}
                  </label>
                ))}
              </div>
              <Button variant="primary" disabled={!chosen.length} onClick={() => ask(chosen.length === options.length ? [] : chosen)} className="self-start">Continue</Button>
            </>
          ) : !done ? (
            <span role="status" aria-label="Reading components" className="m-auto grid place-items-center">
              <span className="spin block size-6 text-foreground-subtle">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" className="block size-full">
                  <path d="M8 2.5a5.5 5.5 0 1 0 5.5 5.5" />
                </svg>
              </span>
            </span>
          ) : (
            <p className="text-12 text-foreground-muted">{update && done.since ? `Nothing has changed since ${new Date(done.since.at).toLocaleDateString(undefined, { day: "numeric", month: "short" })}.` : "No new or extended components."}</p>
          )}
          {!reviewing ? notes.map((note) => <p key={note} className="text-12 text-foreground-subtle">{note}</p>) : null}
        </div>
      )}
      {done && !cleaning ? (
        <footer className="flex h-16 shrink-0 items-center justify-between gap-4 border-t border-border px-6">
          <p title={notes.join(" ")} className="min-w-0 truncate text-11 text-foreground-subtle">{reviewing ? notes[0] : ""}</p>
          <div className="flex shrink-0 items-center gap-2">
            {update && !done.since ? <Button variant="secondary" loading={baselining} onClick={() => void baseline()}>Nothing changed since</Button> : null}
            {reviewing && at > 0 ? <Button variant="secondary" onClick={() => setAt(at - 1)}>Back</Button> : null}
            {!reviewing && update ? (
              <Button variant="primary" onClick={onClose}>Close</Button>
            ) : last ? (
              <Button variant="primary" loading={confirming} onClick={confirm}>{update ? "Confirm update" : "Confirm handoff"}</Button>
            ) : (
              <Button variant="primary" onClick={() => setAt(at + 1)}>Next</Button>
            )}
          </div>
        </footer>
      ) : null}
    </MotionModal>
  );
}
