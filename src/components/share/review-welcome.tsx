"use client";

import { useEffect, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { Button } from "@/components/ui/button";

const key = "inline-flex min-w-7 items-center justify-center rounded-[var(--r-xs)] border border-border bg-surface-inset px-1.5 py-0.5 text-11 font-medium text-foreground";

/**
 * A small note that comes out of the left side of the prototype, once the welcome has gone: how to leave feedback with the keyboard. It is
 * the prototype's neighbour, not a lid on it, and is gone for good with Got it, or as soon as they start commenting.
 */
export function ReviewTip({ open, anchor, onClose }: { open: boolean; /** The prototype's tile: the tip comes out of its left side, halfway down. */ anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const [mounted, setMounted] = useState(open);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  // Kept on screen while it slides back.
  if (open && !mounted) setMounted(true);

  useEffect(() => {
    if (!mounted) return undefined;
    const place = () => {
      const box = anchor.current?.getBoundingClientRect();
      if (box) setAt({ left: box.left + 16, top: box.top + box.height / 2 });
    };
    // Asked after the first frame, and again whenever the window changes shape.
    const frame = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
    };
  }, [mounted, anchor]);

  if (!mounted || !at) return null;

  return createPortal(
    <aside
      role="note"
      aria-label="How to leave feedback"
      onAnimationEnd={(event) => {
        if (event.target === event.currentTarget && !open) setMounted(false);
      }}
      style={{ left: at.left, top: at.top, zIndex: "var(--z-popover)" }}
      className={`${open ? "tip-in" : "tip-out pointer-events-none"} fixed w-64 origin-left -translate-y-1/2 rounded-[var(--r-tile)] border border-border bg-surface-elevated p-4 shadow-floating`}
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3">
          <p className="text-16 font-medium">Leave your feedback</p>
          <p className="flex items-center gap-2 text-12 text-foreground-muted">
            <kbd className={key}>C</kbd>
            then click anywhere on the prototype
          </p>
          <p className="flex items-center gap-2 text-12 text-foreground-muted">
            <kbd className={key}>Esc</kbd>
            when you&rsquo;re done commenting
          </p>
        </div>
        <Button className="w-full" onClick={onClose}>
          Got it
        </Button>
      </div>
    </aside>,
    document.body,
  );
}
