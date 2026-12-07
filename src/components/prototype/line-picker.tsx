"use client";

import { useEffect, useRef, useState } from "react";

import { ChevronDownIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { keysOnPage, sectionsInOrder } from "@/lib/copy-order";

export type PickerSections = {
  name: string;
  /** The Storyblok component the section is, by its own name: shown small beneath `name`. */
  component?: string;
  blurb: string;
  entries: { key: string; what: string; value: string; index: number }[];
}[];

/** The sections as the page draws them, top to bottom, when the page can say; the file's order otherwise. */
export const inPageOrder = (sections: PickerSections, seen: ReadonlySet<number> | null) => (seen ? sectionsInOrder(sections, keysOnPage(sections, seen)) : sections);

/** The chosen keys in the order the chooser lists them, which is the order a document or a copywriter's page keeps them in. */
export const chosenInOrder = (sections: PickerSections | null, seen: ReadonlySet<number> | null, chosen: ReadonlySet<string>) =>
  sections ? inPageOrder(sections, seen).flatMap((group) => group.entries.map((entry) => entry.key)).filter((key) => chosen.has(key)) : [...chosen];

const box = "size-4 shrink-0 accent-[var(--selection)]";

/** A checkbox that can be half ticked: some of a section's lines are chosen. */
function Tick({
  checked,
  some,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  some: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (input.current) input.current.indeterminate = some && !checked;
  }, [some, checked]);
  return (
    <input
      ref={input}
      type="checkbox"
      checked={checked}
      onChange={onChange}
      aria-label={label}
      disabled={disabled}
      className={box}
    />
  );
}

/**
 * What is ticked when the chooser opens: what was chosen last time (the lines of it that are still there); the first time, what the page shows when it
 * can say (a line it never puts out isn't copy anyone sees), else everything.
 */
export function startingChoice(sections: PickerSections, saved: string[] | null | undefined, seen: number[] | null) {
  const entries = sections.flatMap((group) => group.entries);
  const kept = saved?.filter((key) => entries.some((entry) => entry.key === key));
  const onPage = seen ? entries.filter((entry) => seen.includes(entry.index)).map((entry) => entry.key) : [];
  return new Set(kept?.length ? kept : onPage.length ? onPage : entries.map((entry) => entry.key));
}

/**
 * Which lines of a copy file go into something written about it (a copy document, or a copywriter's page): by section or one at a time. A copy file
 * holds the words of every variation of a prototype, and what is written is usually about one. `seen` are the numbers of the lines the page shows now, null
 * where the page can't say (no dev server running for it, or one older than this question).
 */
export function LinePicker({
  sections,
  chosen,
  onChange,
  seen,
  problem,
  unavailable,
  unavailableNote = "No field in the story",
  heading = "Lines to include",
}: {
  /** Lines that can't be chosen (they have nowhere to go), shown with `unavailableNote` and left out of every tick. */
  unavailable?: ReadonlySet<string>;
  unavailableNote?: string;
  heading?: string;
  sections: PickerSections | null;
  chosen: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
  seen: ReadonlySet<number> | null;
  problem: string | null;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const ordered = sections && inPageOrder(sections, seen);

  const free = (keys: string[]) => keys.filter((key) => !unavailable?.has(key));
  const everyEntry = (sections?.flatMap((group) => group.entries) ?? []).filter((entry) => !unavailable?.has(entry.key));
  const total = everyEntry.length;
  const onPageKeys = seen ? everyEntry.filter((entry) => seen.has(entry.index)).map((entry) => entry.key) : [];
  const flip = (keys: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const key of keys) on ? next.add(key) : next.delete(key);
    onChange(next);
  };

  // A prototype with more than one variant (a product page and a landing page) keeps each as a top-level group; its sections are shown under it.
  const variants = (() => {
    const found = new Map<string, { id: string; label: string; groups: PickerSections }>();
    for (const group of ordered ?? []) {
      const id = group.component ? group.name : (group.entries[0]?.key.split(".")[0] ?? "");
      const label = id
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase());
      (found.get(id) ?? found.set(id, { id, label, groups: [] }).get(id)!).groups.push(group);
    }
    return [...found.values()];
  })();

  const renderGroup = (group: PickerSections[number], shownName: string) => {
    const keys = free(group.entries.map((entry) => entry.key));
    const count = keys.filter((key) => chosen.has(key)).length;
    const expanded = open.has(group.name);
    return (
      <div key={group.name} className="border-b border-divider last:border-b-0">
        <div className="flex items-center gap-2.5 px-3 py-2">
          <Tick checked={keys.length > 0 && count === keys.length} some={count > 0} disabled={!keys.length} onChange={() => flip(keys, count !== keys.length)} label={`Include ${group.name}`} />
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => setOpen((now) => (now.has(group.name) ? new Set([...now].filter((one) => one !== group.name)) : new Set(now).add(group.name)))}
            className="flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-14 text-foreground"
          >
            <span className="flex min-w-0 flex-col">
              <span className={`truncate ${seen && !group.entries.some((entry) => seen.has(entry.index)) ? "text-foreground-muted" : ""}`}>{shownName}</span>
              {group.component ? <span className="truncate text-11 text-foreground-subtle">{group.component}</span> : null}
            </span>
            <span className="flex shrink-0 items-center gap-1 text-11 text-foreground-subtle">
              {count} of {keys.length}
              <ChevronDownIcon className={`size-3.5 transition-transform duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${expanded ? "rotate-180" : ""}`} />
            </span>
          </button>
        </div>
        {expanded ? (
          <ul className="flex flex-col pb-1">
            {group.entries.map((entry) => (
              <li key={entry.key} className={`flex items-center gap-2.5 py-1 pl-9 pr-3 ${(seen && !seen.has(entry.index)) || unavailable?.has(entry.key) ? "opacity-60" : ""}`}>
                <Tick checked={chosen.has(entry.key)} some={false} disabled={unavailable?.has(entry.key)} onChange={() => flip([entry.key], !chosen.has(entry.key))} label={`Include ${entry.key}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-11 text-foreground-subtle">{entry.key}</span>
                  <span className="block truncate text-14 text-foreground-muted">{entry.value}</span>
                </span>
                {unavailable?.has(entry.key) ? <span className="shrink-0 text-11 text-foreground-subtle">{unavailableNote}</span> : seen && !seen.has(entry.index) ? <span className="shrink-0 text-11 text-foreground-subtle">Not on the page</span> : null}
              </li>
            ))}
          </ul>
        ) : null}
      </div>
    );
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-eyebrow">
          {heading}{sections ? ` · ${chosen.size} of ${total}` : ""}
        </p>
        <div className="flex gap-1">
          <IconButton
            variant="ghost"
            size="sm"
            disabled={!sections || !seen}
            title={seen ? undefined : "The page can't say which lines it shows: start the prototype's dev server, with the newest studio-copy.ts."}
            onClick={() => onChange(new Set(onPageKeys))}
          >
            On the page
          </IconButton>
          <IconButton variant="ghost" size="sm" disabled={!sections || !seen} title="Add the lines this page shows to the ones chosen: for putting several variations in one document." onClick={() => flip(onPageKeys, true)}>
            Add the page
          </IconButton>
          <IconButton variant="ghost" size="sm" disabled={!sections} onClick={() => flip(everyEntry.map((entry) => entry.key), true)}>
            All
          </IconButton>
          <IconButton variant="ghost" size="sm" disabled={!sections} onClick={() => onChange(new Set())}>
            None
          </IconButton>
        </div>
      </div>
      <div className="-mx-1 flex max-h-72 flex-col overflow-y-auto rounded-[var(--r-control)] border border-border [scrollbar-width:thin]">
        {sections === null && !problem ? <p className="pulse-soft px-3 py-2 text-14 text-foreground-muted">Reading the copy…</p> : null}
        {problem ? <p className="px-3 py-2 text-14 text-destructive">{problem}</p> : null}
        {sections && variants.length > 1
          ? variants.map((variant) => {
              // A variant of one section has nothing to group: its heading would only say what the section does.
              if (variant.groups.length === 1) return renderGroup(variant.groups[0], variant.groups[0].name);
              const keys = free(variant.groups.flatMap((group) => group.entries.map((entry) => entry.key)));
              const count = keys.filter((key) => chosen.has(key)).length;
              return (
                <div key={variant.id}>
                  <div className="sticky top-0 z-[1] flex items-center gap-2.5 border-b border-divider bg-surface-elevated px-3 py-2">
                    <Tick checked={keys.length > 0 && count === keys.length} some={count > 0} disabled={!keys.length} onChange={() => flip(keys, count !== keys.length)} label={`Include the ${variant.label.toLowerCase()}`} />
                    <span className="flex-1 text-eyebrow">{variant.label}</span>
                    <span className="text-11 text-foreground-subtle">
                      {count} of {keys.length}
                    </span>
                  </div>
                  {variant.groups.map((group) => renderGroup(group, group.name.startsWith(`${variant.label} `) ? group.name.slice(variant.label.length + 1).replace(/^./, (c) => c.toUpperCase()) : group.name))}
                </div>
              );
            })
          : ordered?.map((group) => renderGroup(group, group.name))}
      </div>
    </div>
  );
}
