"use client";

import { useEffect, useReducer, useState } from "react";

import { Check, Field, PanelButton, PanelTitle, SelectField } from "@/components/prototype/edit-fields";
import type { EditSession } from "@/components/prototype/use-edit-session";
import type { Part } from "@/lib/edit-part";
import { designSystemOf } from "@/lib/registry/actions";
import type { PropSpec } from "@/lib/registry/design-system";

const input = "h-6 w-full rounded-[var(--r-md)] bg-surface-inset px-1.5 text-11 text-foreground outline-none focus-visible:ring-1 focus-visible:ring-[var(--focus-ring)]";

/**
 * Edit mode's panel for a design-system component instance on a live version: no style fields, since its look is the
 * design system's, only its props, which are read from the page and, changed, previewed on it.
 */
export function ComponentPanel({ part, slug, session }: { part: Part & { component: NonNullable<Part["component"]> }; slug: string; session: EditSession }) {
  const { name, props, preview, within } = part.component;
  const [, bump] = useReducer((n: number) => n + 1, 0);
  const [loaded, setLoaded] = useState<{ name: string; specs: PropSpec[] } | null>(null);
  useEffect(() => {
    let stale = false;
    void designSystemOf(slug, name).then((result) => {
      if (!stale && result.ok) setLoaded({ name, specs: result.value.props });
    });
    return () => {
      stale = true;
    };
  }, [slug, name]);
  const specs = loaded?.name === name ? loaded.specs : [];

  /** The value now: what was changed here, else the page's own. */
  const valueOf = (prop: string) => {
    for (const edit of session.edits) if (edit.kind === "prop" && edit.selector === part.selector && edit.prop === prop) return edit.value;
    return props[prop];
  };
  const set = (prop: string, value: string | number | boolean) => {
    session.setProp(part, prop, value);
    bump();
  };

  return (
    <div className="flex min-h-full flex-col">
      <PanelTitle name={name} component>
        {within ? <p className="text-11 text-foreground-muted">Part of {within}, which sets these.</p> : preview ? null : <p className="text-11 text-foreground-muted">This prototype can&apos;t preview props yet.</p>}
        <div inert={!!within} className={within ? "flex flex-col gap-3 opacity-60" : "contents"}>
        {typeof props.children === "string" ? (
          <Field caption="Text">
            <input
              key={String(valueOf("children"))}
              aria-label="Text"
              defaultValue={String(valueOf("children"))}
              onBlur={(event) => {
                if (event.target.value !== valueOf("children")) set("children", event.target.value);
              }}
              className={input}
            />
          </Field>
        ) : null}
        {specs.map((spec) => {
          const value = valueOf(spec.name);
          if (spec.kind === "options") {
            return (
              <SelectField
                key={spec.name}
                caption={spec.name}
                label={spec.name}
                value={String(value ?? "")}
                options={(spec.options ?? []).map((option) => ({ value: option, label: option }))}
                onChange={(next) => set(spec.name, next)}
              />
            );
          }
          if (spec.kind === "boolean") return <Check key={spec.name} label={spec.name} checked={value === true} onChange={(next) => set(spec.name, next)} />;
          if (spec.name === "children") return null;
          if (spec.kind === "string" || spec.kind === "number") {
            const shown = String(value ?? "");
            return (
              <Field key={spec.name} caption={spec.name}>
                <input
                  key={shown}
                  aria-label={spec.name}
                  defaultValue={shown}
                  inputMode={spec.kind === "number" ? "decimal" : undefined}
                  onBlur={(event) => {
                    const text = event.target.value;
                    if (text === shown) return;
                    if (spec.kind === "string") return set(spec.name, text);
                    const number = parseFloat(text);
                    if (!Number.isNaN(number)) set(spec.name, number);
                  }}
                  className={input}
                />
              </Field>
            );
          }
          return null;
        })}
        </div>
      </PanelTitle>
      {session.has(part.selector) ? (
        <div className="px-4 pt-3">
          <PanelButton
            label="Reset this component"
            onClick={() => {
              session.reset(part.selector);
              bump();
            }}
          >
            Reset
          </PanelButton>
        </div>
      ) : null}
    </div>
  );
}
