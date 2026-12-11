"use client";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import type { PropSpec } from "@/lib/design-system/props";
import type { ComponentRecord } from "@/lib/registry/components";

const typeOf = (prop: PropSpec) => (prop.kind === "options" ? (prop.options ?? []).map((option) => `"${option}"`).join(" | ") : prop.kind);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-2">
      <h3 className="text-12 font-medium text-foreground">{title}</h3>
      {children}
    </section>
  );
}

const Line = ({ children }: { children: React.ReactNode }) => <p className="text-12 text-foreground-muted">{children}</p>;

/** One component the prototype adds or extends, as a developer opening it would want it: what it takes, how that differs from production's, and the states its code gives it. */
export function ComponentSheet({ component, onClose }: { component: ComponentRecord; onClose: () => void }) {
  const { diff, props, states, uses } = component;
  return (
    <MotionModal open onClose={onClose} label={component.name} className="!flex !h-[40rem] !max-w-[36rem] !flex-col !overflow-hidden !p-0">
      <header className="flex h-14 shrink-0 items-center justify-between border-b border-border pl-6 pr-3">
        <h2 className="flex items-center gap-2 text-14 font-medium text-foreground">
          {component.name}
          <span className="rounded-[var(--r-sm)] border border-border px-1 text-11 font-normal text-foreground-subtle">{component.status === "new" ? "New" : "Extended"}</span>
        </h2>
        <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto p-6">
        <Line>{component.file}{component.against ? `, against ${component.against}` : ""}</Line>
        {diff && (diff.added.length || diff.removed.length || diff.changed.length) ? (
          <Section title="Changes from production">
            <ul className="flex flex-col gap-1 text-12 text-foreground-muted">
              {diff.added.map((prop) => <li key={`a${prop.name}`}>Added <span className="text-foreground">{prop.name}</span>: {typeOf(prop)}</li>)}
              {diff.removed.map((prop) => <li key={`r${prop.name}`}>Removed <span className="text-foreground">{prop.name}</span></li>)}
              {diff.changed.map((change) => <li key={`c${change.name}`}>Changed <span className="text-foreground">{change.name}</span>: {change.what.join(", ")}</li>)}
            </ul>
          </Section>
        ) : null}
        {props.length ? (
          <Section title="Props">
            <ul className="flex flex-col divide-y divide-divider text-12">
              {props.map((prop) => (
                <li key={prop.name} className="flex items-baseline justify-between gap-4 py-1.5">
                  <span className="text-foreground">{prop.name}{prop.optional ? "" : " *"}</span>
                  <span className="truncate text-foreground-muted">{typeOf(prop)}</span>
                </li>
              ))}
            </ul>
          </Section>
        ) : null}
        {states.length ? (
          <Section title="States">
            <Line>{states.map((state) => state.label).join(", ")}</Line>
          </Section>
        ) : null}
        {component.data ? (
          <Section title="Loads data">
            <Line>Its data is faked in the prototype and has to be wired up.</Line>
          </Section>
        ) : null}
        {uses.length ? (
          <Section title="Contains">
            <Line>{uses.join(", ")}</Line>
          </Section>
        ) : null}
      </div>
    </MotionModal>
  );
}
