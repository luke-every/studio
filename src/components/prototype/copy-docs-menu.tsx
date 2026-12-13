"use client";

import { useCallback, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { canHover, MotionPopover } from "@/components/motion";
import {
  CheckIcon,
  CloseIcon,
  CopyIcon,
  DocumentIcon,
  ExternalIcon,
  CogIcon,
  ImageIcon,
  ImportIcon,
  LinkIcon,
  ListIcon,
  PencilIcon,
  PlusIcon,
  UploadIcon,
} from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { ConfirmPopover } from "@/components/ui/confirm-popover";
import { DialogForm, fieldClass } from "@/components/ui/dialog-form";
import { menuItem } from "@/components/ui/menu-item";
import { CopyDocDialog } from "./copy-doc-dialog";
import { DocLinesDialog } from "./doc-lines-dialog";
import { CopyUpdateDialog } from "./copy-update-dialog";
import { CopyImportDialog } from "./copy-import-dialog";
import {
  clearCopyDocsTask,
  copyDocLink,
  deleteCopyDoc,
  dismissCopyDocDelete,
  forgetCopyDoc,
  linkCopyDoc,
  retryCopyDocDelete,
  saveCopyOrder,
  previewClaudeUpdate,
  readCopyDocs,
} from "@/lib/registry/actions";
import type { CopyDocs, CopyKind, DocChange } from "@/lib/registry/copy-docs";
import { LOCAL_STUDIO } from "@/lib/local-mode";

// What each prototype's menu showed last, so it opens with that and only changes if something has: no waiting on a read each time it is opened.
const lastDocs = new Map<string, CopyDocs>();
const lastDocHref = new Map<string, string>();

const row = `${menuItem} text-foreground`;
const note = "px-2.5 py-1.5 text-14";
const NAMES: Record<CopyKind, string> = {
  claude: "Claude copy doc",
  notion: "Notion copy doc",
};
/** What a document is called in its row: the row says what it is, and the dialogs what is being done to it. */
const SHORT: Record<CopyKind, string> = {
  claude: "Claude doc",
  notion: "Notion page",
};

type Props = {
  slug: string;
  name: string;
  githubUrl?: string;
  notionUrl?: string;
  /** On the canvas it is drawn as the buttons beside it are: ghost, with its label below. */
  variant?: "ghost";
  /** Opens the export of the prototype's images, a row at the foot of the menu. */
  onExport?: () => void;
  /** Content mode (writing the copy in the design): its row, with how many submitted changes wait to be looked at. */
  content?: { on: boolean; waiting: number; /** Not given on the live version, which has no Content mode: the doc there is the latest pushed version's. */ onToggle?: () => void; /** The pushed version the suggestions are for, and who is looking after the copy: what taking them is recorded against. */ version: string; by: string; /** What to call the version beside the doc, when not its number (the live one). */ label?: string };
  /**
   * On the live version: reads the copy lines its page shows, in order, from the prototype as it is drawn now (Map copy order, as a push
   * does for a version). Null when the page can't be read.
   */
  readOrder?: () => Promise<number[] | null>;
};

/** Only where documents can be made (on this machine, in development): there it is always in the bar, from the first paint; elsewhere it isn't built in. */
export function CopyDocsMenu(props: Props) {
  if (!LOCAL_STUDIO) return null;
  return <Menu {...props} />;
}

/**
 * The prototype's copy documents, beside the canvas button: a Claude doc and a Notion copy, each made, linked (one made already, somewhere),
 * opened and taken away on its own, and the links the prototype has (its design, its source, its write-up).
 */
function Menu({ slug, name, githubUrl, notionUrl, variant, onExport, content, readOrder }: Props) {
  const [docs, setDocs] = useState<CopyDocs | null>(() => lastDocs.get(slug) ?? null);
  const [here, setHere] = useState(true);
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<{
    kind: CopyKind;
    mode: "create" | "link";
  } | null>(null);
  const [address, setAddress] = useState("");
  const [asking, setAsking] = useState<CopyKind | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  // Which address was just copied: its icon says so for a moment.
  const [copied, setCopied] = useState<CopyKind | null>(null);
  const [importing, setImporting] = useState(false);
  // Map copy order: working, then what it found (how many lines are now in page order).
  const [mapping, setMapping] = useState<"busy" | number | null>(null);
  const mapOrder = async () => {
    setProblem(null);
    setMapping("busy");
    const lines = await readOrder?.();
    if (!lines) {
      setMapping(null);
      return setProblem("The prototype's page couldn't be read. Wait for it to finish loading, then try again.");
    }
    const result = await saveCopyOrder(slug, lines);
    if (result.ok) return setMapping(result.value.lines);
    setMapping(null);
    setProblem(result.error);
  };
  // Which lines the copy document shows.
  const [choosing, setChoosing] = useState(false);
  // Opened now, in the tap; sent to the page if its link isn't known yet.
  const openDoc = () => {
    const page = window.open(docHref ?? "", "_blank");
    if (docHref || !content) return;
    void copyDocLink(slug, content.version).then((result) => {
      if (result.ok && page) page.location.href = result.value;
      else page?.close();
    });
  };
  // The words writers handed in, looked at straight away rather than after choosing where to take copy from.
  const [reviewing, setReviewing] = useState(false);
  // The Claude doc's lines that no longer say what the prototype says, read each time the menu is opened; and the dialog that brings them up to date.
  const [outdated, setOutdated] = useState<{
    changed: DocChange[];
    removed: { key: string; was: string }[];
  }>({ changed: [], removed: [] });
  const [updating, setUpdating] = useState(false);

  // The copy document on its own page, for the pushed version: opened from the top of the menu.
  const [docHref, setDocHref] = useState<string | null>(() => lastDocHref.get(`${slug}`) ?? null);
  const docVersion = content?.version;
  useEffect(() => {
    if (!docVersion) return undefined;
    let stale = false;
    void copyDocLink(slug, docVersion).then((result) => {
      if (stale || !result.ok) return;
      lastDocHref.set(slug, result.value);
      setDocHref(result.value);
    });
    return () => {
      stale = true;
    };
  }, [slug, docVersion]);

  const load = useCallback(async () => {
    const result = await readCopyDocs(slug);
    if (result.ok) {
      lastDocs.set(slug, result.value);
      setDocs(result.value);
    }
    else setHere(false);
  }, [slug]);

  // Read when it is shown, and often while something is being made or deleted.
  const busy = Object.values(docs?.tasks ?? {}).some(
    (task) => task?.state === "running",
  );
  // A delete in the background has nothing to show while it goes, but is watched for failing.
  const deleting = Object.values(docs?.pendingDeletes ?? {}).some(
    (pending) => pending && !pending.error,
  );
  useEffect(() => {
    const first = window.setTimeout(() => void load(), 0);
    const timer =
      busy || deleting
        ? window.setInterval(() => document.hidden || void load(), 2000)
        : undefined;
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [load, busy, deleting]);

  // Each document's row is there from the start, as it is when there is none; when the read says otherwise it comes in with a blur, as a step does. What a row showed is settled
  // once the menu is shut, so one that changes while it is open keeps coming in until then, and the state it opened with (or the last read) does not animate.
  const stateOf = (list: CopyDocs | null | undefined, kind: CopyKind) => (list?.tasks?.[kind]?.state === "running" ? "working" : list?.[kind] ? "doc" : "none");
  const [shown, setShown] = useState<Partial<Record<CopyKind, string>>>(() => {
    const before = lastDocs.get(slug);
    return { claude: stateOf(before, "claude"), notion: stateOf(before, "notion") };
  });
  const nowClaude = stateOf(docs, "claude");
  const nowNotion = stateOf(docs, "notion");
  useEffect(() => {
    if (open) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- remembers what has been shown
    setShown({ claude: nowClaude, notion: nowNotion });
  }, [open, nowClaude, nowNotion]);

  const snapshotted = docs?.claude?.snapshot;
  const madeHere = !!docs?.claude && !docs.claude.linked;
  useEffect(() => {
    if (!open || !madeHere) return;
    let stale = false;
    void previewClaudeUpdate(slug).then((result) => {
      if (!stale && result.ok)
        setOutdated({
          changed: result.value.changed,
          removed: result.value.removed,
        });
    });
    return () => {
      stale = true;
    };
  }, [open, slug, snapshotted, madeHere]);

  // A read that fails (not on this machine) takes it away; until the first read is back it is there, saying so.
  if (!here) return null;

  const act = async (
    work: () => Promise<{ ok: true } | { ok: false; error: string }>,
  ) => {
    setProblem(null);
    const result = await work();
    if (!result.ok) setProblem(result.error);
    void load();
  };
  const ask = (kind: CopyKind, mode: "create" | "link") => {
    setAddress(kind === "notion" && mode === "create" ? (notionUrl ?? "") : "");
    setOpen(false);
    setDialog({ kind, mode });
  };

  /**
   * One of the two documents, as one row that is whichever of these it is: empty (its two ways to get one, make it or link one made already),
   * being made or deleted, or there (open it, or take it away); with what went wrong, if something did, under it.
   */
  const section = (kind: CopyKind): ReactNode => {
    const task = docs?.tasks?.[kind];
    const doc = docs?.[kind];
    const working = task?.state === "running";
    const label = SHORT[kind];
    return (
      <div key={`${kind}:${stateOf(docs, kind)}`} className={`flex flex-col ${shown[kind] !== stateOf(docs, kind) ? "[--step-shift:0px] [animation:step-in_var(--step-duration)_var(--curve-standard)_both]" : ""}`}>
        {working ? (
          <p
            role="status"
            className={`pulse-soft flex items-center gap-2.5 ${note} text-foreground-muted`}
          >
            <DocumentIcon />
            {task.step}…
          </p>
        ) : doc ? (
          <div className="flex items-center gap-1">
            <a
              href={doc.url}
              target="_blank"
              rel="noreferrer"
              role="menuitem"
              className={`${row} flex-1`}
            >
              <DocumentIcon />
              <span className="truncate">{label}</span>
            </a>
            {kind === "claude" && !doc.linked ? (
              <IconButton
                variant="ghost"
                size="sm"
                label={
                  outdated.changed.length
                    ? `Push ${outdated.changed.length} changed ${outdated.changed.length === 1 ? "line" : "lines"} to the doc`
                    : "Push changed copy to the doc"
                }
                onClick={() => {
                  setOpen(false);
                  setUpdating(true);
                }}
              >
                <UploadIcon className="size-3.5" />
                {outdated.changed.length ? (
                  <span className="text-11 tabular-nums">
                    {outdated.changed.length}
                  </span>
                ) : null}
              </IconButton>
            ) : null}
            <IconButton
              variant="ghost"
              size="sm"
              label={copied === kind ? "Copied" : `Copy ${label} link`}
              onClick={() => {
                void navigator.clipboard.writeText(doc.url).then(() => {
                  setCopied(kind);
                  window.setTimeout(
                    () => setCopied((now) => (now === kind ? null : now)),
                    1500,
                  );
                });
              }}
            >
              {copied === kind ? (
                <CheckIcon className="size-3.5" />
              ) : (
                <CopyIcon className="size-3.5" />
              )}
            </IconButton>
            <ConfirmPopover
              open={asking === kind}
              onClose={() => setAsking(null)}
              message={
                doc.linked
                  ? "Are you sure you want to take this off the list? The document itself isn't touched."
                  : kind === "claude"
                    ? "Are you sure you want to delete this Claude doc? It is deleted there too."
                    : "Are you sure you want to remove the copy from the Notion page? The rest of the page stays."
              }
              confirmLabel={
                doc.linked || kind === "notion" ? "Remove" : "Delete"
              }
              tone="destructive"
              onConfirm={() => {
                // Gone from the list at once: it is deleted behind the scenes, and offered back only if that fails.
                setDocs((now) => {
                  if (!now) return now;
                  const next = { ...now };
                  delete next[kind];
                  return next;
                });
                void act(() => deleteCopyDoc(slug, kind));
              }}
              trigger={
                <IconButton
                  variant="ghost"
                  size="sm"
                  label={doc.linked ? `Unlink ${label}` : `Remove ${label}`}
                  onClick={() =>
                    setAsking((now) => (now === kind ? null : kind))
                  }
                >
                  <CloseIcon className="size-3.5" />
                </IconButton>
              }
            />
          </div>
        ) : (
          <div className="flex items-center gap-1">
            <p
              className={`flex min-w-0 flex-1 items-center gap-2.5 ${note} text-foreground-muted`}
            >
              <DocumentIcon />
              <span className="truncate">{label}</span>
            </p>
            <IconButton
              variant="ghost"
              size="sm"
              label={`Create ${label}`}
              onClick={() => ask(kind, "create")}
            >
              <PlusIcon className="size-3.5" />
            </IconButton>
            <IconButton
              variant="ghost"
              size="sm"
              label={`Link a ${label}`}
              onClick={() => ask(kind, "link")}
            >
              <LinkIcon className="size-3.5" />
            </IconButton>
          </div>
        )}

        {docs?.pendingDeletes?.[kind]?.error ? (
          <div className="flex flex-col gap-2 px-2.5 py-1.5">
            <p role="alert" className="text-14 text-destructive">
              The {label} couldn&rsquo;t be deleted, so it is still there.
            </p>
            <div className="flex flex-wrap gap-2">
              <IconButton
                size="sm"
                href={docs.pendingDeletes[kind]!.doc.url}
                external
              >
                Open it
              </IconButton>
              <IconButton
                size="sm"
                onClick={() => void act(() => retryCopyDocDelete(slug, kind))}
              >
                Try again
              </IconButton>
              <IconButton
                size="sm"
                variant="ghost"
                onClick={() => void act(() => dismissCopyDocDelete(slug, kind))}
              >
                Dismiss
              </IconButton>
            </div>
          </div>
        ) : null}

        {task?.state === "failed" ? (
          <div className="flex flex-col gap-2 px-2.5 py-1.5">
            <p role="alert" className="text-14 text-destructive">
              {task.error ?? "It didn't finish."}
            </p>
            <div className="flex gap-2">
              <IconButton
                size="sm"
                onClick={() => void act(() => clearCopyDocsTask(slug, kind))}
              >
                Dismiss
              </IconButton>
              {task.kind === "delete" ? (
                <IconButton
                  size="sm"
                  onClick={() => void act(() => forgetCopyDoc(slug, kind))}
                >
                  Take off the list
                </IconButton>
              ) : null}
            </div>
          </div>
        ) : null}
      </div>
    );
  };

  return (
    <>
      <MotionPopover
        open={open}
        onClose={() => setOpen(false)}
        onOpen={() => setOpen(true)}
        align="start"
        // Not clipped to the menu: an icon's label (what it does, on hover) hangs below and beside it, past the menu's edge.
        className="w-64 !overflow-visible"
        trigger={
          <IconButton
            label="Docs"
            variant={variant}
            tooltip={false}
            loading={busy}
            aria-haspopup="menu"
            aria-expanded={open}
            onClick={() => setOpen((now) => canHover() || !now)}
          >
            <DocumentIcon />
          </IconButton>
        }
      >
        <div role="menu" aria-label="Docs" className="flex flex-col">
          {problem ? (
            <p role="alert" className={`${note} text-destructive`}>
              {problem}
            </p>
          ) : null}
          {content ? (
            <div className="flex items-center gap-1">
              <button type="button" role="menuitem" className={`${row} flex-1`} onClick={openDoc}>
                <DocumentIcon />
                <span className="truncate">Copy doc</span>
                {content.onToggle ? null : <span className="ml-auto shrink-0 text-12 text-foreground-subtle">{content.label ?? content.version}</span>}
              </button>
              <IconButton
                variant="ghost"
                size="sm"
                label="Choose the lines in the doc"
                aria-haspopup="dialog"
                onClick={() => {
                  setOpen(false);
                  setChoosing(true);
                }}
              >
                <CogIcon className="size-4" />
              </IconButton>
              <IconButton
                variant="ghost"
                size="sm"
                label="Open the copy doc"
                onClick={openDoc}
              >
                <ExternalIcon className="size-4" />
              </IconButton>
            </div>
          ) : null}
          <div className="mt-1 flex flex-col border-t border-divider pt-1">
            <p className={`${note} text-eyebrow`}>Copy</p>
            {content?.onToggle ? (
              <button
                type="button"
                role="menuitem"
                className={row}
                onClick={() => {
                  setOpen(false);
                  content.onToggle?.();
                }}
              >
                <PencilIcon />
                Content
                <span className="ml-auto text-12 text-foreground-subtle">{content.on ? "On" : ""}</span>
              </button>
            ) : null}
            {content?.waiting ? (
              <button
                type="button"
                role="menuitem"
                aria-haspopup="dialog"
                className={row}
                onClick={() => {
                  setOpen(false);
                  setReviewing(true);
                }}
              >
                <CheckIcon />
                Review suggestions
                <span className="ml-auto text-12 text-foreground-subtle">{content.waiting}</span>
              </button>
            ) : null}
            {readOrder ? (
              // Stays open while it works, and says what it found.
              <button type="button" role="menuitem" className={row} disabled={mapping === "busy"} onClick={() => void mapOrder()}>
                <ListIcon />
                Map copy order
                <span className="ml-auto text-12 text-foreground-subtle">
                  {mapping === "busy" ? "Reading the page…" : typeof mapping === "number" ? `${mapping} lines in order` : ""}
                </span>
              </button>
            ) : null}
            {section("claude")}
            {section("notion")}
            <button
              type="button"
              role="menuitem"
              className={row}
              onClick={() => {
                setOpen(false);
                setImporting(true);
              }}
            >
              <ImportIcon />
              Update copy
            </button>
          </div>
          {githubUrl || onExport ? (
            <div className="mt-1 flex flex-col border-t border-divider pt-1">
              {githubUrl ? (
                <a
                  href={githubUrl}
                  target="_blank"
                  rel="noreferrer"
                  role="menuitem"
                  className={row}
                >
                  GitHub source
                  <ExternalIcon className="ml-auto text-foreground-subtle" />
                </a>
              ) : null}
              {onExport ? (
                <button
                  type="button"
                  role="menuitem"
                  aria-haspopup="dialog"
                  className={row}
                  onClick={() => {
                    setOpen(false);
                    onExport();
                  }}
                >
                  <ImageIcon />
                  Export images
                </button>
              ) : null}
            </div>
          ) : null}
        </div>
      </MotionPopover>

      {/* On the page itself, not in the bar: a dialog is as large as the window, and the bar's own animation would hold it inside the bar. */}
      {/* On the page itself, not in the bar: a dialog is as large as the window, and the bar's own animation would hold it inside the bar. */}
      {choosing && content ? createPortal(<DocLinesDialog slug={slug} version={content.version} name={name} onClose={() => setChoosing(false)} />, document.body) : null}
      {dialog?.mode === "create"
        ? createPortal(
            <CopyDocDialog
              slug={slug}
              name={name}
              kind={dialog.kind}
              address={address}
              onClose={() => setDialog(null)}
              onDone={() => void load()}
            />,
            document.body,
          )
        : null}
      {dialog?.mode === "link"
        ? createPortal(
            <DialogForm
              title={`Link ${NAMES[dialog.kind]}`}
              submitLabel="Link"
              busyLabel="Linking…"
              onClose={() => setDialog(null)}
              onSubmit={async () => {
                const result = await linkCopyDoc(
                  slug,
                  name,
                  dialog.kind,
                  address,
                );
                if (!result.ok) return result.error;
                void load();
              }}
            >
              <input
                type="url"
                inputMode="url"
                value={address}
                onChange={(event) => setAddress(event.target.value)}
                placeholder={
                  dialog.kind === "notion"
                    ? "Notion page address"
                    : "Claude doc address"
                }
                aria-label={
                  dialog.kind === "notion"
                    ? "Notion page address"
                    : "Claude doc address"
                }
                autoFocus
                className={fieldClass}
              />
            </DialogForm>,
            document.body,
          )
        : null}
      {importing ? (
        <CopyImportDialog slug={slug} canPull={!!docs?.claude} suggestions={content ? { version: content.version, waiting: content.waiting, by: content.by } : undefined} onClose={() => setImporting(false)} />
      ) : null}
      {reviewing && content ? (
        <CopyImportDialog slug={slug} canPull={false} start="suggestions" suggestions={{ version: content.version, waiting: content.waiting, by: content.by }} onClose={() => setReviewing(false)} />
      ) : null}
      {updating
        ? createPortal(
            <CopyUpdateDialog
              slug={slug}
              onClose={() => setUpdating(false)}
              onDone={() => void load()}
            />,
            document.body,
          )
        : null}
    </>
  );
}
