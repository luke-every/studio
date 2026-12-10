"use client";

import { PlusIcon } from "@/components/shell/nav-icons";
import { Section } from "@/components/prototype/edit-fields";

/** The kinds of property a component can be given here. Only Variant for now; text, boolean and instance swap come later. */
const KINDS = [
  { value: "variant", label: "Variant" },
  { value: "text", label: "Text" },
];

/**
 * A component's properties, at the top of the panel when it (its original, one of its variants or its set) is selected, as Figma has them: + adds one (a menu from
 * the button), and a Variant property lists its values, each drawn in the component's set, with + to add another. A Text property is the words of a text layer picked in
 * the component, made a prop (its default is those words) and listed here by name. What is added is written into its code.
 */
export function ComponentProperties({ values, texts, wordsPicked, busy, onAddVariant, onAddText }: {
  /** The values of its `variant` prop, in the order its code has them; null when it has none. */
  values: string[] | null;
  /** Its text props: each one's name and the words it has by default. */
  texts: { name: string; words: string }[];
  /** The words of the text layer picked in it that aren't a prop yet, or null (nothing is picked, or what is picked is already one). */
  wordsPicked: string | null;
  /** A change is being written: + waits for it. */
  busy: boolean;
  /** Adds the Variant property (its first other value with it), or a value to it when it has one. */
  onAddVariant: () => void;
  /** Makes the words of the picked text layer a prop of the component. */
  onAddText: () => void;
}) {
  const add = (
    <span className={`relative grid size-6 place-items-center rounded-[var(--r-sm)] text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset hover:text-foreground ${busy ? "pulse-soft" : ""}`}>
      <PlusIcon className="size-4" />
      <select
        aria-label="Add a property"
        title="Add a property"
        value=""
        disabled={busy}
        onChange={(event) => (event.target.value === "variant" ? onAddVariant() : event.target.value === "text" ? onAddText() : undefined)}
        className="absolute inset-0 size-full cursor-pointer opacity-0 disabled:cursor-default"
      >
        <option value="" hidden />
        {KINDS.map((kind) => (
          // Text is the words of a text layer: it is there to choose once one is picked in the component.
          <option key={kind.value} value={kind.value} disabled={kind.value === "variant" ? !!values : wordsPicked === null}>
            {kind.value === "text" && wordsPicked === null ? "Text (pick a text layer)" : kind.label}
          </option>
        ))}
      </select>
    </span>
  );
  return (
    <Section title="Properties" action={add}>
      {texts.map((one) => (
        <div key={one.name} className="flex h-7 items-center justify-between gap-2">
          <span className="text-11 text-foreground">{one.name}</span>
          <span className="min-w-0 truncate text-11 text-foreground-muted">{one.words}</span>
        </div>
      ))}
      {values ? (
        <div className="flex flex-col gap-1">
          <div className="flex h-7 items-center justify-between">
            <span className="text-11 text-foreground">variant</span>
            <button
              type="button"
              aria-label="Add a variant"
              title="Add a variant"
              disabled={busy}
              onClick={onAddVariant}
              className="grid size-6 place-items-center rounded-[var(--r-sm)] text-foreground-muted transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset hover:text-foreground disabled:opacity-50"
            >
              <PlusIcon className="size-4" />
            </button>
          </div>
          {values.map((value) => (
            <div key={value} className="flex h-7 items-center rounded-[var(--r-sm)] bg-surface-inset px-2 text-11 text-foreground">
              {value}
            </div>
          ))}
        </div>
      ) : null}
    </Section>
  );
}
