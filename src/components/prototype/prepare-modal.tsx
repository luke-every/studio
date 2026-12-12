"use client";

import { useCallback, useEffect, useState } from "react";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import type { ComponentRecord, Components, VariantOption } from "@/lib/registry/components";

type Done = Components & { at: string };

const rowClass = "flex h-10 cursor-default items-center gap-3 rounded-[var(--r-control)] px-3 text-14 text-foreground hover:bg-surface-inset";

/** What was found about a component, in a few words: where it is used, its words, and what is off the system. */
function facts(one: ComponentRecord) {
  const off = (one.offSystem?.colours.length ?? 0) + (one.offSystem?.sizes.length ?? 0);
  const words = (one.strings?.words.length ?? 0) + (one.strings?.copy.length ?? 0);
  return [
    one.usedIn?.length ? `Used in ${one.usedIn.length}` : "",
    words ? `${words} ${words === 1 ? "line" : "lines"} of words` : "",
    off ? `${off} off the system` : "",
  ]
    .filter(Boolean)
    .join(" · ");
}

/**
 * Handoff to dev: asks which variants go, works out the components the prototype adds or extends, writes what the pushed site needs to draw each one alone, and keeps the answer in the prototype's
 * folder. It is the designer's to run, once the components are as they should be; a push takes what it made along when it is there, and does nothing about it when it isn't.
 */
export function PrepareModal({ slug, version, onClose, onConfirm }: { slug: string; /** The pushed version it was opened from, null on Live. */ version: string | null; onClose: () => void; /** The designer confirmed what was read: the step is marked. */ onConfirm: () => Promise<void> }) {
  const [done, setDone] = useState<Done | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);

  // The variants it can be limited to, and which are chosen: null while asking, none when the prototype has no variants (it goes straight on).
  const [options, setOptions] = useState<VariantOption[] | null>(null);
  const [chosen, setChosen] = useState<string[]>([]);
  const [started, setStarted] = useState(false);

  const ask = useCallback((only: string[]) => {
    setStarted(true);
    fetch(`/api/components?slug=${encodeURIComponent(slug)}&prepare${only.length ? `&only=${encodeURIComponent(only.join(","))}` : ""}`, { method: "POST" })
      .then((response) => response.json())
      .then((body: { ok?: boolean; error?: string; components?: Done }) => (body.ok && body.components ? setDone(body.components) : setProblem(body.error ?? "It didn't work. Try again.")))
      .catch(() => setProblem("The studio didn't answer. Try again."));
  }, [slug]);

  // Which variants there are is asked first; with none to choose between it goes straight on.
  useEffect(() => {
    fetch(`/api/components?slug=${encodeURIComponent(slug)}&variants`)
      .then((response) => response.json())
      .then((body: { variants?: VariantOption[] }) => {
        const list = body.variants ?? [];
        setOptions(list);
        setChosen(list.map((one) => one.value));
        if (!list.length) ask([]);
      })
      .catch(() => setProblem("The studio didn't answer. Try again."));
  }, [slug, ask]);
  const retry = () => {
    setProblem(null);
    setDone(null);
    setStarted(false);
    if (options?.length) return;
    ask([]);
  };
  const toggle = (value: string) => setChosen((now) => (now.includes(value) ? now.filter((one) => one !== value) : [...now, value]));

  return (
    <MotionModal open onClose={onClose} label="Handoff to dev" className="!flex !h-[28rem] !max-w-[28rem] !flex-col !overflow-hidden !p-0">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border pl-6 pr-3">
        <h2 className="text-14 font-medium text-foreground">Handoff to dev</h2>
        <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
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
              {options.map((one) => (
                <label key={one.value} className={rowClass}>
                  <input type="checkbox" checked={chosen.includes(one.value)} onChange={() => toggle(one.value)} className="size-4 accent-[var(--accent)]" />
                  {one.label}
                </label>
              ))}
            </div>
            <Button variant="primary" disabled={!chosen.length} onClick={() => ask(chosen.length === options.length ? [] : chosen)} className="self-start">Continue</Button>
          </>
        ) : !done ? (
          <p role="status" className="text-12 text-foreground-muted">Reading components</p>
        ) : done.changed.length ? (
          <>
            <p className="text-12 font-medium text-foreground">{done.changed.length} {done.changed.length === 1 ? "component" : "components"} ready</p>
            <ul className="flex flex-col divide-y divide-divider">
              {done.changed.map((one) => (
                <li key={one.name} className="flex flex-col gap-0.5 py-2 text-12">
                  <div className="flex items-center justify-between gap-3">
                    <span className="truncate text-foreground">{one.label ?? one.name}</span>
                    <span className="shrink-0 rounded-[var(--r-sm)] border border-border px-1 text-11 text-foreground-subtle">{one.status === "new" ? "New" : "Extended"}</span>
                  </div>
                  <p className="text-11 text-foreground-subtle">{facts(one) || "Not used anywhere yet"}</p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="text-12 text-foreground-muted">No new or extended components.</p>
        )}
        {done && version ? <p className="text-12 text-foreground-muted">Read from the version running on this machine, not {version}.</p> : null}
        {done?.scope && !done.scope.resolved ? <p className="text-12 text-foreground-muted">Couldn&apos;t tell which components belong to which variant, so all of them are listed.</p> : null}
        {done?.scope?.left.length ? <p className="text-12 text-foreground-subtle">Left out, only in the other variants: {done.scope.left.join(", ")}</p> : null}
      </div>
      {done ? (
        <footer className="flex h-16 shrink-0 items-center justify-end border-t border-border px-6">
          <Button
            variant="primary"
            loading={confirming}
            onClick={() => {
              setConfirming(true);
              onConfirm().finally(() => setConfirming(false));
            }}
          >
            Confirm handoff
          </Button>
        </footer>
      ) : null}
    </MotionModal>
  );
}
