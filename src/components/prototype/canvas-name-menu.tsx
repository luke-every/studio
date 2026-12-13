"use client";

import { useEffect, useState } from "react";

import { MotionPopover } from "@/components/motion";
import { ArchiveIcon, CheckIcon, ChevronDownIcon, ExternalIcon, FolderIcon, ImageIcon, PencilIcon, PlayIcon, SendIcon, StopIcon, TrashIcon, UndoIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";
import { useStudioStatus, useStudioActions } from "@/lib/data/studio-store";
import { LOCAL_STUDIO } from "@/lib/local-mode";
import { useScreenKindLabels } from "@/lib/screen-copies";
import type { Prototype, PrototypeVersion } from "@/lib/registry/types";

import { CopyDocs, type DocsProps } from "./copy-docs-menu";
import { ArchiveDialog, DeletePrototypeDialog, DeleteVersionDialog, MoveDialog, ReadyForDevItem, RenameDialog } from "./prototype-menu";
import type { PrototypeServer } from "./use-prototype-server";
import { VersionList } from "./version-menu";

type Dialog = "rename" | "move" | "delete" | "archive" | "delete-prototype";

const item = `${menuItem} text-foreground`;

/**
 * The prototype's name, in the canvas bar and on the prototype's own page, and under it the things a prototype is rarely asked: its versions
 * (a row that opens the list in place of the menu, with a way back), rename, move, delete the version, archive, delete the
 * prototype. The dialogs are the detail page's menu's own.
 */
export function CanvasNameMenu({ prototype, selected, onSelect, variant = "ghost", onCanvas = false, onExport, control, docs }: { /** Whether its dev server is running, and how to start or stop it. */ control: PrototypeServer; /** Export images (on the canvas, on this Mac). */ onExport?: () => void; prototype: Prototype; selected: PrototypeVersion; onSelect: (version: PrototypeVersion) => void; /** The canvas bar's quiet button, or (`secondary`) the outlined one of the prototype page's bar. */ variant?: "ghost" | "secondary"; /** In the canvas's bar: it offers what only the canvas shows. */ onCanvas?: boolean; /** The copy documents and the prototype's links, a page of this menu: given where they are offered (not the canvas). */ docs?: DocsProps }) {
  const { isSaving } = useStudioStatus();
  const { updatePrototype, notify } = useStudioActions();
  const [open, setOpen] = useState(false);
  const [taking, setTaking] = useState(false);
  const [view, setView] = useState<"menu" | "versions" | "docs">("menu");
  // Where the docs page draws its body, so what it opens stays mounted when the menu is shut.
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const { server, setServer } = control;
  const [kindLabels, setKindLabels] = useScreenKindLabels();
  const version = selected.live ? "Live" : selected.version;
  // A design QA is managed from Design QA, not here.
  const deletable = !prototype.slug.startsWith("qa-");

  // Open in Finder: only on the studio on this Mac, for a prototype with a folder here. Asked each time the menu opens.
  const [hasFolder, setHasFolder] = useState(false);
  const [finder, setFinder] = useState<{ busy: boolean; problem: string | null }>({ busy: false, problem: null });
  useEffect(() => {
    if (!open) return;
    let live = true;
    void fetch(`/api/reveal?slug=${encodeURIComponent(prototype.slug)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { folder: false }))
      .then((found: { folder: boolean }) => live && setHasFolder(found.folder))
      .catch(() => live && setHasFolder(false));
    return () => {
      live = false;
    };
  }, [open, prototype.slug]);

  const close = () => {
    setOpen(false);
    setView("menu");
    setFinder({ busy: false, problem: null });
  };
  // The tile's picture, taken again from the prototype as it runs now.
  const refreshThumbnail = async () => {
    setTaking(true);
    const form = new FormData();
    form.set("slug", prototype.slug);
    form.set("take", "1");
    const sent = (await fetch("/api/thumbnail", { method: "POST", body: form }).then((response) => response.json()).catch(() => null)) as { ok: boolean; error?: string } | null;
    setTaking(false);
    if (sent?.ok) notify("Thumbnail refreshed");
    else notify(sent?.error ?? "The studio didn't answer. Try again.", true);
  };
  const openInFinder = async () => {
    setFinder({ busy: true, problem: null });
    const result = (await fetch(`/api/reveal?slug=${encodeURIComponent(prototype.slug)}`, { method: "POST" })
      .then((response) => response.json())
      .catch(() => ({ ok: false, error: "The studio didn't answer. Try again." }))) as { ok: boolean; error?: string };
    if (result.ok) close();
    else setFinder({ busy: false, problem: result.error ?? "Finder didn't open it. Try again." });
  };
  const choose = (next: Dialog) => {
    close();
    setDialog(next);
  };

  return (
    <>
      <MotionPopover
        open={open}
        onClose={close}
        align="start"
        rootClassName="relative min-w-0"
        // The docs page is not clipped to the menu: an icon's label (what it does, on hover) hangs below and beside it, past the menu's edge.
        className={`w-64 ${view === "docs" ? "!overflow-visible" : ""}`}
        trigger={
          <IconButton variant={variant} loading={isSaving("prototype")} className="max-w-full" onClick={() => (open ? close() : setOpen(true))} aria-haspopup="menu" aria-expanded={open}>
            <span className="min-w-0 max-w-48 truncate">{prototype.name}</span>
            <ChevronDownIcon className="size-3.5 shrink-0 text-foreground-subtle" />
          </IconButton>
        }
      >
        {view === "docs" ? (
          <div className="flex flex-col">
            <button type="button" onClick={() => setView("menu")} className={item}>
              <ChevronDownIcon className="size-3.5 rotate-90 text-foreground-subtle" />
              Docs
            </button>
            <div role="separator" className="my-1 h-px bg-border" />
            <div ref={setSlot} />
          </div>
        ) : view === "versions" ? (
          <div className="flex flex-col">
            <button type="button" onClick={() => setView("menu")} className={item}>
              <ChevronDownIcon className="size-3.5 rotate-90 text-foreground-subtle" />
              Version
            </button>
            <div role="separator" className="my-1 h-px bg-border" />
            <VersionList
              slug={prototype.slug}
              versions={prototype.versions}
              selectedId={selected.id}
              onPick={(picked) => {
                onSelect(picked);
                close();
              }}
              server={server}
              setServer={setServer}
            />
          </div>
        ) : (
          <div role="menu" className="flex flex-col">
            {prototype.archived ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  close();
                  updatePrototype({ slug: prototype.slug, archived: false }, ["prototype"], "Restored");
                }}
                className={item}
              >
                <UndoIcon />
                Unarchive
              </button>
            ) : (
              <>
                <button type="button" role="menuitem" aria-haspopup="listbox" onClick={() => setView("versions")} className={`${item} justify-between`}>
                  Version
                  <span className="flex items-center gap-1 text-foreground-subtle">
                    {version}
                    <ChevronDownIcon className="size-3.5 -rotate-90" />
                  </span>
                </button>
                {control.folder ? (
                  <button
                    type="button"
                    role="menuitem"
                    disabled={server === "starting" || server === "stopping" || server === "restarting"}
                    onClick={() => (server === "stopped" ? control.start() : control.stop())}
                    className={item}
                  >
                    {server === "stopped" || server === "starting" ? <PlayIcon /> : <StopIcon />}
                    {server === "stopped" ? "Start server" : server === "starting" ? "Starting" : server === "stopping" ? "Stopping" : server === "restarting" ? "Restarting" : "Stop server"}
                  </button>
                ) : null}
                <div role="separator" className="my-1 h-px bg-border" />
                {docs && LOCAL_STUDIO ? (
                  <button type="button" role="menuitem" aria-haspopup="menu" onClick={() => setView("docs")} className={`${item} justify-between`}>
                    Docs
                    <ChevronDownIcon className="size-3.5 -rotate-90 text-foreground-subtle" />
                  </button>
                ) : null}
                {docs?.githubUrl ? (
                  <a href={docs.githubUrl} target="_blank" rel="noreferrer" role="menuitem" className={`${item} justify-between`}>
                    GitHub source
                    <ExternalIcon className="size-3.5 text-foreground-subtle" />
                  </a>
                ) : null}
                <div role="separator" className="my-1 h-px bg-border" />
                <button type="button" role="menuitem" onClick={() => choose("rename")} className={item}>
                  <PencilIcon />
                  Rename
                </button>
                <button type="button" role="menuitem" onClick={() => choose("move")} className={item}>
                  <SendIcon />
                  Move to…
                </button>
                <ReadyForDevItem prototype={prototype} version={selected} className={item} onDone={() => setOpen(false)} />
                {onExport ? (
                  <button
                    type="button"
                    role="menuitem"
                    aria-haspopup="dialog"
                    onClick={() => {
                      close();
                      onExport();
                    }}
                    className={item}
                  >
                    <ImageIcon />
                    Export images
                  </button>
                ) : null}
                {hasFolder ? (
                  <>
                    <button type="button" role="menuitem" onClick={() => void openInFinder()} disabled={finder.busy} className={item}>
                      <FolderIcon />
                      Open in Finder
                    </button>
                    {finder.problem ? <p role="alert" className="px-3 pb-1 text-12 text-destructive">{finder.problem}</p> : null}
                  </>
                ) : null}
                {control.folder ? (
                  <button type="button" role="menuitem" disabled={taking || server !== "running"} onClick={() => void refreshThumbnail()} className={item}>
                    <ImageIcon />
                    {taking ? "Refreshing thumbnail" : "Refresh thumbnail"}
                  </button>
                ) : null}
                {onCanvas ? (
                  <>
                    <div role="separator" className="my-1 h-px bg-border" />
                    {/* A debugging aid: beside each screen's name, whether it is a copy or its page running. */}
                    <button type="button" role="menuitemcheckbox" aria-checked={kindLabels} onClick={() => setKindLabels(!kindLabels)} className={`${item} justify-between`}>
                      Show Live or Copy on screens
                      {kindLabels ? <CheckIcon className="text-foreground" /> : null}
                    </button>
                  </>
                ) : null}
                <div role="separator" className="my-1 h-px bg-border" />
                {prototype.versions.length > 1 ? (
                  <button type="button" role="menuitem" onClick={() => choose("delete")} className={`${menuItem} text-destructive`}>
                    <TrashIcon />
                    Delete {version}
                  </button>
                ) : null}
                <button type="button" role="menuitem" onClick={() => choose("archive")} className={`${menuItem} text-destructive`}>
                  <ArchiveIcon />
                  Archive
                </button>
              </>
            )}
            {deletable ? (
              <>
                {prototype.archived ? <div role="separator" className="my-1 h-px bg-border" /> : null}
                <button type="button" role="menuitem" onClick={() => choose("delete-prototype")} className={`${menuItem} text-destructive`}>
                  <TrashIcon />
                  Delete prototype
                </button>
              </>
            ) : null}
          </div>
        )}
      </MotionPopover>

      {docs ? <CopyDocs {...docs} open={open && view === "docs"} close={close} slot={view === "docs" ? slot : null} /> : null}
      {dialog === "rename" ? <RenameDialog prototype={prototype} onClose={() => setDialog(null)} /> : null}
      {dialog === "move" ? <MoveDialog prototype={prototype} onClose={() => setDialog(null)} /> : null}
      {dialog === "delete" ? <DeleteVersionDialog prototype={prototype} version={version} onClose={() => setDialog(null)} /> : null}
      {dialog === "archive" ? <ArchiveDialog prototype={prototype} onClose={() => setDialog(null)} /> : null}
      {dialog === "delete-prototype" ? <DeletePrototypeDialog prototype={prototype} onClose={() => setDialog(null)} /> : null}
    </>
  );
}
