"use client";

import { Switch } from "@/components/ui/switch";
import dynamic from "next/dynamic";
import { createContext, useContext, useState, type ReactNode } from "react";

import { Composer } from "@/components/prototype/comment-parts";

import { CloseIcon, LinkIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/dialog-form";
import { Stamp } from "@/components/ui/stamp";
import { languageName } from "@/lib/languages";
import { Toggle } from "@/components/ui/toggle";
import { drafted, keyOf, newContentId, ownOption, ownText, type ContentLine, type ContentOp, type Where } from "@/lib/content";

import type { Comment } from "@/lib/comments";
import type { Person } from "@/lib/registry/types";

import type { LanguageColumn, SharedCopy } from "./shared-copy";
import { DocLanguageColumns } from "./doc-language-columns";
import { PageHeading } from "./page-heading";
import type { DocComments } from "./doc-comments";
import type { CopySection } from "@/lib/registry/content";

/** Which of the panel's two views is open: the version's words as a document, or the lines that have been changed (and one line at a time). */
/**
 * The document's editor is big, and most people who open a prototype or a share link never open the document: it is
 * downloaded the first time the document is shown, with the page's quiet placeholder in its place until then.
 */
const CopyDoc = dynamic(() => import("./copy-doc").then((module) => module.CopyDoc), {
  ssr: false,
  loading: () => <span role="status" aria-label="Opening the document" className="pulse-soft block h-64 w-full rounded-[var(--r-lg)] bg-surface-hover" />,
});

export type ContentView = "doc" | "lines";
const NO_DOC: SharedCopy = { status: "none", sections: [], news: null, markSeen: () => {} };

/** The way to leave a comment on a line of the copy document, by its number: comments are the document's, and what a person says about a line goes there. Null where there is no document. */
const LineCommentContext = createContext<{ add: (line: number, text: string) => Promise<boolean>; on: (line: number) => Comment[] } | null>(null);

/** What has been said about a line as a whole (left from here), oldest first: so a comment that was posted is there to be seen. */
function LineComments({ line }: { line: number | null }) {
  const comment = useContext(LineCommentContext);
  const said = line === null ? [] : (comment?.on(line) ?? []);
  if (!said.length) return null;
  return (
    <ul className="flex flex-col gap-2">
      {said.map((one) => (
        <li key={one.id} className="flex flex-col gap-0.5">
          <p className="text-12 text-foreground-subtle">
            {one.author.name} · <Stamp iso={one.at} relative />
          </p>
          <p className="whitespace-pre-wrap text-14 text-foreground">{one.text}</p>
        </li>
      ))}
    </ul>
  );
}

/** What changed in the copy since this person last marked it as seen. */
function WhatsNew({ news, onSeen }: { news: NonNullable<SharedCopy["news"]>; onSeen: () => void }) {
  const said = [news.added ? `${news.added} new ${news.added === 1 ? "line" : "lines"}` : "", news.changed ? `${news.changed} changed` : ""].filter(Boolean).join(" · ");
  return (
    <div role="status" className="mx-auto flex w-full max-w-[var(--doc-max-width)] items-center justify-between gap-3 rounded-[var(--r-lg)] border border-[var(--shell-border)] py-2 pl-4 pr-2 text-14 text-foreground">
      <span>{said} since {news.since.replace("-", ".")}</span>
      <Button variant="secondary" onClick={onSeen}>Mark as seen</Button>
    </div>
  );
}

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
  languages = [],
  onReveal,
  onShowSection,
  language = "en",
  onShareDoc,
  docComments,
  sectionLink,
  readOnly = false,
  asked,
  intro,
  columns,
  columnToggles,
  onSection,
  people,
  updatedAt,
}: {
  /** What sits between the heading and the document: what the prototype is, and what can be changed in it. */
  intro?: ReactNode;
  /** A copywriter's link: the document lists only the lines asked for, with what was said when they were asked. */
  asked?: { message: string };
  /** Languages shown as columns beside English's in the document, and the menu to turn each on or off. */
  columns?: readonly LanguageColumn[];
  columnToggles?: { id: string; name: string; on: boolean; onToggle: () => void }[];
  /** A section's own buttons, to show it in the prototype or on the canvas. */
  onSection?: (action: "prototype" | "canvas", section: CopySection) => void;
  /** Who worked on the prototype and when it last changed: under the headline, as the share view's details have them. */
  people?: Person[];
  updatedAt?: string;
  /** The document is only read and commented on: no way to close it, and nothing in it is typed into. */
  readOnly?: boolean;
  sectionLink?: (section: CopySection) => string | null;
  /** Comments on the document's lines: what there is, and how to add one. */
  docComments?: DocComments;
  /** Copies a link to the document on its own, for somebody to read. */
  onShareDoc?: () => void;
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
  /** A request for translations: the languages to write in, besides English. They are chosen between here, and the words written go to the one shown. */
  languages?: string[];
  /** A line chosen in the list of changes (or let go of: null): the prototype is scrolled to it, as the document does for the line its cursor is in. */
  onReveal?: (line: number | null) => void;
  /** Shows a section of the page: every line in it, scrolled to and outlined whole for a moment. */
  onShowSection?: (lines: number[]) => void;
  /** The language shown: in a request for translations, the document is written in it. */
  language?: string;
}) {
  const line = selected ? lines.find((one) => keyOf(one) === keyOf(selected)) : undefined;
  const waiting = drafted(lines, by).length;
  const changed = lines.filter((one) => ownText(one, by) !== null || one.notes.some((note) => note.by === by));
  const doc = view === "doc" && copy.status !== "none" && copy.status !== "idle";

  const commentOnLine = docComments
    ? {
        add: (index: number, text: string) => docComments.onAdd(text, { screen: docComments.screen, selector: `line:${docComments.keyAt(index) ?? index}`, x: 0, y: 0, fx: 0, fy: 0 }),
        on: (index: number) =>
          docComments.list
            .filter((one) => one.anchor.screen === docComments.screen && one.anchor.selector === `line:${docComments.keyAt(index) ?? index}` && !one.anchor.text && !one.resolvedAt)
            .sort((a, b) => a.at.localeCompare(b.at)),
      }
    : null;
  // The document's languages, then its close button, at the end of the heading's row: it is put away from there, as a panel is.
  const corner =
    doc && onView ? (
      <>
        {columnToggles && columns ? <DocLanguageColumns languages={columnToggles} /> : null}
        {onShareDoc ? (
          <IconButton label="Copy link" tooltipAlign="end" onClick={onShareDoc}>
            <LinkIcon />
          </IconButton>
        ) : null}
        <IconButton label="Close" tooltipAlign="end" onClick={() => onView("lines")}>
          <CloseIcon />
        </IconButton>
      </>
    ) : undefined;

  return (
    <LineCommentContext value={commentOnLine}>
      <div className="relative flex flex-col gap-6">
        {people && updatedAt ? (
          <PageHeading
            className="mx-auto w-full max-w-[var(--doc-max-width)]"
            name={title}
            versionLabel={versionLabel}
            people={people}
            updatedAt={updatedAt}
            corner={corner}
          />
        ) : (
          <div className={`flex gap-3 ${corner ? "items-center" : "items-baseline justify-between"}`}>
            <h1 className="min-w-0 text-24 font-medium tracking-[var(--tracking-tight)] text-foreground">{title}</h1>
            <span className="shrink-0 text-14 text-foreground-subtle">{versionLabel}</span>
            {corner ? <span className="ml-auto flex shrink-0 items-center gap-2">{corner}</span> : null}
          </div>
        )}
        {asked?.message && doc && copy.status === "ready" ? (
          <p className="mx-auto w-full max-w-[var(--doc-max-width)] whitespace-pre-line text-14 text-foreground-muted">{asked.message}</p>
        ) : null}

        {intro && !doc ? <div className="flex w-full flex-col gap-6">{intro}</div> : null}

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
          <Switch label="Highlight changes" on={!!marks} onChange={onMarks} />
        </label>
        ) : null}
          </>
        )}

        {error || docComments?.error ? (
          <p role="alert" className="text-12 text-destructive">
            {error || docComments?.error}
          </p>
        ) : null}

        {doc && copy.news ? <WhatsNew news={copy.news} onSeen={copy.markSeen} /> : null}

        {doc ? (
          copy.status === "ready" ? (
            columns ? (
              // A table that is wider than the panel scrolls with it.
              <div className={copy.refreshing ? "pulse-soft" : undefined}>
                <div className="[container-type:inline-size]">
                  <div className="mx-auto w-full" style={{ maxWidth: `calc(var(--doc-max-width) + ${10 * columns.length}rem)`, minWidth: `calc(var(--doc-max-width) + ${10 * columns.length}rem)` }}>
                    <CopyDoc key={language} readOnly={readOnly} columns={columns} onSection={onSection} comments={docComments ?? null} sectionLink={sectionLink} language={languages.length && language !== "en" ? languageName(language) : null} sections={copy.sections} lines={lines} by={by} focus={readOnly ? null : (selected?.line ?? null)} onFocusLine={onFocusLine ?? (() => undefined)} onText={onText ?? (() => undefined)} onLive={onLive ?? (() => undefined)} />
                  </div>
                </div>
              </div>
            ) : (
              <div className="mx-auto w-full max-w-[var(--doc-max-width)]"><CopyDoc key={language} readOnly={readOnly} columns={columns} onSection={onSection} comments={docComments ?? null} sectionLink={sectionLink} language={languages.length && language !== "en" ? languageName(language) : null} sections={copy.sections} lines={lines} by={by} focus={readOnly ? null : (selected?.line ?? null)} onFocusLine={onFocusLine ?? (() => undefined)} onText={onText ?? (() => undefined)} onLive={onLive ?? (() => undefined)} /></div>
            )
          ) : (
            <div aria-busy className="flex flex-col gap-2" role="status" aria-label="Loading the words">
              {[0, 1, 2, 3, 4].map((row) => (
                <div key={row} className="h-14 animate-pulse rounded-[var(--r-control)] bg-surface-hover" />
              ))}
            </div>
          )
        ) : onView ? (
          readOnly ? null : (
            <>
              {asked && copy.status === "loading" ? (
                <div aria-busy role="status" aria-label="Loading the sections" className="flex flex-col gap-3">
                  <div className="h-4 w-32 animate-pulse rounded-[var(--r-control)] bg-surface-hover" />
                  {[0, 1, 2].map((row) => (
                    <div key={row} className="h-10 animate-pulse rounded-[var(--r-control)] bg-surface-hover" />
                  ))}
                </div>
              ) : null}
              {asked && copy.status === "ready" ? <AskedSections sections={copy.sections} lines={lines} by={by} message={asked.message} onShowSection={onShowSection} /> : null}
              <ChangeList lines={changed} line={line} selected={selected} by={by} onChange={onChange} onSelect={onSelect} onReveal={onReveal} />
            </>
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
                        <span className="line-clamp-3 text-14 text-foreground">{now ?? "Comment only"}</span>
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
    </LineCommentContext>
  );
}

/**
 * The writer's changes, one row each: the words they wrote (no need to see the words they replaced). Choosing a row opens it, animated, to what can be added to it,
 * an alternative or a note, and scrolls the prototype to the line; tapping the words in an open row turns them into a field to change them there.
 */
/** The sections a copywriter was asked for, each with how much of it they have written; tapping one takes the prototype to its first line. */
function AskedSections({ sections, lines, by, message, onShowSection }: { sections: CopySection[]; lines: ContentLine[]; by: string; message: string; onShowSection?: (lines: number[]) => void }) {
  return (
    <div className="flex flex-col gap-3">
      {message ? <p className="whitespace-pre-line text-14 text-foreground-muted">{message}</p> : null}
      <h2 className="text-12 font-medium text-foreground-muted">Sections to write</h2>
      <ul className="flex flex-col divide-y divide-border rounded-[var(--r-control)] border border-border">
        {sections.map((section) => {
          const written = section.entries.filter((entry) => lines.some((one) => one.line === entry.index && ownText(one, by) !== null)).length;
          return (
            <li key={section.name}>
              <button type="button" onClick={() => onShowSection?.(section.entries.map((entry) => entry.index))} className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-14 text-foreground hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                <span className="min-w-0 truncate">{section.name}</span>
                <span className="shrink-0 text-12 tabular-nums text-foreground-subtle">
                  {written} of {section.entries.length}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function ChangeList({ lines, line, selected, by, onChange, onSelect, onReveal }: { lines: ContentLine[]; line: ContentLine | undefined; selected: Where | null; by: string; onChange: (op: ContentOp) => void; onSelect: (where: Where | null) => void; onReveal?: (line: number | null) => void }) {
  // The line chosen in the design that has nothing written yet is a row too, so it has somewhere to open.
  const pending = selected && !lines.some((one) => keyOf(one) === keyOf(selected)) ? ({ line: selected.line, selector: selected.selector, node: selected.node, was: selected.was, options: [], notes: [], ...(line ?? {}) } as ContentLine) : null;
  const rows = pending ? [pending, ...lines] : lines;
  if (!rows.length) return <p className="text-12 text-foreground-muted">Click any text in the design and type the new copy.</p>;
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-12 font-medium text-foreground-muted">Your changes{lines.length ? ` · ${lines.length}` : ""}</h2>
      <ul className="flex flex-col divide-y divide-border overflow-hidden rounded-[var(--r-control)] border border-border">
        {rows.map((one) => {
          const key = keyOf(one);
          const open = !!selected && keyOf(selected) === key;
          const where: Where = { line: one.line, selector: one.selector, node: one.node, was: one.was };
          return <ChangeRow key={key} line={one} open={open} by={by} onChange={onChange} onToggle={() => (onSelect(open ? null : where), onReveal?.(open ? null : one.line))} where={where} />;
        })}
      </ul>
    </div>
  );
}

function ChangeRow({ line, open, by, where, onChange, onToggle }: { line: ContentLine; open: boolean; by: string; where: Where; onChange: (op: ContentOp) => void; onToggle: () => void }) {
  const mine = line.options.filter((option) => option.by === by);
  const shown = ownOption(line, by);
  const others = mine.filter((option) => option !== shown);
  const [fresh, setFresh] = useState<string | null>(null);
  const [noting, setNoting] = useState(false);
  const comment = useContext(LineCommentContext);
  const addAlternative = () => {
    const id = newContentId();
    setFresh(id);
    onChange({ kind: "suggest", ...where, id, text: "" });
  };
  const save = (option: { id: string; text: string }) => (text: string) => option.text !== text && onChange({ kind: "suggest", ...where, id: option.id, option: option.id, text });
  return (
    <li>
      <div onClick={onToggle} className={`cursor-pointer flex flex-col gap-1 px-3 py-2.5 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${open ? "bg-surface-hover" : ""}`}>
        {/* The words as they were, above the new ones: clamped while the row is closed, whole once it is open. */}
        <span className={`whitespace-pre-wrap text-12 text-foreground-subtle ${open ? "" : "line-clamp-2"}`}>{line.was}</span>
        {shown ? (
          // Open, the words are a field when tapped; closed, a tap on them opens the row.
          <EditableText value={shown.text} editable={open} onCommit={save(shown)} />
        ) : (
          <button type="button" aria-expanded={open} className="text-left text-14 text-foreground-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
            {line.notes.length ? "Comment only" : "No new copy yet"}
          </button>
        )}
      </div>
      <div inert={!open} className={`grid transition-[grid-template-rows] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none ${open ? "grid-rows-[1fr]" : "grid-rows-[0fr]"}`}>
        <div className="min-h-0 overflow-hidden">
          <div className={`flex flex-col gap-3 bg-surface-hover px-3 pb-3 transition-opacity duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none ${open ? "opacity-100" : "opacity-0"}`}>
            {others.length || line.notes.length ? (
              <ul className="flex flex-col gap-3">
                {others.map((option) => (
                  <li key={option.id} className="flex items-start gap-2">
                    <button type="button" role="radio" aria-checked={false} aria-label="Show in the design" onClick={() => onChange({ kind: "show", ...where, option: option.id })} className="mt-1.5 grid size-4 shrink-0 place-items-center rounded-full border border-border-strong focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]" />
                    <div className="min-w-0 flex-1">
                      <EditableText value={option.text} editable autoFocus={option.id === fresh} onCommit={save(option)} placeholder="Write an alternative" />
                    </div>
                    <button type="button" aria-label="Remove alternative" onClick={() => onChange({ kind: "remove", ...where, option: option.id })} className="grid size-6 shrink-0 place-items-center rounded-[var(--r-control)] text-foreground-subtle hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                      <span aria-hidden>×</span>
                    </button>
                  </li>
                ))}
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
                      <button type="button" aria-label="Delete note" onClick={() => onChange({ kind: "unnote", ...where, note: note.id })} className="grid size-6 shrink-0 place-items-center rounded-[var(--r-control)] text-foreground-subtle hover:bg-surface hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                        <span aria-hidden>×</span>
                      </button>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            <LineComments line={where.line} />
            {noting && comment ? (
              <Composer onCancel={() => setNoting(false)} onPost={(text) => { void comment.add(where.line!, text); setNoting(false); }} />
            ) : (
              <div className="flex gap-2">
                {shown ? <Button onClick={addAlternative}>+ Alternative</Button> : null}
                {comment && where.line !== null ? <Button onClick={() => setNoting(true)}>+ Comment</Button> : null}
              </div>
            )}
          </div>
        </div>
      </div>
    </li>
  );
}

/** Words shown as text. Where they can be changed (`editable`), a tap turns them into a field, kept when it is let go of; otherwise a tap goes to the row around them, which opens. */
function EditableText({ value, editable, onCommit, placeholder = "Write the new copy", autoFocus = false }: { value: string; editable: boolean; onCommit: (text: string) => void; placeholder?: string; autoFocus?: boolean }) {
  const [editing, setEditing] = useState(autoFocus);
  const [text, setText] = useState(value);
  if (editing && editable) {
    return (
      <textarea
        value={text}
        rows={2}
        maxLength={2000}
        autoFocus
        placeholder={placeholder}
        onChange={(event) => setText(event.target.value)}
        onClick={(event) => event.stopPropagation()}
        onBlur={() => {
          setEditing(false);
          onCommit(text);
        }}
        className={`${fieldClass} !rounded-[var(--r-control)] resize-none`}
      />
    );
  }
  return (
    <button
      type="button"
      onClick={(event) => {
        if (!editable) return;
        event.stopPropagation();
        setText(value);
        setEditing(true);
      }}
      // Open, the words are drawn as a field, so it is plain they can be changed; closed, they are only words.
      className={`w-full whitespace-pre-wrap text-left text-14 text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${editable ? "rounded-[var(--r-control)] border border-border bg-surface px-3 py-2 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:border-border-strong" : ""}`}
    >
      {value || <span className="text-foreground-muted">{placeholder}</span>}
    </button>
  );
}

function LineEditor({ where, line, by, onChange }: { where: Where; line: ContentLine | undefined; by: string; onChange: (op: ContentOp) => void }) {
  // Only what this person wrote: what others suggest is looked at by whoever reviews it.
  const options = line?.options.filter((option) => option.by === by) ?? [];
  const shown = line ? ownOption(line, by) : null;
  // The one just made, to put the cursor in.
  const [fresh, setFresh] = useState<string | null>(null);
  const [noting, setNoting] = useState(false);
  const comment = useContext(LineCommentContext);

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
        <LineComments line={where.line} />
        {noting && comment ? (
          <Composer onCancel={() => setNoting(false)} onPost={(text) => { void comment.add(where.line!, text); setNoting(false); }} />
        ) : comment && where.line !== null ? (
          <div>
            <Button onClick={() => setNoting(true)}>+ Add comment</Button>
          </div>
        ) : null}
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
