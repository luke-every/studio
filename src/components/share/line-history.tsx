"use client";

import { useEffect, useRef, useState } from "react";

import { Stamp } from "@/components/ui/stamp";
import type { ContentLine } from "@/lib/content";

type Event = { at: string; by?: string; what: string; words?: string };

/** What happened to a line, oldest first: words handed in, notes and questions, and when they were taken into the copy. Drafts are their writer's alone, and aren't here. */
function eventsOf(line: ContentLine | undefined): Event[] {
  if (!line) return [];
  const events: Event[] = [];
  for (const option of line.options) {
    if (option.sent && option.text.trim()) events.push({ at: option.sent, by: option.by, what: "suggested", words: option.text });
    if (option.approved) events.push({ at: option.approved, what: "Taken into the copy", words: option.text });
  }
  for (const note of line.notes) events.push({ at: note.at, by: note.by, what: note.question ? "asked" : "left a note", words: note.text });
  return events.sort((a, b) => a.at.localeCompare(b.at));
}

/**
 * A line's name in the document's first column. A line with a history shows it on hover, focus or a tap: who suggested what and when, the notes
 * left on it, and when words were taken in. One without is only its name.
 */
export function LineHistory({ name, line }: { name: string; line: ContentLine | undefined }) {
  const events = eventsOf(line);
  const label = useRef<HTMLButtonElement>(null);
  const gone = useRef<number | undefined>(undefined);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  useEffect(() => () => window.clearTimeout(gone.current), []);
  if (!events.length) return <span>{name}</span>;

  const open = () => {
    window.clearTimeout(gone.current);
    const box = label.current?.getBoundingClientRect();
    if (box) setAt({ left: Math.min(box.left, window.innerWidth - 304), top: Math.min(box.bottom + 4, window.innerHeight - 280) });
  };
  const closeSoon = () => {
    window.clearTimeout(gone.current);
    gone.current = window.setTimeout(() => setAt(null), 160);
  };

  return (
    <>
      <button
        ref={label}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={!!at}
        onPointerEnter={open}
        onPointerLeave={closeSoon}
        onFocus={open}
        onBlur={closeSoon}
        onClick={() => (at ? setAt(null) : open())}
        onKeyDown={(event) => event.key === "Escape" && setAt(null)}
        className="cursor-default rounded-[var(--r-xs)] text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:text-foreground focus-visible:text-foreground"
      >
        {name}
      </button>
      {at ? (
        <div
          role="dialog"
          aria-label={`History of ${name}`}
          onPointerEnter={() => window.clearTimeout(gone.current)}
          onPointerLeave={closeSoon}
          style={{ left: at.left, top: at.top }}
          className="fixed z-[var(--z-popover)] flex max-h-64 w-72 flex-col gap-3 overflow-y-auto rounded-2xl bg-surface p-3 text-left shadow-[0_0_0_1px_var(--pin-stroke),0_1px_3px_var(--alpha-ink-12),0_6px_16px_var(--alpha-ink-12)] transition-[opacity,translate] duration-[var(--dur-standard)] ease-[var(--curve-standard)] starting:translate-y-1 starting:opacity-0 motion-reduce:transition-none"
        >
          {events.map((event, place) => (
            <div key={place} className="flex flex-col gap-1">
              <p className="flex items-baseline justify-between gap-3 text-12 text-foreground-subtle">
                <span className="truncate">
                  {event.by ? <span className="font-medium text-foreground">{event.by}</span> : null}
                  {event.by ? ` ${event.what}` : event.what}
                </span>
                <span className="shrink-0">
                  <Stamp iso={event.at} relative />
                </span>
              </p>
              {event.words ? <p className="whitespace-pre-wrap text-14 text-foreground">{event.words}</p> : null}
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
