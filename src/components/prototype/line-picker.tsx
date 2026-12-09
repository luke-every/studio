"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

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
export const inPageOrder = (
  sections: PickerSections,
  seen: ReadonlySet<number> | null,
) => (seen ? sectionsInOrder(sections, keysOnPage(sections, seen)) : sections);

/** The chosen keys in the order the chooser lists them, which is the order a document or a copywriter's page keeps them in. */
export const chosenInOrder = (
  sections: PickerSections | null,
  seen: ReadonlySet<number> | null,
  chosen: ReadonlySet<string>,
) =>
  sections
    ? inPageOrder(sections, seen)
        .flatMap((group) => group.entries.map((entry) => entry.key))
        .filter((key) => chosen.has(key))
    : [...chosen];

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
export function startingChoice(
  sections: PickerSections,
  saved: string[] | null | undefined,
  seen: number[] | null,
) {
  const entries = sections.flatMap((group) => group.entries);
  const kept = saved?.filter((key) =>
    entries.some((entry) => entry.key === key),
  );
  const onPage = seen
    ? entries
        .filter((entry) => seen.includes(entry.index))
        .map((entry) => entry.key)
    : [];
  return new Set(
    kept?.length
      ? kept
      : onPage.length
        ? onPage
        : entries.map((entry) => entry.key),
  );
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
  fill = false,
}: {
  /** Lines that can't be chosen (they have nowhere to go), shown with `unavailableNote` and left out of every tick. */
  unavailable?: ReadonlySet<string>;
  unavailableNote?: string;
  /** In a step that is as tall as the window: the list takes the room left in it and scrolls there, rather than at a fixed height. */
  fill?: boolean;
  sections: PickerSections | null;
  chosen: ReadonlySet<string>;
  onChange: (next: ReadonlySet<string>) => void;
  seen: ReadonlySet<number> | null;
  problem: string | null;
}) {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const ordered = sections && inPageOrder(sections, seen);

  const free = (keys: string[]) => keys.filter((key) => !unavailable?.has(key));
  const everyEntry = (sections?.flatMap((group) => group.entries) ?? []).filter(
    (entry) => !unavailable?.has(entry.key),
  );
  const flip = (keys: string[], on: boolean) => {
    const next = new Set(chosen);
    for (const key of keys) on ? next.add(key) : next.delete(key);
    onChange(next);
  };

  // A copy file with more than one page in it (a product page and a landing page) keeps each as a top-level group; its sections are shown under it.
  const pages = (() => {
    const found = new Map<
      string,
      { id: string; label: string; groups: PickerSections }
    >();
    for (const group of ordered ?? []) {
      const id = group.component
        ? group.name
        : (group.entries[0]?.key.split(".")[0] ?? "");
      const label = id
        .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
        .toLowerCase()
        .replace(/^./, (c) => c.toUpperCase());
      (
        found.get(id) ?? found.set(id, { id, label, groups: [] }).get(id)!
      ).groups.push(group);
    }
    return [...found.values()];
  })();

  const counted = (keys: string[]) =>
    keys.filter((key) => chosen.has(key)).length;
  const toggle = (name: string) =>
    setOpen((now) =>
      now.has(name)
        ? new Set([...now].filter((one) => one !== name))
        : new Set(now).add(name),
    );

  // A section: a row of its own, its lines folded beneath it on a sunken ground, so a line never reads as a section.
  const renderGroup = (group: PickerSections[number], shownName: string) => {
    const keys = free(group.entries.map((entry) => entry.key));
    const count = counted(keys);
    const expanded = open.has(group.name);
    const offPage =
      seen && !group.entries.some((entry) => seen.has(entry.index));
    return (
      <div
        key={group.name}
        className="border-t border-divider first:border-t-0"
      >
        <div className="flex items-center gap-3 px-3 py-2.5">
          <Tick
            checked={keys.length > 0 && count === keys.length}
            some={count > 0}
            disabled={!keys.length}
            onChange={() => flip(keys, count !== keys.length)}
            label={`Include ${group.name}`}
          />
          <button
            type="button"
            aria-expanded={expanded}
            onClick={() => toggle(group.name)}
            className="flex min-w-0 flex-1 items-center justify-between gap-3 text-left"
          >
            <span className="flex min-w-0 flex-col">
              <span
                className={`truncate text-14 ${offPage ? "text-foreground-muted" : "text-foreground"}`}
              >
                {shownName}
              </span>
              {group.component ? (
                <span className="truncate text-11 text-foreground-subtle">
                  {group.component}
                </span>
              ) : null}
            </span>
            <span className="flex shrink-0 items-center gap-2 text-11 tabular-nums text-foreground-subtle">
              {count === keys.length
                ? keys.length
                : `${count} of ${keys.length}`}
              <ChevronDownIcon
                className={`size-3.5 transition-transform duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${expanded ? "rotate-180" : ""}`}
              />
            </span>
          </button>
        </div>
        {expanded ? (
          <ul className="flex flex-col gap-1 border-t border-divider bg-surface-inset py-2">
            {group.entries.map((entry) => {
              const off =
                (seen && !seen.has(entry.index)) || unavailable?.has(entry.key);
              return (
                <li key={entry.key}>
                  <label
                    className={`flex items-start gap-3 py-1 pl-10 pr-3 ${off ? "opacity-60" : ""}`}
                  >
                    <span className="pt-0.5">
                      <Tick
                        checked={chosen.has(entry.key)}
                        some={false}
                        disabled={unavailable?.has(entry.key)}
                        onChange={() =>
                          flip([entry.key], !chosen.has(entry.key))
                        }
                        label={`Include ${entry.key}`}
                      />
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-2 text-14 text-foreground">
                        {entry.value || (
                          <span className="text-foreground-subtle">Empty</span>
                        )}
                      </span>
                      <span className="block truncate text-11 text-foreground-subtle">
                        {entry.what || entry.key}
                      </span>
                    </span>
                    {unavailable?.has(entry.key) ? (
                      <span className="shrink-0 pt-0.5 text-11 text-foreground-subtle">
                        {unavailableNote}
                      </span>
                    ) : seen && !seen.has(entry.index) ? (
                      <span className="shrink-0 pt-0.5 text-11 text-foreground-subtle">
                        Not on the page
                      </span>
                    ) : null}
                  </label>
                </li>
              );
            })}
          </ul>
        ) : null}
      </div>
    );
  };

  // A page: its own card, headed by its name on a sunken band, so where one page ends and the next begins is plain.
  const card = (key: string, header: ReactNode, body: ReactNode) => (
    <section
      key={key}
      className="shrink-0 overflow-hidden rounded-[var(--r-md)] border border-border bg-surface"
    >
      {header}
      {body}
    </section>
  );

  return (
    <div className={`flex flex-col gap-3 ${fill ? "min-h-0 flex-1" : ""}`}>
      <div className="flex justify-end gap-1">
          <IconButton
            variant="ghost"
            size="sm"
            disabled={!sections}
            onClick={() =>
              flip(
                everyEntry.map((entry) => entry.key),
                true,
              )
            }
          >
            All
          </IconButton>
          <IconButton
            variant="ghost"
            size="sm"
            disabled={!sections}
            onClick={() => onChange(new Set())}
          >
            None
          </IconButton>
      </div>
      {sections === null && !problem ? (
        <p className="pulse-soft text-14 text-foreground-muted">
          Reading the copy…
        </p>
      ) : null}
      {problem ? <p className="text-14 text-destructive">{problem}</p> : null}
      {/* Its own scroll: the step around it, or a dialog that does not scroll its body. */}
      <div className={`-mx-1 flex flex-col gap-3 overflow-y-auto px-1 [scrollbar-width:thin] ${fill ? "min-h-0 flex-1" : "max-h-96"}`}>
        {sections && pages.length > 1
          ? pages.map((page) => {
              // A page of one section has nothing to group: its heading would only say what the section does.
              if (page.groups.length === 1)
                return card(
                  page.id,
                  null,
                  renderGroup(page.groups[0], page.groups[0].name),
                );
              const keys = free(
                page.groups.flatMap((group) =>
                  group.entries.map((entry) => entry.key),
                ),
              );
              const count = counted(keys);
              return card(
                page.id,
                <div className="flex items-center gap-3 border-b border-border bg-surface-inset px-3 py-2.5">
                  <Tick
                    checked={keys.length > 0 && count === keys.length}
                    some={count > 0}
                    disabled={!keys.length}
                    onChange={() => flip(keys, count !== keys.length)}
                    label={`Include the ${page.label.toLowerCase()}`}
                  />
                  <span className="min-w-0 flex-1 truncate text-14 font-medium text-foreground">
                    {page.label}
                  </span>
                  <span className="shrink-0 text-11 tabular-nums text-foreground-subtle">
                    {page.groups.length} sections · {count} of {keys.length}{" "}
                    lines
                  </span>
                </div>,
                page.groups.map((group) =>
                  renderGroup(
                    group,
                    group.name.startsWith(`${page.label} `)
                      ? group.name
                          .slice(page.label.length + 1)
                          .replace(/^./, (c) => c.toUpperCase())
                      : group.name,
                  ),
                ),
              );
            })
          : sections && ordered?.length
            ? card(
                "all",
                null,
                ordered.map((group) => renderGroup(group, group.name)),
              )
            : null}
      </div>
    </div>
  );
}
