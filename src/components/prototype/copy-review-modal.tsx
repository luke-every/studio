"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import dynamic from "next/dynamic";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { Button, IconButton } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/dialog-form";
import { Stamp } from "@/components/ui/stamp";
import { keyOf, type ContentLine } from "@/lib/content";
import { announceCopyChanged } from "@/lib/copy-events";
import { acceptCopy, applyCopyImport, approveSuggestions, commentOnCopy, copyToReview, previewCopyImport, suggestedCopy } from "@/lib/registry/actions";
import { useStudio } from "@/lib/data/studio-store";
import { useUser } from "@/lib/use-user";

import { ContentLayer } from "./content-layer";
import { Marked } from "./copy-import-dialog";

const PushDialog = dynamic(() => import("./push-dialog").then((m) => m.PushDialog), { ssr: false });

/** What one writer handed in for one line: the words that are waiting to be looked at, the line's notes, and whether they have been taken already. */
type Item = { key: string; line: ContentLine; optionId: string; text: string; by: string; at: string; taken: boolean; accepted: boolean };

const WRITER = "writer";

/**
 * Reviewing the copy writers handed in, in context: the version's prototype with each changed line's new words drawn in it, and beside it the list of
 * what changed, as the prototype marks it (the new words marked against the old). Opening a line takes the prototype to it; a tick takes it into
 * the prototype's words, a comment goes to the writer on the line. Applying what is ticked writes the copy file, which only the dev machine can.
 */
export function CopyReviewModal({ slug, version, onClose }: { slug: string; version: string; onClose: () => void }) {
  const { name: me } = useUser();
  const { prototypes } = useStudio();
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
  const dev = process.env.NODE_ENV === "development";

  const load = useCallback(async () => {
    const found = await copyToReview(slug, version);
    if (!found.ok) return setProblem(found.error);
    setLines(found.value);
  }, [slug, version]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the first look, from the store
    void load();
    if (!dev) return;
    void suggestedCopy(slug, version).then((found) => {
      if (!found.ok) return;
      setKeys(Object.fromEntries(found.value.rows.flatMap((row) => (found.value.options[row.key] ? [[found.value.options[row.key], { key: row.key, current: row.current, next: row.next }]] : []))));
    });
  }, [slug, version, dev, load]);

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

  const comment = async () => {
    if (!chosen || !me || !commenting.trim()) return;
    const where = { line: chosen.line.line, selector: chosen.line.selector, node: chosen.line.node, was: chosen.line.was };
    const done = await commentOnCopy(slug, version, where, commenting.trim(), me, chosen.by);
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
    const saved = await acceptCopy(slug, version, toAccept.map((item) => item.optionId), me);
    const undone = toUndo.length ? await acceptCopy(slug, version, toUndo.map((item) => item.optionId), me, true) : saved;
    const failed = !saved.ok ? saved : !undone.ok ? undone : null;
    if (failed && !failed.ok) return (setApplying(false), setProblem(failed.error));
    let count = toAccept.length;
    if (keys && toApply.length) {
      const rows = toApply.map((item) => ({ key: keys[item.optionId].key, current: keys[item.optionId].current, next: keys[item.optionId].next, status: "Approved", section: item.by }));
      const found = await previewCopyImport(slug, rows);
      if (!found.ok) return (setApplying(false), setProblem(found.error));
      const takes = found.value.items.filter((item) => ["ready", "conflict", "placeholders"].includes(item.kind));
      const done = await applyCopyImport(slug, takes.map((item) => ({ key: item.key, before: item.before, after: item.next })));
      if (!done.ok) return (setApplying(false), setProblem(done.error));
      const taken = new Set(done.value.applied);
      const ids = toApply.filter((item) => taken.has(keys[item.optionId].key)).map((item) => item.optionId);
      if (ids.length) await approveSuggestions(slug, version, ids, me);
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
          Copy <span className="font-normal text-foreground-muted">· {version}{items.length ? ` · ${waiting.length} to review` : ""}</span>
        </h2>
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
            <ul className="flex flex-col divide-y divide-border">
              {items.map((item) => {
                const on = item.key === open;
                return (
                  <li key={item.key} className={on ? "bg-surface-hover" : ""}>
                    <div className="flex items-start gap-3 px-4 py-3">
                      {takeable(item) ? (
                        <input type="checkbox" checked={isTicked(item)} onChange={() => tick(item)} aria-label="Take this line" className="mt-1 size-4 shrink-0 accent-[var(--content)]" />
                      ) : (
                        <span className="size-4 shrink-0" />
                      )}
                      <button type="button" onClick={() => (setOpen(on ? null : item.key), setCommenting(""))} className="flex min-w-0 flex-1 flex-col gap-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]">
                        <span className="text-14 text-foreground-muted line-through">{item.line.was}</span>
                        <span className="text-14 text-foreground">
                          <Marked text={item.text} against={item.line.was} tone="bg-[var(--content-muted)]" />
                        </span>
                        <span className="text-12 text-foreground-subtle">
                          {item.by} · <Stamp iso={item.at} relative />
                          {item.taken ? " · Taken" : item.accepted ? " · Approved" : ""}
                        </span>
                      </button>
                    </div>
                    {on ? (
                      <div className="flex flex-col gap-2 px-4 pb-3 pl-11">
                        {item.line.notes.map((note) => (
                          <p key={note.id} className="text-12 text-foreground-muted">
                            <span className="text-foreground">{note.by}</span> · {note.text}
                          </p>
                        ))}
                        <textarea value={commenting} onChange={(event) => setCommenting(event.target.value)} rows={2} maxLength={2000} placeholder="Comment for the writer" aria-label="Comment for the writer" className={`${fieldClass} resize-none`} />
                        <div>
                          <Button disabled={!commenting.trim()} onClick={() => void comment()}>
                            Send comment
                          </Button>
                        </div>
                      </div>
                    ) : null}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="relative flex min-w-0 flex-1 justify-center overflow-auto bg-tile p-6">
          {url ? (
            <div className="relative h-full w-[390px] shrink-0 overflow-hidden rounded-[var(--r-tile)] bg-surface">
              <iframe ref={frame} src={url} title={`Prototype ${version}`} className="size-full border-0" />
              <ContentLayer frame={frame} scale={1} picking={false} show marks by={WRITER} lines={shown} selected={chosen?.key ?? null} focus={chosen?.line.line ?? null} onSelect={() => undefined} onType={() => undefined} />
            </div>
          ) : null}
        </div>
      </div>
      {pushing ? <PushDialog slug={slug} onClose={() => setPushing(false)} /> : null}
    </MotionModal>
  );
}
