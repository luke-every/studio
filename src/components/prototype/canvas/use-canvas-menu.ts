import { useState, useLayoutEffect, useEffect } from "react";
import { MENU_MARGIN } from "./constants";
import { copyShareLink } from "../share-menu";
import type { Piece, CanvasFrame } from "@/lib/canvas-saved";
import type { Part } from "@/lib/edit-part";
import type { ToastAction } from "@/components/ui/toast";
import type { DragMove } from "@/lib/drag-move";

/** The right-click menu: where it opens, and the links and words it copies. */
export function useCanvasMenu({ agentLink, box: boxRef, bunchNow: bunchNowRef, cloud, held: heldRef, heldPart: heldPartRef, lastCopied: lastCopiedRef, menuBox: menuBoxRef, nearNotes: nearNotesRef, notify, pick, picking, setBunch, setSelected, setShape, viewOnly }: {
  agentLink: ((loc: string, notes?: string[] | undefined) => Promise<string>) | undefined;
  box: React.RefObject<HTMLDivElement | null>;
  bunchNow: React.RefObject<{ copies: string[]; frames: string[]; }>;
  cloud: { slug: string; version: string; } | undefined;
  held: React.RefObject<{ pieces: { piece: Piece; offset: { x: number; y: number; }; }[]; frames: CanvasFrame[]; } | null>;
  heldPart: React.RefObject<{ copyId: string; part: Part; } | null>;
  lastCopied: React.RefObject<"layers" | "part">;
  menuBox: React.RefObject<HTMLDivElement | null>;
  nearNotes: React.RefObject<string[]>;
  notify: (message: string, error?: boolean | undefined, action?: ToastAction | undefined) => void;
  pick: (clientX: number, clientY: number, deep: boolean, into?: boolean) => Promise<undefined>;
  picking: { target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined;
  setBunch: React.Dispatch<React.SetStateAction<{ copies: string[]; frames: string[]; }>>;
  setSelected: React.Dispatch<React.SetStateAction<string | null>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  viewOnly: boolean;
}) {
  // The menu under the right button: on what is pressed, which is selected first unless it is already part of the selection.
  const [menu, setMenu] = useState<{ x: number; y: number; client: { x: number; y: number }; paste: boolean; bare: boolean } | null>(null);
  useLayoutEffect(() => {
    const element = menuBoxRef.current;
    const canvas = boxRef.current;
    if (!menu || !element || !canvas) return undefined;
    const place = () => {
      const room = canvas.getBoundingClientRect();
      const [left, top] = [Math.max(room.left, 0) + MENU_MARGIN, Math.max(room.top, 0) + MENU_MARGIN];
      const [right, bottom] = [Math.min(room.right, window.innerWidth) - MENU_MARGIN, Math.min(room.bottom, window.innerHeight) - MENU_MARGIN];
      element.style.maxHeight = `${Math.max(bottom - top, 80)}px`;
      const [width, height] = [element.offsetWidth, element.offsetHeight];
      const at = { x: Math.min(Math.max(room.left + menu.x, left), Math.max(left, right - width)), y: Math.min(Math.max(room.top + menu.y, top), Math.max(top, bottom - height)) };
      element.style.left = `${at.x - room.left}px`;
      element.style.top = `${at.y - room.top}px`;
    };
    place();
    const watching = new ResizeObserver(place);
    watching.observe(element);
    return () => watching.disconnect();
  }, [boxRef, menu, menuBoxRef]);
  const copyLink = (loc: string) => {
    if (!agentLink) return;
    const link = agentLink(loc, nearNotesRef.current);
    const copied =
      typeof ClipboardItem === "undefined"
        ? link.then((text) => navigator.clipboard.writeText(text))
        : navigator.clipboard.write([new ClipboardItem({ "text/plain": link.then((text) => new Blob([text], { type: "text/plain" })) })]);
    copied.then(
      () => notify("Copied the link for an agent"),
      () => notify("Couldn't copy the link", true),
    );
  };
  // A link to one screen or flow: this page, on its canvas, with the layer to go to.
  const copyDeepLink = (id: string) => {
    // A share link, so it opens without the password or a name: pinned to this version, on its canvas, at the layer. On a share page the address already is one.
    if (!viewOnly && cloud) return copyShareLink(cloud.slug, notify, "Copied the link", { key: cloud.version, focus: id });
    const url = new URL(window.location.href);
    url.searchParams.set("canvas", "1");
    url.searchParams.set("focus", id);
    url.searchParams.delete("find");
    url.hash = viewOnly ? "#canvas" : "";
    void copyWords(url.toString(), "Copied the link");
  };
  const copyWords = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => notify(done), () => notify("Couldn't copy", true));
  const openMenu = (event: React.MouseEvent, on: { copy?: string; frame?: string }) => {
    event.preventDefault();
    event.stopPropagation();
    // Looking at the code (Dev, or a share page): nothing is changed from the menu, but what is pressed is picked so it can be copied from it.
    if (viewOnly) {
      const rect = boxRef.current!.getBoundingClientRect();
      if (picking && !on.frame) void pick(event.clientX, event.clientY, true);
      return setMenu({ x: event.clientX - rect.left, y: event.clientY - rect.top, client: { x: event.clientX, y: event.clientY }, paste: false, bare: !on.copy && !on.frame });
    }
    const now = bunchNowRef.current;
    if (!(on.copy && now.copies.includes(on.copy)) && !(on.frame && now.frames.includes(on.frame))) {
      setBunch({ copies: [], frames: [] });
      setSelected(on.copy ?? null);
      setShape(on.frame ?? null);
    }
    const rect = boxRef.current!.getBoundingClientRect();
    // On the bare canvas there is nothing selected to act on: the menu is only for putting down what was copied.
    const paste = lastCopiedRef.current === "part" ? !!heldPartRef.current : !!heldRef.current;
    setMenu({ x: event.clientX - rect.left, y: event.clientY - rect.top, client: { x: event.clientX, y: event.clientY }, paste, bare: !on.copy && !on.frame });
  };
  useEffect(() => {
    if (!menu) return undefined;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as Element).closest("[data-menu]")) setMenu(null);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", close, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", close, true);
    };
  }, [menu]);
  return { copyDeepLink, copyLink, copyWords, menu, openMenu, setMenu };
}
