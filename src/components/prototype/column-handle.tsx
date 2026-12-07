"use client";

import { useRef, useState } from "react";

/** How far the column has to be dragged left before letting go hides it. */
const HIDE_DRAG = 80;
/** Less than this between pressing and letting go is a click, not a drag. */
const CLICK_SLOP = 4;

/**
 * The grip between the content column and the prototype. Drag it left and the
 * column follows; let go past a short distance and it slides off for good. A
 * click does the same without the drag. Arrow left (or Enter) does it from the
 * keyboard. Wide screens only, where the
 * column sits beside the prototype.
 */
export function ColumnHandle({
  offset,
  onDrag,
  onHide,
  edge = "2rem",
  vertical = "bottom-6 top-2",
  direction = "left",
  onStart,
  width = "var(--detail-side-width)",
}: {
  offset: number;
  onDrag: (offset: number) => void;
  onHide: () => void;
  /** How far the column is in from the window's left edge. */
  edge?: string;
  /** Where the grip starts and ends down the page, as Tailwind insets. */
  vertical?: string;
  /** Which way it is dragged to put away what it hides: left for the details column, right for the prototype beside a document. */
  direction?: "left" | "right";
  /** Called as the grip is pressed, before anything has moved. */
  onStart?: () => void;
  /** The column's width, as a length the grip's own box can use (a share of the window can't be named by the column's variable). */
  width?: string;
}) {
  const [dragging, setDragging] = useState(false);
  const start = useRef(0);

  const sign = direction === "left" ? -1 : 1;
  const move = (x: number) => onDrag(sign * Math.max(0, sign * (x - start.current)));
  const release = (x: number) => {
    setDragging(false);
    const moved = x - start.current;
    if (Math.abs(moved) < CLICK_SLOP || sign * moved >= HIDE_DRAG) onHide();
    onDrag(0);
  };

  return (
    <div
      role="separator"
      aria-orientation="vertical"
      aria-label={direction === "left" ? "Hide the details. Click, or drag left." : "Hide the prototype. Click, or drag right."}
      tabIndex={0}
      data-dragging={dragging || undefined}
      onPointerDown={(event) => {
        start.current = event.clientX;
        onStart?.();
        event.currentTarget.setPointerCapture(event.pointerId);
        setDragging(true);
      }}
      onPointerMove={(event) => dragging && move(event.clientX)}
      onPointerUp={(event) => dragging && release(event.clientX)}
      onPointerCancel={() => {
        setDragging(false);
        onDrag(0);
      }}
      onKeyDown={(event) => {
        if (event.key === (direction === "left" ? "ArrowLeft" : "ArrowRight") || event.key === "Enter") {
          event.preventDefault();
          onHide();
        }
      }}
      // Sits in the gap between the column and the prototype: the page's side margin, then the column's width, and follows the column's edge as it is pulled.
      style={{ left: `max(${edge}, calc(${edge} + ${width} + ${offset}px))` }}
      className={`group/handle absolute ${vertical} z-[var(--z-raised)] hidden w-4 cursor-ew-resize touch-none items-center justify-center outline-none lg:flex`}
    >
      <span className="h-12 w-1 rounded-[var(--r-full)] bg-foreground-muted opacity-0 transition-opacity duration-[var(--dur-standard)] ease-[var(--curve-standard)] group-hover/handle:opacity-100 group-focus-visible/handle:opacity-100 group-data-[dragging]/handle:opacity-100" />
    </div>
  );
}

/**
 * What is left of a hidden column: a sliver at the far left edge. Hover it and
 * it slides out and says what it is; tap and the column comes back.
 */
export function RevealTab({ onShow, side = "left", label = "Show details" }: { onShow: () => void; side?: "left" | "right"; label?: string }) {
  return (
    <button
      type="button"
      onClick={onShow}
      aria-label={label}
      style={{ zIndex: "var(--z-focus-mode)" }}
      className={`group/reveal fixed inset-y-0 hidden w-10 items-center outline-none lg:flex ${side === "left" ? "left-0" : "right-0 justify-end"}`}
    >
      <span
        className={`flex items-center border border-border bg-surface-elevated py-10 text-14 font-medium text-foreground opacity-70 shadow-[var(--elev-floating)] transition-[translate,opacity] duration-[var(--dur-standard)] ease-[var(--curve-standard)] group-hover/reveal:translate-x-0 group-hover/reveal:opacity-100 group-focus-visible/reveal:translate-x-0 group-focus-visible/reveal:opacity-100 ${
          side === "left" ? "-translate-x-[calc(100%-0.375rem)] rounded-r-[var(--r-control)] border-l-0 pl-3 pr-4" : "translate-x-[calc(100%-0.375rem)] rounded-l-[var(--r-control)] border-r-0 pl-4 pr-3"
        }`}
      >
        {label}
      </span>
    </button>
  );
}
