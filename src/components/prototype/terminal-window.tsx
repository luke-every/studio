"use client";

import { useEffect, useState, type ComponentProps, type PointerEvent as ReactPointerEvent } from "react";
import { createPortal } from "react-dom";

import { CloseIcon, ExpandIcon, MinusIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";

import { TerminalPanel } from "./terminal-panel";

type Box = { x: number; y: number; w: number; h: number };
type Edge = "n" | "s" | "e" | "w" | "ne" | "nw" | "se" | "sw";

/** The least the window is let be (px), the room left round it, the height of its bar, and where its place and size are kept. */
const MIN_W = 320;
const MIN_H = 240;
const GAP = 16;
const BAR = 48;
const KEY = "agent:window";

/** Held inside the window, with its bar always where it can be taken hold of. */
const fit = (box: Box): Box => {
  const w = Math.round(Math.min(Math.max(box.w, MIN_W), window.innerWidth - 2 * GAP));
  const h = Math.round(Math.min(Math.max(box.h, MIN_H), window.innerHeight - 2 * GAP));
  return { w, h, x: Math.round(Math.min(Math.max(box.x, 0), window.innerWidth - w)), y: Math.round(Math.min(Math.max(box.y, 0), window.innerHeight - BAR)) };
};

/** The bar's buttons, on the terminal's own colour. */
const bar = "!text-[var(--terminal-muted)] hover:!bg-transparent hover:!text-[var(--terminal-foreground)]";

/** Where it first opens: the bottom right corner, or where it was left. */
const first = (): Box => {
  try {
    const kept = JSON.parse(localStorage.getItem(KEY) ?? "null") as Box | null;
    if (kept && [kept.x, kept.y, kept.w, kept.h].every(Number.isFinite)) return fit(kept);
  } catch {}
  const w = 420;
  const h = Math.min(560, window.innerHeight - 2 * GAP);
  return fit({ w, h, x: window.innerWidth - w - GAP, y: window.innerHeight - h - GAP });
};

const EDGES: { edge: Edge; className: string }[] = [
  { edge: "n", className: "inset-x-3 -top-1 h-2 cursor-ns-resize" },
  { edge: "s", className: "inset-x-3 -bottom-1 h-2 cursor-ns-resize" },
  { edge: "w", className: "inset-y-3 -left-1 w-2 cursor-ew-resize" },
  { edge: "e", className: "inset-y-3 -right-1 w-2 cursor-ew-resize" },
  { edge: "nw", className: "-left-1 -top-1 size-4 cursor-nwse-resize" },
  { edge: "ne", className: "-right-1 -top-1 size-4 cursor-nesw-resize" },
  { edge: "sw", className: "-bottom-1 -left-1 size-4 cursor-nesw-resize" },
  { edge: "se", className: "-bottom-1 -right-1 size-4 cursor-nwse-resize" },
];

/**
 * The agent on the canvas: a chat window over its bottom right corner, which can be dragged by its bar, resized from any edge or corner, minimised to
 * its bar (which stays where its foot was) and closed (the session keeps running). It stays mounted once opened, so the terminal keeps what it showed.
 */
export function TerminalWindow({ slug, open, onClose, select }: { slug: string; open: boolean; onClose: () => void; select: ComponentProps<typeof TerminalPanel>["select"] }) {
  const [box, setBox] = useState<Box | null>(null);
  const [minimised, setMinimised] = useState(false);
  const [moving, setMoving] = useState(false);
  const [opened, setOpened] = useState(false);
  // Drawn from the first time it is asked for, in the corner or where it was left (the window's size isn't known on the server).
  if (open && !opened) {
    setOpened(true);
    setBox(first());
  }

  // Kept inside the window as it is resized.
  useEffect(() => {
    const hold = () => setBox((now) => (now ? fit(now) : now));
    window.addEventListener("resize", hold);
    return () => window.removeEventListener("resize", hold);
  }, []);

  const keep = (next: Box) => {
    try {
      localStorage.setItem(KEY, JSON.stringify(next));
    } catch {}
  };

  /** Follows the pointer from where it went down, by `change` of the box it started from. */
  const follow = (event: ReactPointerEvent, change: (start: Box, dx: number, dy: number) => Box) => {
    if (!box || event.button !== 0) return;
    event.preventDefault();
    const start = box;
    const from = { x: event.clientX, y: event.clientY };
    let last = box;
    setMoving(true);
    const move = (now: PointerEvent) => {
      last = fit(change(start, now.clientX - from.x, now.clientY - from.y));
      setBox(last);
    };
    const end = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", end);
      window.removeEventListener("pointercancel", end);
      setMoving(false);
      keep(last);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", end);
    window.addEventListener("pointercancel", end);
  };

  const resize = (edge: Edge) => (event: ReactPointerEvent) =>
    follow(event, (start, dx, dy) => {
      let { x, y, w, h } = start;
      if (edge.includes("e")) w = Math.max(MIN_W, start.w + dx);
      if (edge.includes("s")) h = Math.max(MIN_H, start.h + dy);
      if (edge.includes("w")) {
        w = Math.max(MIN_W, start.w - dx);
        x = start.x + start.w - w;
      }
      if (edge.includes("n")) {
        h = Math.max(MIN_H, start.h - dy);
        y = start.y + start.h - h;
      }
      return { x, y, w, h };
    });

  if (!box) return null;
  // Minimised, only the bar is left, and it stays where the window's foot was.
  const top = minimised ? box.y + box.h - BAR : box.y;
  return createPortal(
    <div
      inert={!open}
      role="dialog"
      aria-label="Agent"
      style={{ left: box.x, top, width: box.w, height: minimised ? BAR : box.h, ...(moving ? { transition: "none" } : {}) }}
      className={`fixed z-[var(--z-sticky)] flex origin-bottom-right flex-col rounded-[var(--r-lg)] border border-[var(--terminal-muted)] bg-[var(--terminal-background)] shadow-[var(--elev-floating)] transition-[height,top,opacity,scale,visibility] duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${
        open ? "" : "invisible scale-95 opacity-0"
      }`}
    >
      <div className="flex h-12 shrink-0 select-none items-center justify-between gap-2 pl-4 pr-1.5">
        <div
          onPointerDown={(event) => !(event.target as Element).closest("button") && follow(event, (start, dx, dy) => ({ ...start, x: start.x + dx, y: start.y + dy }))}
          onDoubleClick={(event) => !(event.target as Element).closest("button") && setMinimised((now) => !now)}
          className={`flex h-full min-w-0 flex-1 touch-none items-center text-14 font-medium text-[var(--terminal-foreground)] ${moving ? "cursor-grabbing" : "cursor-grab"}`}
        >
          Agent
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          <IconButton variant="ghost" label={minimised ? "Restore" : "Minimize"} tooltipAlign="end" className={bar} onClick={() => setMinimised((now) => !now)}>
            {minimised ? <ExpandIcon /> : <MinusIcon />}
          </IconButton>
          <IconButton variant="ghost" label="Close" tooltipAlign="end" className={bar} onClick={onClose}>
            <CloseIcon />
          </IconButton>
        </div>
      </div>
      {/* Kept while minimised, so the terminal isn't remade; it is clipped to nothing. */}
      <div className={`min-h-0 flex-1 overflow-hidden rounded-b-[var(--r-lg)] ${minimised ? "hidden" : ""}`}>
        <TerminalPanel slug={slug} select={select} floating />
      </div>
      {minimised
        ? null
        : EDGES.map(({ edge, className }) => <span key={edge} aria-hidden onPointerDown={resize(edge)} className={`absolute z-10 touch-none ${className}`} />)}
    </div>,
    document.body,
  );
}
