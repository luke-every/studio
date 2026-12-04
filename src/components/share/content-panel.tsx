"use client";

import { useState } from "react";

import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/dialog-form";
import { Stamp } from "@/components/ui/stamp";
import { Toggle } from "@/components/ui/toggle";
import { drafted, keyOf, newContentId, ownOption, ownText, type ContentLine, type ContentOp, type Where } from "@/lib/content";

import { CopyDoc, type SharedCopy } from "./copy-doc";

/** Which of the panel's two views is open: the version's words as a document, or the lines that have been changed (and one line at a time). */
export type ContentView = "doc" | "lines";
const NO_DOC: SharedCopy = { status: "none", sections: [] };

/**
 * The side column in Content mode: what the words say now, what has been suggested for them, and a way to add another way of saying
 * them or a note. Nothing here changes the version: it is all kept beside it (see `src/lib/content.ts`).
 */
export function ContentPanel({
  title,
  versionLabel,
  lines,
  selected,
  by,
  picking,
  onPicking,
  show,
  onShow,
  marks,
  onMarks,
  onChange,
  onSelect,
  error,
  view = "lines",
  onView,
  copy = NO_DOC,
  onFocusLine,
  onText,
  onLive,
}: {
  title: string;
  versionLabel: string;
  lines: ContentLine[];
  /** The words chosen in the design; null when none are. */
  selected: Where | null;
  by: string;
  /** What a click does, chosen here: left out where the page offers that choice itself (a share link, in the bar above the prototype). */
  picking?: boolean;
  onPicking?: (on: boolean) => void;
  /** Whether the design shows this person's version or the original. */
  show: boolean;
  onShow: (on: boolean) => void;
  /** Whether the changed lines are marked in the design. */
  marks?: boolean;
  onMarks?: (on: boolean) => void;
  onChange: (op: ContentOp) => void;
  onSelect: (where: Where | null) => void;
  error: string | null;
  /** The document is for whoever is writing (a share link); the studio's own view of a version lists the lines changed and leaves these out. */
  view?: ContentView;
  onView?: (view: ContentView) => void;
  /** The version's words, for the document; a version that has none is only shown the lines view. */
  copy?: SharedCopy;
  /** The line the document's cursor moves into. */
  onFocusLine?: (line: number | null) => void;
  /** Words typed into a line of the document. */
  onText?: (line: number, was: string, text: string) => void;
  /** The words in the cell being typed in, as typed. */
  onLive?: (words: { line: number; was: string; text: string } | null) => void;
}) {
  const line = selected ? lines.find((one) => keyOf(one) === keyOf(selected)) : undefined;
  const waiting = drafted(lines, by).length;
  const changed = lines.filter((one) => ownText(one, by) !== null || one.notes.some((note) => note.by === by));
  const doc = view === "doc" && copy.status !== "none" && copy.status !== "idle";

  return (
    <div className="flex flex-col gap-6">
      <div className="flex items-baseline justify-between gap-3">
        <h1 className="min-w-0 text-24 font-medium tracking-[var(--tracking-tight)] text-foreground">{title}</h1>
        <span className="shrink-0 text-14 text-foreground-subtle">{versionLabel}</span>
      </div>

      {/* The choice between the words as they were and as this person has written them (their changed words are marked while After is shown), and the document: one row. */}
      {onView && (doc || !selected) ? (
        <div className="flex items-center justify-between gap-3">
          <Toggle
            label="Version shown"
            value={show ? "after" : "before"}
            onChange={(next) => onShow(next === "after")}
            options={[
              { id: "before", label: "Before", showLabel: true },
              { id: "after", label: "After", showLabel: true },
            ]}
          />
          {/* Writing is in the design, with this panel showing what a line was; the document is the same words all at once, in a wider panel. */}
          {copy.status !== "none" ? <Button onClick={() => onView(doc ? "lines" : "doc")}>{doc ? "Close doc" : "Open doc"}</Button> : null}
        </div>
      ) : null}

      {onPicking ? (
        <Toggle
          label="What a click does"
          value={picking ? "text" : "use"}
          onChange={(next) => onPicking(next === "text")}
          options={[
            { id: "text", label: "Edit text", showLabel: true },
            { id: "use", label: "Use prototype", showLabel: true },
          ]}
        />
      ) : null}

      {/* The studio's own view of a version keeps its two controls. */}
      {onView ? null : (
        <>
      <Toggle
        label="Version shown"
        value={show ? "mine" : "original"}
        onChange={(next) => onShow(next === "mine")}
        options={[
          { id: "mine", label: "My version", showLabel: true },
          { id: "original", label: "Original", showLabel: true },
        ]}
      />

      {onMarks ? (
      <label className="flex items-center justify-between gap-3 text-14 text-foreground">
        <span>Highlight changes</span>
        <button type="button" role="switch" aria-checked={!!marks} onClick={() => onMarks(!marks)} className={`flex h-6 w-10 shrink-0 items-center rounded-[var(--r-full)] p-0.5 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${marks ? "justify-end bg-[var(--content)]" : "justify-start bg-tile"}`}>
          <span className="size-5 rounded-[var(--r-full)] bg-surface" />
        </button>
      </label>
      ) : null}
        </>
      )}

      {error ? (
        <p role="alert" className="text-12 text-destructive">
          {error}
        </p>
      ) : null}

      {doc ? (
        copy.status === "ready" ? (
          <CopyDoc sections={copy.sections} lines={lines} by={by} focus={selected?.line ?? null} onFocusLine={onFocusLine ?? (() => undefined)} onText={onText ?? (() => undefined)} onLive={onLive ?? (() => undefined)} />
        ) : (
          <div aria-busy className="flex flex-col gap-2" role="status" aria-label="Loading the words">
            {[0, 1, 2, 3, 4].map((row) => (
              <div key={row} className="h-14 animate-pulse rounded-[var(--r-control)] bg-surface-hover" />
            ))}
          </div>
        )
      ) : selected ? (
        <>
          {onView ? null : (
            <div>
              <Button onClick={() => onSelect(null)}>All changes</Button>
            </div>
          )}
          {/* Keyed by the line, so each line's drafts start from what is kept. */}
          <LineEditor key={keyOf(selected)} where={selected} line={line} by={by} onChange={onChange} />
        </>
      ) : (
        <div className="flex flex-col gap-3">
          <h2 className="text-12 font-medium text-foreground-muted">Your changes{changed.length ? ` · ${changed.length}` : ""}</h2>
          {changed.length ? (
            <ul className="flex flex-col divide-y divide-border rounded-[var(--r-control)] border border-border">
              {changed.map((one) => {
                const now = ownText(one, by);
                const sent = one.options.every((option) => option.by !== by || option.sent) && one.notes.every((note) => note.by !== by || note.sent);
                return (
                  <li key={keyOf(one)}>
                    <button type="button" onClick={() => onSelect({ line: one.line, selector: one.selector, node: one.node, was: one.was })} className="flex w-full flex-col gap-1 px-3 py-2.5 text-left hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                      <span className="line-clamp-2 text-12 text-foreground-subtle line-through">{one.was}</span>
                      <span className="line-clamp-3 text-14 text-foreground">{now ?? "Note only"}</span>
                      <span className="text-12 text-foreground-subtle">{sent ? "Submitted" : "Draft"}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-12 text-foreground-muted">Click any text in the design and type the new copy.</p>
          )}
        </div>
      )}

      {/* A writer submits from the bar above the prototype. */}
      {onView ? null : (
        <>
      {/* Stays in reach however far down the document is. */}
      <div className="flex flex-col gap-2 lg:sticky lg:bottom-0 lg:-mx-8 lg:bg-tile lg:px-8 lg:py-4">
        <Button variant="primary" className="w-full" disabled={!waiting} onClick={() => onChange({ kind: "submit" })}>
          {waiting ? `Submit ${waiting} ${waiting === 1 ? "change" : "changes"}` : changed.length ? "All submitted" : "Submit"}
        </Button>
      </div>
        </>
      )}
    </div>
  );
}

function LineEditor({ where, line, by, onChange }: { where: Where; line: ContentLine | undefined; by: string; onChange: (op: ContentOp) => void }) {
  // Only what this person wrote: what others suggest is looked at by whoever reviews it.
  const options = line?.options.filter((option) => option.by === by) ?? [];
  const shown = line ? ownOption(line, by) : null;
  // The one just made, to put the cursor in.
  const [fresh, setFresh] = useState<string | null>(null);
  const [noting, setNoting] = useState(false);

  const add = () => {
    const id = newContentId();
    setFresh(id);
    onChange({ kind: "suggest", ...where, id, text: "" });
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-1.5">
        <h2 className="text-12 font-medium text-foreground-muted">Current</h2>
        <Current text={line?.was ?? where.was} />
      </div>

      <div className="flex flex-col gap-3">
        <h2 className="text-12 font-medium text-foreground-muted">{options.length > 1 ? "New copy options" : "New copy"}</h2>
        {options.length ? (
          <ul className="flex flex-col gap-3">
            {options.map((option) => (
              <li key={option.id} className="flex items-start gap-2">
                {options.length > 1 ? (
                  <button
                    type="button"
                    role="radio"
                    aria-checked={option === shown}
                    aria-label="Show in the design"
                    onClick={() => onChange({ kind: "show", ...where, option: option.id })}
                    className="mt-2.5 grid size-4 shrink-0 place-items-center rounded-full border border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                  >
                    {option === shown ? <span className="size-2 rounded-full bg-accent" /> : null}
                  </button>
                ) : null}
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <Draft key={option.text} value={option.text} autoFocus={option.id === fresh} onCommit={(text) => option.text !== text && onChange({ kind: "suggest", ...where, id: option.id, option: option.id, text })} placeholder="Write an alternative" onRemove={() => onChange({ kind: "remove", ...where, option: option.id })} />
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <Draft value="" autoFocus={false} onCommit={(text) => text.trim() && onChange({ kind: "suggest", ...where, id: newContentId(), text })} placeholder="Write the new copy" />
        )}
        {options.length ? (
          <div>
            <Button onClick={add}>+ Add alternative</Button>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        {line?.notes.length ? (
          <ul className="flex flex-col gap-3">
            {line.notes.map((note) => (
              <li key={note.id} className="flex items-start gap-2">
                <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                  <p className="text-12 text-foreground-subtle">
                    {note.by === by ? "" : `${note.by} · `}
                    {note.question ? "Question · " : ""}
                    <Stamp iso={note.at} relative />
                  </p>
                  <p className="whitespace-pre-wrap text-14 text-foreground">{note.text}</p>
                </div>
                {note.by === by ? (
                  <button type="button" aria-label="Delete note" onClick={() => onChange({ kind: "unnote", ...where, note: note.id })} className="grid size-6 shrink-0 place-items-center rounded-[var(--r-control)] text-foreground-subtle hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                    <span aria-hidden>×</span>
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        ) : null}
        {noting ? (
          <NoteComposer
            onCancel={() => setNoting(false)}
            onAdd={(text, question) => {
              onChange({ kind: "note", ...where, id: newContentId(), text, question });
              setNoting(false);
            }}
          />
        ) : (
          <div>
            <Button onClick={() => setNoting(true)}>+ Add note</Button>
          </div>
        )}
      </div>
    </div>
  );
}

/** The line's words as they were: plain text on a faint fill, so it can't be taken for a field; as tall as the words need, up to 10rem, and scrolls after that. */
function Current({ text }: { text: string }) {
  return <p className="max-h-40 overflow-y-auto whitespace-pre-wrap rounded-[var(--r-control)] bg-surface-hover px-3 py-2.5 text-14 text-foreground-muted">{text}</p>;
}

/** Words typed here are kept when the box is let go of, not on every key. */
function Draft({ value, onCommit, placeholder, autoFocus, onRemove }: { value: string; onCommit: (text: string) => void; placeholder: string; autoFocus: boolean; onRemove?: () => void }) {
  const [text, setText] = useState(value);
  return (
    <div className="relative">
      <textarea
        value={text}
        rows={2}
        maxLength={2000}
        autoFocus={autoFocus}
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
        onBlur={() => onCommit(text)}
        className={`${fieldClass} !rounded-[var(--r-control)] resize-none ${onRemove ? "pr-10" : ""}`}
      />
      {onRemove ? (
        <button type="button" aria-label="Remove" onClick={onRemove} className="absolute right-1.5 top-1.5 grid size-6 place-items-center rounded-[var(--r-control)] text-foreground-subtle hover:bg-surface-hover hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
          <span aria-hidden>×</span>
        </button>
      ) : null}
    </div>
  );
}

function NoteComposer({ onAdd, onCancel }: { onAdd: (text: string, question: boolean) => void; onCancel: () => void }) {
  const [text, setText] = useState("");
  const [question, setQuestion] = useState(false);
  return (
    <div className="flex flex-col gap-2">
      <Toggle
        label="Kind of note"
        value={question ? "question" : "note"}
        onChange={(next) => setQuestion(next === "question")}
        options={[
          { id: "note", label: "Note", showLabel: true },
          { id: "question", label: "Question", showLabel: true },
        ]}
      />
      <textarea value={text} rows={3} maxLength={2000} autoFocus placeholder={question ? "Ask a question" : "Add a note"} onChange={(event) => setText(event.target.value)} className={`${fieldClass} resize-none`} />
      <div className="flex gap-2">
        <Button variant="primary" disabled={!text.trim()} onClick={() => onAdd(text.trim(), question)}>
          Add
        </Button>
        <Button onClick={onCancel}>Cancel</Button>
      </div>
    </div>
  );
}
