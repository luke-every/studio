"use client";

import { useEffect, useRef, type ReactNode } from "react";

/** True where a pointer can hover (a mouse or trackpad), so a click on a hover-opened popover should not shut it again. */
export const canHover = () => typeof window !== "undefined" && window.matchMedia("(hover: hover)").matches;

/** The popover a mouse is hovering now. Moving onto another shuts this one at once, so two are never open together while the first waits out its delay. */
type Hovered = { cancel: () => void; close: () => void };
let hovered: Hovered | null = null;

type Align = "start" | "center" | "end";

/**
 * MotionPopover — a layer with a visible origin.
 *
 * Menus and popovers open from the control that summoned them: the transform
 * origin is the corner nearest that control, so the layer grows out of the
 * trigger (the `popover-in` preset). Nothing appears from nowhere.
 *
 * Dismissal (outside pointer, escape) lives here too, because every popover
 * needs it and none of them should reimplement it.
 *
 * With `onOpen` the popover also opens while a mouse hovers it and closes a
 * moment after the mouse leaves (long enough to cross the small gap to the
 * layer). Touch is unaffected: it still taps to open.
 */
export function MotionPopover({
  open,
  onClose,
  onOpen,
  trigger,
  children,
  align = "end",
  above = false,
  beside = false,
  rootClassName = "relative",
  className,
}: {
  open: boolean;
  onClose: () => void;
  /** Opens on hover when given. */
  onOpen?: () => void;
  /** The control that owns this popover. Rendered as the anchor. */
  trigger: ReactNode;
  children: ReactNode;
  align?: Align;
  /** Opens upward, for a trigger at the bottom of the screen. */
  above?: boolean;
  /** Opens to the right of the trigger, its bottom edge level with the trigger's, for a trigger on the side nav's edge. */
  beside?: boolean;
  /** How the anchor is positioned. `static` lets the layer hang from the nearest positioned ancestor instead of the trigger. */
  rootClassName?: string;
  className?: string;
}) {
  const container = useRef<HTMLDivElement>(null);
  const leaving = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const self = useRef<Hovered>({ cancel: () => clearTimeout(leaving.current), close: onClose });
  useEffect(() => {
    self.current.close = onClose;
  }, [onClose]);
  useEffect(() => {
    const own = self.current;
    return () => {
      clearTimeout(leaving.current);
      if (hovered === own) hovered = null;
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) onClose();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose]);

  return (
    <div
      ref={container}
      className={rootClassName}
      onPointerEnter={
        onOpen
          ? (event) => {
              if (event.pointerType !== "mouse") return;
              clearTimeout(leaving.current);
              if (hovered && hovered !== self.current) {
                hovered.cancel();
                hovered.close();
              }
              hovered = self.current;
              onOpen();
            }
          : undefined
      }
      onPointerLeave={
        onOpen
          ? (event) => {
              if (event.pointerType !== "mouse") return;
              leaving.current = setTimeout(onClose, 200);
            }
          : undefined
      }
    >
      {trigger}

      {open ? (
        <div
          style={{
            transformOrigin: beside ? "bottom left" : `${above ? "bottom" : "top"} ${align === "end" ? "right" : align === "center" ? "center" : "left"}`,
            zIndex: "var(--z-popover)",
          }}
          className={`popover-in absolute ${beside ? "bottom-0 left-[calc(100%+0.5rem)]" : `${above ? "bottom-[calc(100%+0.5rem)]" : "top-[calc(100%+0.5rem)]"} ${align === "end" ? "right-0" : align === "center" ? "left-1/2 -translate-x-1/2" : "left-0"}`} overflow-hidden rounded-[var(--r-popover)] border border-border bg-surface-elevated p-2 shadow-[var(--elev-floating)] ${className ?? ""}`}
        >
          {children}
        </div>
      ) : null}
    </div>
  );
}
