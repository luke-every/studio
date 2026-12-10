"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

import { InstagramBottomBar, InstagramTopBar, INSTAGRAM_BOTTOM, INSTAGRAM_TOP, INSTAGRAM_WIDTH } from "@/components/prototype/in-app-chrome";
import { AboutSheet } from "@/components/share/about-sheet";
import { Button } from "@/components/ui/button";
import { Toggle } from "@/components/ui/toggle";

/** Where the handle was left, up or down the right edge, as a share of the screen's height; kept in this browser. */
const KEY = "studio.phone-handle";
/** A press that moves less than this is a tap, not a drag. */
const TAP_PX = 6;

export type PhoneOpenedIn = "browser" | "instagram";

/** The screen's width, for drawing Instagram's bars (drawn 420 wide) at the phone's own size. */
function useScreenWidth() {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener("resize", listener);
      return () => window.removeEventListener("resize", listener);
    },
    () => window.innerWidth,
    () => INSTAGRAM_WIDTH,
  );
}

/**
 * The room Instagram's bars take on this phone, top and bottom, in screen pixels: the prototype is laid out between them, as it is
 * when someone opens it from an ad. None in the browser.
 */
export function usePhoneBars(openedIn: PhoneOpenedIn) {
  const k = useScreenWidth() / INSTAGRAM_WIDTH;
  return openedIn === "instagram" ? { top: INSTAGRAM_TOP * k, bottom: INSTAGRAM_BOTTOM * k, k } : { top: 0, bottom: 0, k };
}

/**
 * Over a prototype opened full screen on a phone (`?phone=1`, from Live): a small tab at the right edge, the only thing on the
 * screen that isn't the prototype. Dragged up or down it moves out of the way; tapped, a sheet slides up with the way back, a
 * reload, Open in Safari (to see it with Safari's own bars, as a customer does), what it is opened in (Instagram's bars drawn round
 * it, as from an ad), and whatever the studio offers beside a prototype: its version, language, variants and the prototype's own switches.
 */
export function PhoneHandle({
  title,
  onBack,
  onReload,
  safariUrl,
  openedIn,
  onOpenedIn,
  children,
}: {
  title: string;
  onBack: () => void;
  onReload: () => void;
  safariUrl?: string;
  openedIn: PhoneOpenedIn;
  onOpenedIn: (next: PhoneOpenedIn) => void;
  children?: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0.7);
  const drag = useRef<{ startY: number; startAt: number; moved: boolean } | null>(null);
  const bars = usePhoneBars(openedIn);

  useEffect(() => {
    const kept = Number(localStorage.getItem(KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read once, after the first paint: the server has no such choice
    if (kept > 0 && kept < 1) setAt(kept);
  }, []);

  return (
    <>
      {openedIn === "instagram" ? (
        // Instagram's bars round the prototype, at the phone's size; they take no taps.
        <div aria-hidden className="pointer-events-none fixed inset-0 z-[var(--z-raised)]">
          <div style={{ transform: `scale(${bars.k})` }} className="absolute left-0 top-0 origin-top-left">
            <InstagramTopBar />
          </div>
          <div style={{ transform: `scale(${bars.k})` }} className="absolute bottom-0 left-0 origin-bottom-left">
            <InstagramBottomBar compact={false} />
          </div>
        </div>
      ) : null}

      <button
        type="button"
        aria-label="Prototype options"
        aria-expanded={open}
        style={{ top: `${at * 100}%` }}
        // A finger-sized target; what shows of it is the narrow tab at the edge.
        className="fixed right-0 z-[var(--z-sticky)] flex h-14 w-11 -translate-y-1/2 touch-none items-center justify-end"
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

      <AboutSheet open={open} onClose={() => setOpen(false)} label={title}>
        <div className="flex flex-col gap-6">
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
          <Toggle
            label="Opened in"
            value={openedIn}
            onChange={onOpenedIn}
            options={[
              { id: "browser", label: "Browser", showLabel: true },
              { id: "instagram", label: "Instagram", showLabel: true },
            ]}
          />
          {children ? <div className="flex flex-col gap-6">{children}</div> : null}
        </div>
      </AboutSheet>
    </>
  );
}
