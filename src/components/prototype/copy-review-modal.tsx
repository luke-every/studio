"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import dynamic from "next/dynamic";

import { MotionModal } from "@/components/motion";
import { CheckIcon, CloseIcon, CommentIcon, PencilIcon, SideBySideIcon } from "@/components/shell/nav-icons";
import { Button, controlOn, IconButton } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/dialog-form";
import { Toggle } from "@/components/ui/toggle";
import { Stamp } from "@/components/ui/stamp";
import { keyOf, type ContentLine } from "@/lib/content";
import { syncFrame } from "@/lib/frame-sync";
import { announceCopyChanged } from "@/lib/copy-events";
import { acceptCopy, applyCopyImport, approveSuggestions, commentOnCopy, copyToReview, previewCopyImport, suggestedCopy } from "@/lib/registry/actions";
import { useStudioData } from "@/lib/data/studio-store";
import { useUser } from "@/lib/use-user";
import { useDevice, useFit, useZoom } from "@/lib/use-device";

import { ContentLayer } from "./content-layer";
import { Marked } from "./copy-import-dialog";
import { ViewMenu } from "./view-menu";
import { LOCAL_STUDIO } from "@/lib/local-mode";

const PushDialog = dynamic(() => import("./push-dialog").then((m) => m.PushDialog), { ssr: false });

/** What one writer handed in for one line: the words that are waiting to be looked at, the line's notes, and whether they have been taken already. */
type Item = { key: string; line: ContentLine; optionId: string; text: string; by: string; at: string; taken: boolean; accepted: boolean };

const WRITER = "writer";

/** What a note to the writer is: a comment, a question, or something else suggested in place of what they wrote. */
type Mode = "comment" | "question" | "suggest";

/** The ways to answer one change, wherever it is hovered (in the page or in the list): approve it, talk about it, or suggest something else. */
function ReviewActions({ origin, ticked, canTake, onTick, onDiscuss, onSuggest }: { /** Where the dropdown grows from (a transform-origin). */ origin: string; ticked: boolean; canTake: boolean; onTick: () => void; onDiscuss: () => void; onSuggest: () => void }) {
  return (
    <div className={`popover-in flex items-center rounded-[var(--r-popover)] border border-border bg-surface-elevated p-1 shadow-[var(--elev-floating)] ${origin}`}>
      {canTake ? (
        <IconButton size="sm" variant="ghost" tooltip={false} label={ticked ? "Approved" : "Approve"} aria-pressed={ticked} className={ticked ? controlOn : undefined} onClick={onTick}>
          <CheckIcon />
        </IconButton>
      ) : null}
      <IconButton size="sm" variant="ghost" tooltip={false} label="Comment or ask" onClick={onDiscuss}>
        <CommentIcon />
      </IconButton>
      <IconButton size="sm" variant="ghost" tooltip={false} label="Suggest something else" onClick={onSuggest}>
        <PencilIcon />
      </IconButton>
    </div>
  );
}

/** The page in the language being reviewed (English is the page as it is). */
const inLanguage = (url: string, language: string) => {
  if (language === "en") return url;
  const at = new URL(url, window.location.origin);
  at.searchParams.set("lang", language);
  return url.startsWith("http") ? at.toString() : `${at.pathname}${at.search}${at.hash}`;
};

/**
 * Reviewing the copy writers handed in, in context: the version's prototype with each changed line's new words drawn in it, and beside it the list of
 * what changed, as the prototype marks it (the new words marked against the old). Opening a line takes the prototype to it; a tick takes it into
 * the prototype's words, a comment goes to the writer on the line. Applying what is ticked writes the copy file, which only the dev machine can.
 */
export function CopyReviewModal({ slug, version, languages = [], onClose }: { slug: string; version: string; /** A request for translations: the languages it asked for. The words handed in are read, discussed and taken one language at a time. */ languages?: string[]; onClose: () => void }) {
  const [language, setLanguage] = useState(languages[0] ?? "en");
  const { name: me } = useUser();
  const { prototypes } = useStudioData();
  const url = prototypes.find((one) => one.slug === slug)?.versions.find((one) => one.version === version)?.url;
  const [lines, setLines] = useState<ContentLine[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  // What has been ticked or unticked since it was last saved; a line decided on before starts ticked.
  const [changed, setChanged] = useState<ReadonlyMap<string, boolean>>(new Map());
  const [commenting, setCommenting] = useState("");
  const [applying, setApplying] = useState(false);
  const [applied, setApplied] = useState<{ count: number; local: boolean } | null>(null);
  const [pushing, setPushing] = useState(false);
  // Where each waiting suggestion goes in the copy file: known only on the dev machine, which is also the only place it can be applied.
  const [keys, setKeys] = useState<Record<string, { key: string; current: string; next: string }> | null>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  // The page as it is, beside the page with the new words: what is being decided is the difference. The two scroll and are used together.
  const [split, setSplit] = useState(true);
  const current = useRef<HTMLIFrameElement>(null);
  const [arrived, setArrived] = useState(0);
  // How the page is previewed: the same device, size and fit as anywhere else, and drawn to fit what room there is for one page or for two.
  const [device, chooseDevice] = useDevice();
  const [zoom, chooseZoom] = useZoom();
  const [fit, chooseFit] = useFit();
  const area = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState<{ width: number; height: number } | null>(null);
  useEffect(() => {
    const element = area.current;
    if (!element) return undefined;
    const measure = () => setRoom({ width: element.clientWidth, height: element.clientHeight });
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  const GAP = 160;
  const PAD = 48;
  const CAPTION = 28;
  const scale = room ? (fit ? Math.max(0.1, Math.min((room.width - PAD - (split ? GAP : 0)) / (split ? 2 : 1) / device.width, (room.height - PAD - (split ? CAPTION : 0)) / device.height)) : zoom) : null;
  const [mode, setMode] = useState<Mode>("comment");
  useEffect(() => {
    if (!split) return undefined;
    const off: (() => void)[] = [];
    try {
      if (current.current?.contentDocument && frame.current?.contentDocument) {
        off.push(syncFrame("a", current.current.contentDocument), syncFrame("b", frame.current.contentDocument));
      }
    } catch {
      // A page that can't be looked into can't be kept in step.
    }
    return () => off.forEach((undo) => undo());
  }, [split, arrived, url]);
  const dev = LOCAL_STUDIO;

  const load = useCallback(async () => {
    const found = await copyToReview(slug, version, language);
    if (!found.ok) return setProblem(found.error);
    setLines(found.value);
  }, [slug, version, language]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look, from the store
    void load();
    if (!dev) return;
    void suggestedCopy(slug, version, language).then((found) => {
      if (!found.ok) return;
      setKeys(Object.fromEntries(found.value.rows.flatMap((row) => (found.value.options[row.key] ? [[found.value.options[row.key], { key: row.key, current: row.current, next: row.next }]] : []))));
    });
  }, [slug, version, language, dev, load]);

  // One item per line: the words waiting (or taken), the latest by whoever wrote them.
  const items = useMemo<Item[]>(
    () =>
      (lines ?? []).flatMap((line) => {
        const written = line.options.filter((option) => option.sent && option.text.trim() && option.text.trim() !== line.was.trim());
        const chosen = written.find((option) => option.id === line.shown) ?? written[written.length - 1];
        return chosen ? [{ key: keyOf(line), line, optionId: chosen.id, text: chosen.text, by: chosen.by, at: chosen.sent!, taken: !!chosen.approved, accepted: !!chosen.accepted }] : [];
      }),
    [lines],
  );
  const waiting = items.filter((item) => !item.taken);
  const chosen = items.find((item) => item.key === open) ?? null;

  // The prototype is drawn with every changed line's new words, whoever wrote them, as if by one writer.
  const shown = useMemo<ContentLine[]>(() => items.map((item) => ({ ...item.line, shown: item.optionId, options: [{ id: item.optionId, text: item.text, by: WRITER, at: item.at }] })), [items]);

  const isTicked = (item: Item) => changed.get(item.key) ?? item.accepted;
  const tick = (item: Item) => setChanged((now) => new Map(now).set(item.key, !isTicked(item)));
  const takeable = (item: Item) => !item.taken && !!keys?.[item.optionId];
  const toApply = waiting.filter((item) => isTicked(item) && takeable(item));
  // Deciding, from anywhere: what is ticked and not yet saved as decided on, and what was decided on and is not ticked now.
  const toAccept = waiting.filter((item) => isTicked(item) && !item.accepted);
  const toUndo = waiting.filter((item) => !isTicked(item) && item.accepted);

  // Talking about a change opens it in the list, ready to write: a comment, a question, or the words suggested in their place (starting from what was handed in).
  const discuss = (item: Item, how: Mode) => {
    setOpen(item.key);
    setMode(how);
    setCommenting(how === "suggest" ? item.text : "");
  };
  const selectable = waiting.filter(takeable);
  const allTicked = selectable.length > 0 && selectable.every(isTicked);
  const someTicked = selectable.some(isTicked);
  const tickAll = () => setChanged((now) => new Map([...now, ...selectable.map((item) => [item.key, !allTicked] as const)]));

  const comment = async () => {
    if (!chosen || !me || !commenting.trim()) return;
    const where = { line: chosen.line.line, selector: chosen.line.selector, node: chosen.line.node, was: chosen.line.was };
    const words = mode === "suggest" ? `I'd suggest: \u201c${commenting.trim()}\u201d` : commenting.trim();
    const done = await commentOnCopy(slug, version, where, words, me, chosen.by, language, mode === "question");
    if (!done.ok) return setProblem(done.error);
    setCommenting("");
    await load();
    announceCopyChanged();
  };

  /** Anywhere: saves what is ticked as decided on. On the machine that has the files it goes on to write them in, and then asks about pushing. */
  const approve = async () => {
    if (!me) return;
    setApplying(true);
    setProblem(null);
    const saved = await acceptCopy(slug, version, toAccept.map((item) => item.optionId), me, false, language);
    const undone = toUndo.length ? await acceptCopy(slug, version, toUndo.map((item) => item.optionId), me, true, language) : saved;
    const failed = !saved.ok ? saved : !undone.ok ? undone : null;
    if (failed && !failed.ok) return (setApplying(false), setProblem(failed.error));
    let count = toAccept.length;
    if (keys && toApply.length) {
      const rows = toApply.map((item) => ({ key: keys[item.optionId].key, current: keys[item.optionId].current, next: keys[item.optionId].next, status: "Approved", section: item.by }));
      const found = await previewCopyImport(slug, rows, language);
      if (!found.ok) return (setApplying(false), setProblem(found.error));
      const takes = found.value.items.filter((item) => ["ready", "conflict", "placeholders"].includes(item.kind));
      const done = await applyCopyImport(slug, takes.map((item) => ({ key: item.key, before: item.before, after: item.next })), language);
      if (!done.ok) return (setApplying(false), setProblem(done.error));
      const taken = new Set(done.value.applied);
      const ids = toApply.filter((item) => taken.has(keys[item.optionId].key)).map((item) => item.optionId);
      if (ids.length) await approveSuggestions(slug, version, ids, me, language);
      count = done.value.applied.length;
      setApplied({ count, local: true });
    } else setApplied({ count, local: false });
    setApplying(false);
    setChanged(new Map());
    await load();
    announceCopyChanged();
  };

  return (
    <MotionModal open onClose={onClose} label="Copy handed in" fill>
      <header className="flex h-16 shrink-0 items-center gap-4 border-b border-border px-6">
        <h2 className="min-w-0 flex-1 text-14 font-medium text-foreground">
          {languages.length ? "Translations" : "Copy"} <span className="font-normal text-foreground-muted">· {version}{items.length ? ` · ${waiting.length} to review` : ""}</span>
        </h2>
        {languages.length > 1 ? (
          <div role="radiogroup" aria-label="Language" className="inline-flex items-center gap-0.5 rounded-[var(--r-full)] border border-border p-0.5">
            {languages.map((one) => (
              <button
                key={one}
                type="button"
                role="radio"
                aria-checked={language === one}
                onClick={() => {
                  setLanguage(one);
                  setLines(null);
                  setOpen(null);
                  setChanged(new Map());
                  setKeys(null);
                }}
                className={`inline-flex h-7 min-w-9 items-center justify-center rounded-[var(--r-full)] px-3 text-12 font-medium uppercase transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${language === one ? "bg-surface-hover text-foreground" : "text-foreground-muted hover:text-foreground"}`}
              >
                {one}
              </button>
            ))}
          </div>
        ) : null}
        <IconButton label="Side by side" aria-pressed={split} className={split ? controlOn : undefined} onClick={() => setSplit(!split)}>
          <SideBySideIcon className="size-4" />
        </IconButton>
        <ViewMenu icon device={device} zoom={zoom} fit={fit} fitted={scale} onDevice={chooseDevice} onZoom={chooseZoom} onFit={chooseFit} />
        {toAccept.length || toUndo.length || (keys && toApply.length) ? (
          <Button variant="primary" disabled={applying} onClick={() => void approve()}>
            {applying ? "Saving…" : keys && toApply.length ? `Apply ${toApply.length}` : `Approve ${toAccept.length || toUndo.length}`}
          </Button>
        ) : null}
        <IconButton variant="ghost" label="Close" tooltipAlign="end" onClick={onClose}>
          <CloseIcon />
        </IconButton>
      </header>

      {applied !== null ? (
        <div className="flex items-center justify-between gap-4 border-b border-border px-6 py-3">
          {applied.local ? (
            <>
              <p className="text-14 text-foreground">
                {applied.count} {applied.count === 1 ? "line" : "lines"} applied to the prototype. Push a new version with them?
              </p>
              <div className="flex shrink-0 gap-2">
                <Button onClick={() => setApplied(null)}>Not now</Button>
                <Button variant="primary" onClick={() => setPushing(true)}>
                  Push new version
                </Button>
              </div>
            </>
          ) : (
            <p className="text-14 text-foreground">
              {applied.count} approved. They are applied and pushed from your own machine.
            </p>
          )}
        </div>
      ) : null}
      {problem ? (
        <p role="alert" className="border-b border-border px-6 py-3 text-12 text-destructive">
          {problem}
        </p>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <div className="min-h-0 w-96 shrink-0 overflow-y-auto border-r border-border">
          {lines === null ? (
            problem ? null : <p className="p-6 text-12 text-foreground-muted">Loading</p>
          ) : items.length === 0 ? (
            <p className="p-6 text-12 text-foreground-muted">Nothing has been handed in yet.</p>
          ) : (
            <>
            {selectable.length ? (
              <label className="flex items-center gap-3 border-b border-border px-4 py-3 text-12 text-foreground-muted">
                <input
                  type="checkbox"
                  checked={allTicked}
                  ref={(box) => {
                    if (box) box.indeterminate = someTicked && !allTicked;
                  }}
                  onChange={tickAll}
                  aria-label="Select all"
                  className="size-4 shrink-0 accent-[var(--content)]"
                />
                Select all
              </label>
            ) : null}
            <ul className="flex flex-col divide-y divide-border">
              {items.map((item) => {
                const on = item.key === open;
                return (
                  <li key={item.key} className={`group/item relative ${on ? "bg-surface-hover" : ""}`}>
                    <div className="flex items-start gap-3 px-4 py-3">
                      {takeable(item) ? (
                        <input type="checkbox" checked={isTicked(item)} onChange={() => tick(item)} aria-label="Take this line" className="mt-1 size-4 shrink-0 accent-[var(--content)]" />
                      ) : (
                        <span className="size-4 shrink-0" />
                      )}
                      <button type="button" onClick={() => (setOpen(on ? null : item.key), setCommenting(""))} className="flex min-w-0 flex-1 flex-col gap-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                        <span className="text-14 text-foreground-muted">{item.line.was}</span>
                        <span className="text-14 text-foreground">
                          <Marked text={item.text} against={item.line.was} tone="bg-[var(--content-muted)]" />
                        </span>
                        <span className="text-12 text-foreground-subtle">
                          {item.by} · <Stamp iso={item.at} relative />
                          {item.taken ? " · Taken" : item.accepted ? " · Approved" : ""}
                        </span>
                      </button>
                    </div>
                    {/* On hover or in the keyboard's reach: the ways to answer this change. */}
                    <div className="absolute right-3 top-2 hidden group-focus-within/item:block group-hover/item:block">
                      <ReviewActions origin="origin-top-right" ticked={isTicked(item)} canTake={takeable(item)} onTick={() => tick(item)} onDiscuss={() => discuss(item, "comment")} onSuggest={() => discuss(item, "suggest")} />
                    </div>
                    {on ? (
                      <div className="flex flex-col gap-2 px-4 pb-3 pl-11">
                        {item.line.notes.map((note) => (
                          <p key={note.id} className="text-12 text-foreground-muted">
                            <span className="text-foreground">{note.by}</span> · {note.question ? "Question · " : ""}{note.text}
                          </p>
                        ))}
                        <Toggle
                          label="What to send"
                          value={mode}
                          onChange={(next) => {
                            setMode(next);
                            if (next === "suggest" && !commenting.trim()) setCommenting(item.text);
                          }}
                          options={[
                            { id: "comment", label: "Comment", showLabel: true },
                            { id: "question", label: "Question", showLabel: true },
                            { id: "suggest", label: "Suggest", showLabel: true },
                          ]}
                        />
                        <textarea autoFocus value={commenting} onChange={(event) => setCommenting(event.target.value)} rows={2} maxLength={2000} placeholder={mode === "question" ? "Ask the writer" : mode === "suggest" ? "The words you would use" : "Comment for the writer"} aria-label={mode === "suggest" ? "Suggested words" : "Comment for the writer"} className={`${fieldClass} resize-none`} />
                        <div>
                          <Button disabled={!commenting.trim()} onClick={() => void comment()}>
                            {mode === "question" ? "Ask" : mode === "suggest" ? "Send suggestion" : "Send comment"}
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
            </>
          )}
        </div>

        <div ref={area} className="relative flex min-w-0 flex-1 overflow-auto bg-tile p-6">
          <div className="m-auto flex shrink-0 items-start" style={{ gap: split ? GAP : 0 }}>
          {url && split && scale ? (
            <div className="flex shrink-0 flex-col gap-2" style={{ width: device.width * scale }}>
              <div className="flex h-5 items-center justify-center gap-1 text-12 text-foreground-subtle">
                Current
                <IconButton size="sm" variant="ghost" label="Hide current" onClick={() => setSplit(false)}>
                  <CloseIcon />
                </IconButton>
              </div>
              <div className="relative shrink-0 overflow-hidden rounded-[var(--r-tile)] bg-surface" style={{ width: device.width * scale, height: device.height * scale }}>
                <iframe key={language} ref={current} src={inLanguage(url, language)} onLoad={() => setArrived((count) => count + 1)} title={`Prototype ${version}, as it is`} className="absolute left-0 top-0 border-0" style={{ width: device.width, height: device.height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
              </div>
            </div>
          ) : null}
          {url && scale ? (
            <div className="flex shrink-0 flex-col gap-2" style={{ width: device.width * scale }}>
              {split ? <p className="flex h-5 items-center justify-center text-12 text-foreground-subtle">Proposal</p> : null}
              <div className="relative shrink-0 overflow-hidden rounded-[var(--r-tile)] bg-surface" style={{ width: device.width * scale, height: device.height * scale }}>
                <iframe key={language} ref={frame} src={inLanguage(url, language)} onLoad={() => setArrived((count) => count + 1)} title={`Prototype ${version}`} className="absolute left-0 top-0 border-0" style={{ width: device.width, height: device.height, transform: `scale(${scale})`, transformOrigin: "top left" }} />
                <ContentLayer
                  frame={frame}
                  scale={scale}
                  picking={false}
                  show
                  marks
                  by={WRITER}
                  lines={shown}
                  selected={chosen?.key ?? null}
                  focus={chosen?.line.line ?? null}
                  onSelect={() => undefined}
                  onType={() => undefined}
                  actions={(key) => {
                    const item = items.find((one) => one.key === key);
                    return item ? <ReviewActions origin="origin-top" ticked={isTicked(item)} canTake={takeable(item)} onTick={() => tick(item)} onDiscuss={() => discuss(item, "comment")} onSuggest={() => discuss(item, "suggest")} /> : null;
                  }}
                />
              </div>
            </div>
          ) : null}
          </div>
        </div>
      </div>
      {pushing ? <PushDialog slug={slug} onClose={() => setPushing(false)} /> : null}
    </MotionModal>
  );
}
