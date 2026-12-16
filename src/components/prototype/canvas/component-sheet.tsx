"use client";

import { useEffect, useId, useMemo, useRef, useState } from "react";

import { MotionModal } from "@/components/motion";
import { ComponentTag } from "@/components/prototype/component-tag";
import { Check, Field, SelectField } from "@/components/prototype/edit-fields";
import { ChevronDownIcon, CloseIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import type { PropSpec } from "@/lib/design-system/props";
import type { ComponentRecord } from "@/lib/registry/components";

const WIDTHS = [
  { label: "Mobile", px: 375 },
  { label: "Tablet", px: 768 },
  { label: "Desktop", px: 1280 },
];
const input = "h-7 w-full rounded-[var(--r-md)] bg-surface-inset px-1.5 text-11 text-foreground outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]";
const typeOf = (prop: PropSpec) => (prop.kind === "options" ? (prop.options ?? []).map((option) => `"${option}"`).join(" | ") : prop.kind);

/** What a component needs to draw at all: a value for each prop that is required and a kind we can give one to. The rest are left to its own defaults. */
function required(props: PropSpec[]): Record<string, unknown> {
  const values: Record<string, unknown> = {};
  for (const prop of props) {
    if (prop.optional) continue;
    if (prop.kind === "options" && prop.options?.length) values[prop.name] = prop.options[0];
    else if (prop.kind === "string") values[prop.name] = prop.name;
    else if (prop.kind === "number") values[prop.name] = 1;
    else if (prop.kind === "boolean") values[prop.name] = false;
  }
  return values;
}

/**
 * What a component is drawn with when its page doesn't say: the dummy content made from its own types (every required prop, objects and lists too), then a value for the required
 * props the list of props can fill, and any prop that opens it set to open.
 */
export function stageSeed({ props, sample }: { props: PropSpec[]; sample?: Record<string, unknown> }) {
  const seed = { ...required(props), ...sample };
  for (const key of Object.keys(seed)) if (OPENERS.test(key) && typeof seed[key] === "boolean") seed[key] = true;
  return seed;
}

/** Where the prototype's stage draws a component alone (on its dev server, or a pushed version's own site). */
export function stageAddress(base: string, name: string, seed: Record<string, unknown>, file?: string) {
  // The file is for a stage that can't tell the component by its name or itself (a built site): it finds it by where it is written.
  return `${base.replace(/\/$/, "")}/studio-stage?own=${encodeURIComponent(name)}&page=1&reveal=1&seed=${encodeURIComponent(JSON.stringify(seed))}${file ? `&file=${encodeURIComponent(file)}` : ""}`;
}

/**
 * One part of the panel on the right: a title row that folds it away and opens it again, a hairline under it, and, when it is shut, a count or a few words to say what is in it.
 * Only the props are open to begin with; the rest is there when it is wanted. Shut, its contents are out of the tab order.
 */
function Section({ title, note, defaultOpen = false, children }: { title: string; /** What is inside, while it is shut: a count, or "+3 −1". */ note?: string | number; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();
  return (
    <section className="border-b border-divider">
      <h3 className="text-12 font-medium text-foreground">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={id}
          onClick={() => setOpen((now) => !now)}
          className="flex h-10 w-full cursor-default items-center gap-1 px-3 text-left focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]"
        >
          <ChevronDownIcon className={`size-3.5 shrink-0 text-foreground-subtle transition-transform duration-[var(--dur-fast)] ease-[var(--curve-standard)] motion-reduce:transition-none ${open ? "" : "-rotate-90"}`} />
          <span className="min-w-0 flex-1 truncate">{title}</span>
          {note !== undefined ? <span className="shrink-0 text-11 font-normal text-foreground-subtle">{note}</span> : null}
        </button>
      </h3>
      <div id={id} inert={!open} className={`grid transition-[grid-template-rows,opacity] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none ${open ? "grid-rows-[1fr] opacity-100" : "grid-rows-[0fr] opacity-0"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className="flex flex-col gap-2 px-4 pb-4">{children}</div>
        </div>
      </div>
    </section>
  );
}

const Line = ({ children }: { children: React.ReactNode }) => <p className="text-12 text-foreground-muted">{children}</p>;

/**
 * One component the prototype adds or extends, as a playground: the component alone on the left (drawn by the prototype's own dev server, at the width of a phone, a tablet
 * or a desktop), its props to change on the right, and under them what a developer opening it would want: how it differs from where it started, and what its code gives it.
 */
/** A spinner in the middle of the room while the preview is not there yet. */
export function Loading() {
  return (
    <span role="status" aria-label="Loading" className="pointer-events-none absolute inset-0 grid place-items-center">
      <span className="spin block size-6 text-foreground-subtle">
        <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" className="block size-full">
          <path d="M8 2.5a5.5 5.5 0 1 0 5.5 5.5" />
        </svg>
      </span>
    </span>
  );
}

/** A prop that opens or shows the component: it is drawn open, so what it holds can be looked at (the stage does the same). */
const OPENERS = /^(open|isOpen|opened|isOpened|visible|isVisible|show|shown|showing|expanded|isExpanded)$/;

export function ComponentPlayground({ component, slug, base, built = false, listed = false, onLoad }: { component: ComponentRecord; slug: string; /** The address of the prototype's dev server, or of a pushed version. */ base?: string; /** A pushed version draws from its own build, whose list was written when it was pushed. */ built?: boolean; /** The list the stage draws from was written just now by whoever opened this, so it is not written again. */ listed?: boolean; /** Told when the preview has drawn (not merely when its frame has loaded), so the next can be started. */ onLoad?: () => void }) {
  const { diff, props, states, uses } = component;
  // What was changed here; the rest is what its page gives it (the stage says what that is), or a placeholder where the page does not draw it.
  const [values, setValues] = useState<Record<string, unknown>>({});
  const seed = useMemo(() => stageSeed(component), [component]);
  const [captured, setCaptured] = useState<Record<string, string | number | boolean>>({});
  const frame = useRef<HTMLIFrameElement>(null);
  // The preview is shown once the stage has what its page gives the component (it says so), or after a while if it never does; until then a spinner.
  const [drawn, setDrawn] = useState(false);
  // Fields are typed in and send as they go, so they are not drawn again for it; they are when something else sets what they hold (Reset, a state, what the page gave).
  const [fresh, setFresh] = useState(0);
  const [width, setWidth] = useState(WIDTHS[0].px);
  const [prepared, setPrepared] = useState(false);
  // The room the preview has, so the device can be scaled to fit it.
  const pane = useRef<HTMLDivElement>(null);
  const [space, setSpace] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = pane.current;
    if (!node) return undefined;
    const watch = new ResizeObserver(() => setSpace({ width: node.clientWidth, height: node.clientHeight }));
    watch.observe(node);
    return () => watch.disconnect();
  }, []);
  const room = { width: Math.max(0, space.width - 48), height: Math.max(0, space.height - 48) };
  const fit = room.width > 0 ? Math.min(1, room.width / width) : 1;
  const ready = built || listed || prepared;

  // The stage draws only what the prototype's list names, so the list is written (with this component in it) before the first draw.
  useEffect(() => {
    if (built || listed) return undefined;
    let stale = false;
    fetch(`/api/components?slug=${encodeURIComponent(slug)}`, { method: "POST" })
      .then(() => !stale && setPrepared(true))
      .catch(() => undefined);
    return () => {
      stale = true;
    };
  }, [slug, built, listed]);

  // A typed value is kept as it is, empty too: an empty text is what was asked for, not the page's own.
  const type = (name: string, value: unknown) => setValues((now) => ({ ...now, [name]: value }));
  const set = (name: string, value: unknown) =>
    setValues((now) => {
      const next = { ...now };
      if (value === "" || value === undefined) delete next[name];
      else next[name] = value;
      return next;
    });
  // The address stays as it is while props are changed (they are sent to the stage), so the page it draws from is not loaded again for each one.
  const src = useMemo(() => (base && ready ? stageAddress(base, component.name, seed, component.file) : null), [base, ready, component.name, component.file, seed]);
  useEffect(() => {
    const take = (event: MessageEvent) => {
      const data = event.data as { type?: string; name?: string; props?: Record<string, string | number | boolean> } | null;
      if (data?.type === "studio:stage-props" && data.name === component.name && data.props && event.source === frame.current?.contentWindow) {
        setCaptured(data.props);
        setFresh((now) => now + 1);
        setDrawn(true);
      }
    };
    window.addEventListener("message", take);
    return () => window.removeEventListener("message", take);
  }, [component.name]);
  useEffect(() => {
    if (!src) return undefined;
    const timer = window.setTimeout(() => setDrawn(true), 12_000);
    return () => window.clearTimeout(timer);
  }, [src]);
  useEffect(() => {
    if (src) frame.current?.contentWindow?.postMessage({ type: "studio:stage-set", props: values }, "*");
  }, [values, src]);
  const presets = states.filter((state) => !state.pseudo);
  // Told once, when it has drawn: the frame loading says only that the page has begun looking for the component's props.
  useEffect(() => {
    if (drawn) onLoad?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [drawn]);

  return (
      <div className="flex min-h-0 flex-1">
        <div className="relative flex min-w-0 flex-1 flex-col bg-surface-inset">
          <div ref={pane} className="relative flex min-h-0 flex-1 overflow-hidden p-6">
            {src ? (
              // The device: as wide as the breakpoint, scaled down to fit the room (so its breakpoints are the real ones), and resized between them rather than swapped.
              <div className="mx-auto overflow-hidden transition-[width] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none" style={{ width: width * fit, height: room.height }}>
                <iframe
                  ref={frame}
                  title={component.label ?? component.name}
                  src={src}
                  style={{ width, height: room.height / fit, transform: `scale(${fit})` }}
                  className={`max-w-none origin-top-left border-0 bg-transparent transition-[width,transform,opacity] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none ${drawn ? "opacity-100" : "opacity-0"}`}
                />
              </div>
            ) : base ? null : (
              <p className="m-auto text-12 text-foreground-subtle">Open the working copy to see it</p>
            )}
            {base && !drawn ? <Loading /> : null}
          </div>
          <div role="group" aria-label="Width" className="absolute bottom-4 left-4 flex items-center gap-1 rounded-[var(--r-md)] border border-border bg-surface-elevated p-1 shadow-floating">
            {WIDTHS.map((one) => (
              <button
                key={one.px}
                type="button"
                aria-pressed={width === one.px}
                onClick={() => setWidth(one.px)}
                className={`h-6 cursor-default rounded-[var(--r-sm)] px-2 text-11 font-medium transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${width === one.px ? "bg-surface-inset text-foreground" : "text-foreground-muted hover:text-foreground"}`}
              >
                {one.label}
              </button>
            ))}
          </div>
        </div>
        <div className="flex w-80 shrink-0 flex-col overflow-y-auto border-l border-border">
          {component.since?.status === "changed" ? (
            <Section title="Changed since the handoff" note={`+${component.since.lines.filter((line) => line.kind === "add").length} −${component.since.lines.filter((line) => line.kind === "del").length}`}>
              <div className="overflow-x-auto rounded-[var(--r-control)] border border-border bg-surface-inset py-1 text-11 leading-4">
                {component.since.lines.map((line, index) =>
                  line.kind === "gap" ? (
                    <p key={index} className="px-2 text-foreground-subtle">…</p>
                  ) : (
                    <p
                      key={index}
                      className={`whitespace-pre px-2 ${line.kind === "add" ? "bg-[color-mix(in_srgb,var(--success)_16%,transparent)] text-foreground" : line.kind === "del" ? "bg-[color-mix(in_srgb,var(--destructive)_14%,transparent)] text-foreground-muted" : "text-foreground-subtle"}`}
                    >
                      {line.kind === "add" ? "+ " : line.kind === "del" ? "− " : "  "}
                      {line.text || " "}
                    </p>
                  ),
                )}
              </div>
            </Section>
          ) : null}
          {props.length ? (
            <Section title="Props" note={props.length} defaultOpen>
              <div className="flex flex-col gap-3">
                {props.map((prop) => {
                  const value = values[prop.name] ?? (prop.kind === "boolean" && OPENERS.test(prop.name) ? true : (captured[prop.name] ?? seed[prop.name]));
                  if (prop.kind === "options") {
                    const options = (prop.options ?? []).map((option) => ({ value: option, label: option }));
                    return <SelectField key={prop.name} caption={prop.name} label={prop.name} value={String(value ?? "")} options={prop.optional ? [{ value: "", label: "Default" }, ...options] : options} onChange={(next) => set(prop.name, next)} />;
                  }
                  if (prop.kind === "boolean") return <Check key={prop.name} label={prop.name} checked={value === true} onChange={(next) => set(prop.name, next)} />;
                  if (prop.kind === "string" || prop.kind === "number") {
                    const shown = String(value ?? "");
                    return (
                      <Field key={prop.name} caption={prop.name}>
                        {prop.kind === "string" ? (
                          <textarea key={fresh} aria-label={prop.name} defaultValue={shown} rows={2} onChange={(event) => type(prop.name, event.target.value)} className={`${input} h-auto min-h-14 resize-y py-1.5`} />
                        ) : (
                          <input
                            key={fresh}
                            aria-label={prop.name}
                            defaultValue={shown}
                            inputMode="decimal"
                            onChange={(event) => {
                              const number = parseFloat(event.target.value);
                              if (!Number.isNaN(number)) type(prop.name, number);
                            }}
                            className={input}
                          />
                        )}
                      </Field>
                    );
                  }
                  return null;
                })}
              </div>
              <button type="button" onClick={() => (setValues({}), setFresh((now) => now + 1))} className="cursor-default self-start text-11 text-foreground-subtle transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:text-foreground">
                Reset
              </button>
            </Section>
          ) : null}
          {presets.length ? (
            <Section title="States" note={presets.length}>
              <div className="flex flex-wrap gap-1">
                {presets.map((state) => (
                  <button
                    key={state.label}
                    type="button"
                    onClick={() => (setValues({ ...state.props }), setFresh((now) => now + 1))}
                    className="h-6 cursor-default rounded-[var(--r-sm)] border border-border px-2 text-11 text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset hover:text-foreground"
                  >
                    {state.label}
                  </button>
                ))}
              </div>
            </Section>
          ) : null}
          {diff && (diff.added.length || diff.removed.length || diff.changed.length) ? (
            <Section title={`Changes from ${component.against ?? "production"}`} note={diff.added.length + diff.removed.length + diff.changed.length}>
              <ul className="flex flex-col gap-1 text-12 text-foreground-muted">
                {diff.added.map((prop) => <li key={`a${prop.name}`}>Added <span className="text-foreground">{prop.name}</span>: {typeOf(prop)}</li>)}
                {diff.removed.map((prop) => <li key={`r${prop.name}`}>Removed <span className="text-foreground">{prop.name}</span></li>)}
                {diff.changed.map((change) => <li key={`c${change.name}`}>Changed <span className="text-foreground">{change.name}</span>: {change.what.join(", ")}</li>)}
              </ul>
            </Section>
          ) : null}
          {component.usedIn?.length ? (
            <Section title="Used in" note={component.usedIn.length}>
              <ul className="flex flex-col gap-1 text-12 text-foreground-muted">
                {component.usedIn.map((use) => (
                  <li key={`${use.file}:${use.line}`} className="break-words">
                    {use.file}:{use.line}
                    {use.after ? <> · after <span className="text-foreground">{use.after}</span></> : null}
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {component.strings?.words.length || component.strings?.copy.length ? (
            <Section title="Words" note={component.strings.words.length + component.strings.copy.length}>
              <ul className="flex flex-col gap-2 text-12 text-foreground-muted">
                {component.strings.words.map((words) => <li key={words} className="break-words text-foreground">{words}</li>)}
                {component.strings.copy.map((line) => (
                  <li key={line.key} className="flex flex-col gap-0.5 break-words">
                    {line.text ? <span className="text-foreground">{line.text}</span> : null}
                    {Object.entries(line.languages ?? {}).map(([code, text]) => <span key={code}><span className="uppercase text-foreground-subtle">{code}</span> {text}</span>)}
                    <span className="text-11 text-foreground-subtle">{line.key}</span>
                  </li>
                ))}
              </ul>
            </Section>
          ) : null}
          {component.offSystem?.colours.length || component.offSystem?.sizes.length ? (
            <Section title="Off the system" note={component.offSystem.colours.length + component.offSystem.sizes.length}>
              <ul className="flex flex-col gap-1 text-12 text-foreground-muted">
                {component.offSystem.colours.map((one) => <li key={one} className="break-words">{one}</li>)}
                {component.offSystem.sizes.map((one) => <li key={one} className="break-words">{one}</li>)}
              </ul>
            </Section>
          ) : null}
          {component.data ? (
            <Section title="Loads data">
              <Line>Its data is faked in the prototype and has to be wired up.</Line>
            </Section>
          ) : null}
          {uses.length ? (
            <Section title="Contains" note={uses.length}>
              <Line>{uses.join(", ")}</Line>
            </Section>
          ) : null}
          <p className="break-words px-4 py-3 text-11 text-foreground-subtle">{component.file}</p>
        </div>
      </div>
  );
}

/** One component as a modal of its own: the playground under a title. */
export function ComponentSheet({ component, slug, base, built = false, listed = false, onClose }: { component: ComponentRecord; slug: string; /** The address of the prototype's dev server, or of a pushed version. */ base?: string; /** A pushed version has its list already written. */ built?: boolean; /** The list was written just now by whoever opened this. */ listed?: boolean; onClose: () => void }) {
  return (
    <MotionModal open onClose={onClose} label={component.label ?? component.name} fill>
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border pl-6 pr-3">
        <h2 className="flex items-center gap-2 text-14 font-medium text-foreground">
          {component.label ?? component.name}
          <ComponentTag component={component} />
        </h2>
        <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
      <ComponentPlayground component={component} slug={slug} base={base} built={built} listed={listed} />
    </MotionModal>
  );
}
