"use client";

import { useEffect, useState, useSyncExternalStore, type ReactNode } from "react";

import { STUDIO_CANVAS, STUDIO_COMPONENTS, type StudioComponent } from "@/lib/design-system/components";
import type { PropSpec } from "@/lib/design-system/props";
import { designSystemOf } from "@/lib/registry/actions";

import { STAGE, type StageEntry } from "./stage-components";

/**
 * The studio's components, to look at: every one on a page, and each on a page of its own with the props it takes to change. They are the real components, drawn by the
 * same registry the design system canvas places them from (`stage-components.tsx`), so a component added there is here too.
 */

// Which component is open is the address (`?c=button`), read without `useSearchParams`, which would keep the page from being prerendered.
const listeners = new Set<() => void>();
const subscribe = (notify: () => void) => {
  listeners.add(notify);
  window.addEventListener("popstate", notify);
  return () => {
    listeners.delete(notify);
    window.removeEventListener("popstate", notify);
  };
};
const query = () => window.location.search;
function open(id: string | null) {
  window.history.pushState(null, "", id ? `?c=${id}` : window.location.pathname);
  listeners.forEach((notify) => notify());
}

type Theme = "auto" | "light" | "dark" | "both";
const THEMES: { id: Theme; label: string }[] = [
  { id: "auto", label: "Page" },
  { id: "light", label: "Light" },
  { id: "dark", label: "Dark" },
  { id: "both", label: "Both" },
];

const plain = (value: unknown): value is string | number | boolean => ["string", "number", "boolean"].includes(typeof value);
const field = "h-8 w-full min-w-0 rounded-[var(--r-md)] border border-border bg-surface px-2 text-14 text-foreground focus:border-border-strong focus:outline-none";

export function ComponentsView() {
  const search = useSyncExternalStore(subscribe, query, () => "");
  const id = new URLSearchParams(search).get("c");
  const current = STUDIO_COMPONENTS.find((one) => one.id === id) ?? null;
  const groups = [...new Set(STUDIO_COMPONENTS.map((one) => one.group))];

  return (
    <div className="mx-auto grid w-full max-w-[90rem] gap-x-10 gap-y-6 px-5 pb-16 pt-4 sm:px-8 lg:grid-cols-[13rem_minmax(0,1fr)]">
      <nav aria-label="Components" className="flex flex-col gap-5 lg:sticky lg:top-[calc(var(--nav-height)+1rem)] lg:max-h-[calc(100dvh-var(--nav-height)-2rem)] lg:self-start lg:overflow-y-auto">
        <button type="button" onClick={() => open(null)} aria-current={!current} className={`${item} text-left ${!current ? selected : idle}`}>
          All components
        </button>
        {groups.map((group) => (
          <div key={group} className="flex flex-col gap-0.5">
            <h2 className="px-2.5 pb-1 text-11 font-medium text-foreground-subtle">{group}</h2>
            {STUDIO_COMPONENTS.filter((one) => one.group === group).map((one) => (
              <button key={one.id} type="button" onClick={() => open(one.id)} aria-current={current?.id === one.id} className={`${item} text-left ${current?.id === one.id ? selected : idle}`}>
                {one.label}
              </button>
            ))}
          </div>
        ))}
      </nav>
      {current ? <Detail key={current.id} component={current} /> : <Overview />}
    </div>
  );
}

const item = "flex h-8 items-center rounded-[var(--r-control)] px-2.5 text-14 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)]";
const selected = "bg-surface-inset font-medium text-foreground";
const idle = "text-foreground-muted hover:bg-surface-hover hover:text-foreground";

/** Every component, as it comes: a tile each, which opens it. */
function Overview() {
  return (
    <section aria-label="All components" className="grid min-w-0 content-start gap-4 [grid-template-columns:repeat(auto-fill,minmax(18rem,1fr))]">
      {STUDIO_COMPONENTS.map((one) => {
        const entry = STAGE.find((candidate) => candidate.id === one.id);
        if (!entry) return null;
        return (
          // Not one button round the lot: what is in it is buttons too. The title is the button, stretched over the tile.
          <div
            key={one.id}
            className={`relative flex min-w-0 flex-col gap-3 rounded-[var(--r-tile)] border border-border bg-surface p-4 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-hover ${one.size.width > 320 ? "col-span-full" : ""}`}
          >
            <button type="button" onClick={() => open(one.id)} className="self-start text-left text-14 font-medium text-foreground outline-none after:absolute after:inset-0 after:rounded-[var(--r-tile)] focus-visible:after:ring-2 focus-visible:after:ring-[var(--focus-ring)]">
              {one.label}
            </button>
            <span className="grid min-h-24 place-items-center overflow-hidden rounded-[var(--r-md)] bg-background p-6">
              {entry.floating ? <span className="text-12 text-foreground-subtle">Opens over the page</span> : <span inert className="pointer-events-none">{entry.render(entry.props)}</span>}
            </span>
          </div>
        );
      })}
    </section>
  );
}

/** One component: how it looks in the page's theme, the light and the dark, and the props it takes, which can be changed to see them. */
function Detail({ component }: { component: StudioComponent }) {
  const entry = STAGE.find((one) => one.id === component.id);
  const [values, setValues] = useState<Record<string, unknown>>({});
  const [theme, setTheme] = useState<Theme>("auto");
  const [specs, setSpecs] = useState<PropSpec[]>([]);

  // What each prop can be, read from the component's own file (the options of a `variant`, say).
  useEffect(() => {
    let stale = false;
    void designSystemOf(STUDIO_CANVAS, component.label).then((result) => {
      if (!stale && result.ok) setSpecs(result.value.props);
    });
    return () => {
      stale = true;
    };
  }, [component.label]);

  if (!entry) return null;
  const props = { ...entry.props, ...values };
  const changed = Object.keys(values).length > 0;
  const optionsOf = (key: string) => {
    if (entry.options?.[key]) return entry.options[key];
    const spec = specs.find((one) => one.name === key);
    return spec?.kind === "options" ? spec.options : undefined;
  };

  return (
    <section aria-label={component.label} className="flex min-w-0 flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="type-title-16 text-foreground">{component.label}</h1>
          <p className="mt-1 text-12 text-foreground-muted">{component.file}</p>
        </div>
        <div role="group" aria-label="Theme" className="flex rounded-[var(--r-control)] border border-border bg-surface p-0.5">
          {THEMES.map((one) => (
            <button key={one.id} type="button" aria-pressed={theme === one.id} onClick={() => setTheme(one.id)} className={`h-7 rounded-[calc(var(--r-control)-0.125rem)] px-3 text-12 ${theme === one.id ? "bg-accent font-medium text-accent-foreground" : "text-foreground-muted hover:text-foreground"}`}>
              {one.label}
            </button>
          ))}
        </div>
      </header>

      <div className={`grid gap-4 ${theme === "both" ? "xl:grid-cols-2" : ""}`}>
        {(theme === "both" ? (["light", "dark"] as const) : [theme === "auto" ? undefined : theme]).map((on) => (
          <Stage key={on ?? "page"} theme={on} entry={entry} props={props} />
        ))}
      </div>

      <section aria-label="Props" className="rounded-[var(--r-tile)] border border-border bg-surface p-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-14 font-medium text-foreground">Props</h2>
          <button type="button" disabled={!changed} onClick={() => setValues({})} className="h-7 rounded-[var(--r-control)] px-3 text-12 text-foreground-muted enabled:hover:bg-surface-hover enabled:hover:text-foreground disabled:opacity-40">
            Reset
          </button>
        </div>
        <div className="grid gap-x-6 gap-y-4 [grid-template-columns:repeat(auto-fill,minmax(14rem,1fr))]">
          {Object.entries(entry.props).map(([key, start]) => {
            if (!plain(start)) return null;
            const value = props[key];
            const set = (next: unknown) => setValues((now) => ({ ...now, [key]: next }));
            const options = optionsOf(key);
            return (
              <label key={key} className={`flex min-w-0 gap-2 ${typeof start === "boolean" ? "items-center" : "flex-col"}`}>
                {typeof start === "boolean" ? (
                  <>
                    <input type="checkbox" checked={!!value} onChange={(event) => set(event.target.checked)} className="size-4 accent-[var(--accent)]" />
                    <span className="text-14 text-foreground">{key}</span>
                  </>
                ) : (
                  <>
                    <span className="text-12 text-foreground-muted">{key}</span>
                    {options ? (
                      <select value={String(value)} onChange={(event) => set(event.target.value)} className={field}>
                        {options.map((option) => (
                          <option key={option} value={option}>
                            {option}
                          </option>
                        ))}
                      </select>
                    ) : typeof start === "number" ? (
                      <input type="number" value={Number(value)} onChange={(event) => set(Number(event.target.value))} className={field} />
                    ) : (
                      <input type="text" value={String(value)} onChange={(event) => set(event.target.value)} className={field} />
                    )}
                  </>
                )}
              </label>
            );
          })}
        </div>
      </section>
    </section>
  );
}

/** The component on a ground of its own, in a theme of its own when it has one (the page's otherwise). */
function Stage({ theme, entry, props }: { theme: "light" | "dark" | undefined; entry: StageEntry; props: Record<string, unknown> }): ReactNode {
  return (
    <div data-theme={theme} className="grid min-h-72 min-w-0 place-items-center overflow-auto rounded-[var(--r-tile)] border border-border bg-background p-10 text-foreground">
      {entry.render(props)}
    </div>
  );
}
