import {
  ControlsPanel,
  VariantPicker,
} from "@/components/prototype/controls-panel";
import type { ControlValues, Controls } from "@/lib/controls";
import type { Person } from "@/lib/registry/types";

import { PageHeading } from "./page-heading";

/** The variations of a prototype and the controls it offers, in one box: what a person can change in it. Nothing when it offers none. */
export function PrototypeControls({
  offered,
  variants,
  variant,
  onVariant,
  values,
  onValue,
}: {
  offered: Controls | null;
  variants: { id: string; label: string }[];
  variant: string | null;
  onVariant: (id: string | null) => void;
  values: ControlValues;
  onValue: (id: string, value: string) => void;
}) {
  if (!offered && !variants.length) return null;
  return (
    <div className="flex flex-col gap-6 rounded-[var(--r-control)] border border-border p-4">
      {variants.length ? (
        <VariantPicker
          variants={variants}
          value={variant}
          onChange={onVariant}
        />
      ) : null}
      {offered ? (
        <ControlsPanel controls={offered} values={values} onChange={onValue} />
      ) : null}
    </div>
  );
}

/** What the prototype is and what can be changed in it: under the heading, whether the column is the details or the document. */
export function AboutBody({ description, controls }: { description: string; controls: React.ComponentProps<typeof PrototypeControls> }) {
  return (
    <>
      {description ? <p className="text-16 leading-[var(--leading-relaxed)] text-foreground-muted">{description}</p> : null}
      <PrototypeControls {...controls} />
    </>
  );
}

/** The details a share page opens with: the heading, then what the prototype is and what can be changed in it. */
export function AboutPanel({ name, versionLabel, people, updatedAt, description, controls }: { name: string; versionLabel: string; people: Person[]; updatedAt: string; description: string; controls: React.ComponentProps<typeof PrototypeControls> }) {
  return (
    <>
      <div className="flex flex-col gap-4">
        <PageHeading name={name} versionLabel={versionLabel} people={people} updatedAt={updatedAt} />
        {description ? <p className="text-16 leading-[var(--leading-relaxed)] text-foreground-muted">{description}</p> : null}
      </div>
      <PrototypeControls {...controls} />
    </>
  );
}
