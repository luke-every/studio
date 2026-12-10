"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";

import { MotionSheet } from "@/components/motion";
import { Button } from "@/components/ui/button";

/** Where the handle was left, up or down the right edge, as a share of the screen's height; kept in this browser. */
const KEY = "studio.phone-handle";
/** A press that moves less than this is a tap, not a drag. */
const TAP_PX = 6;

/**
 * Over a prototype opened full screen on a phone (`?phone=1`, from Live): a small tab at the right edge, the only thing on the
 * screen that isn't the prototype. Dragged up or down it moves out of the way; tapped it opens a sheet with the way back, a
 * reload, Open in Safari (to see it with Safari's own bars, as a customer does), and whatever the studio offers beside a
 * prototype: its version, language, variants and the prototype's own switches.
 */
export function PhoneHandle({ title, onBack, onReload, safariUrl, children }: { title: string; onBack: () => void; onReload: () => void; safariUrl?: string; children?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0.7);
  const drag = useRef<{ startY: number; startAt: number; moved: boolean } | null>(null);

  useEffect(() => {
    const kept = Number(localStorage.getItem(KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once, after the first paint: the server has no such choice
    if (kept > 0 && kept < 1) setAt(kept);
  }, []);

  return (
    <>
      <button
        type="button"
        aria-label="Prototype options"
        aria-expanded={open}
        style={{ top: `${at * 100}%` }}
        // A finger-sized target; what shows of it is the narrow tab at the edge.
        className="fixed right-0 z-[var(--z-drawer)] flex h-14 w-11 -translate-y-1/2 touch-none items-center justify-end"
        onPointerDown={(event) => {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { startY: event.clientY, startAt: at, moved: false };
        }}
        onPointerMove={(event) => {
          const now = drag.current;
          if (!now) return;
          const dy = event.clientY - now.startY;
          if (!now.moved && Math.abs(dy) < TAP_PX) return;
          now.moved = true;
          setAt(Math.min(0.92, Math.max(0.08, now.startAt + dy / window.innerHeight)));
        }}
        onPointerUp={() => {
          const now = drag.current;
          drag.current = null;
          if (now?.moved) localStorage.setItem(KEY, String(at));
          else setOpen(true);
        }}
        onPointerCancel={() => (drag.current = null)}
      >
        <span aria-hidden className="flex h-14 w-6 items-center justify-center rounded-l-[var(--r-control)] border border-r-0 border-border bg-surface-elevated shadow-[var(--elev-floating)]">
          <span className="h-6 w-1 rounded-[var(--r-full)] bg-foreground-subtle" />
        </span>
      </button>

      <MotionSheet open={open} onClose={() => setOpen(false)} label={title}>
        <div className="flex flex-col gap-6 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
          <p className="truncate text-14 font-medium">{title}</p>
          <div className="grid grid-cols-3 gap-2">
            <Button onClick={onBack}>Back</Button>
            <Button
              onClick={() => {
                setOpen(false);
                onReload();
              }}
            >
              Reload
            </Button>
            {safariUrl ? (
              <Button href={safariUrl} external>
                Safari
              </Button>
            ) : null}
          </div>
          {children ? <div className="flex flex-col gap-6">{children}</div> : null}
        </div>
      </MotionSheet>
    </>
  );
}
