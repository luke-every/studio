"use client";

import { Component, useEffect, useRef, useSyncExternalStore, type ReactNode } from "react";

import { STAGE } from "@/components/design-system/stage-components";
import { STUDIO_COMPONENTS } from "@/lib/design-system/components";

/** A component that throws while drawing says why here, instead of taking the page down with it. */
class Caught extends Component<{ children: ReactNode }, { error: string | null }> {
  state = { error: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { error: error instanceof Error ? error.message : "It didn't draw." };
  }
  render() {
    return this.state.error ? <p className="p-4 text-12 text-destructive">{this.state.error}</p> : this.props.children;
  }
}

/** The address's query, read without `useSearchParams`, which would keep the page from being prerendered. */
const subscribe = (notify: () => void) => {
  window.addEventListener("popstate", notify);
  return () => window.removeEventListener("popstate", notify);
};
const query = () => window.location.search;

/**
 * One real component of the studio on an empty stage, for the design system canvas to place:
 *   ?id=button                         a component of `stage-components.tsx`, with its baseline props
 *   &props={"children":"Save"}         props to change, as JSON; `theme` ("light" or "dark") is the stage's own
 * Nothing is behind it: the canvas shows it alone, as it would sit on whatever it is put on. The canvas finds the component as `[data-stage]`'s first
 * child and reads its size from that.
 */
export default function StudioStage() {
  const search = useSyncExternalStore(subscribe, query, () => "");
  const params = new URLSearchParams(search);
  const id = params.get("id") ?? "";
  let over: Record<string, unknown> = {};
  try {
    over = JSON.parse(params.get("props") ?? "{}") as Record<string, unknown>;
  } catch {
    // Props that don't parse change nothing.
  }
  const { theme, ...props } = over;
  const box = useRef<HTMLDivElement>(null);
  // The theme is this page's own (it is in a frame of its own), so a light and a dark one can be on the canvas together.
  useEffect(() => {
    if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
  }, [theme]);

  const entry = STAGE.find((one) => one.id === id);
  if (!entry) return <p className="p-4 text-12 text-foreground-muted">{id ? `No component called ${id}.` : "Choose a component."}</p>;
  // What the canvas reads to show the component's props: its name, and the props that are plain values (as JSON), as it is drawn now.
  const name = STUDIO_COMPONENTS.find((one) => one.id === entry.id)?.label ?? entry.id;
  const drawn = { ...entry.props, ...props };
  const plain = Object.fromEntries(Object.entries(drawn).filter(([, value]) => ["string", "number", "boolean"].includes(typeof value)));
  return (
    <>
      <style>{"html,body{background:transparent!important;margin:0}"}</style>
      <div ref={box} data-stage data-studio-component={name} data-studio-props={JSON.stringify(plain)} className="inline-block">
        <Caught key={id}>{entry.render(drawn)}</Caught>
      </div>
    </>
  );
}
