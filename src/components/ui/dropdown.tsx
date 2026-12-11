"use client";

import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { CheckIcon } from "@/components/shell/nav-icons";
import { menuItem } from "./menu-item";

export type DropdownOption = {
  value: string;
  label: string;
  /** Quiet words after the label: `Close`, `Beta`. */
  note?: string;
  /** A colour drawn before the label. */
  swatch?: string;
  /** Anything else drawn before the label (an icon). */
  icon?: ReactNode;
  disabled?: boolean;
  /** A hairline above this one, to set a group apart. */
  divider?: boolean;
};

const GAP = 4;
const MARGIN = 8;
const MOST = 320;

/**
 * Dropdown — a menu in the studio's own look in place of the browser's `<select>`, which can't be drawn: rows with a swatch or icon, the one in use ticked, groups
 * set apart by a hairline. It opens from its button (below it, or above when there is no room) in a layer of its own, so no panel's edge cuts it off.
 *
 * `children` is what the button shows, given its class: a field (the value and a chevron) or just an icon. `value` is ticked; with none, nothing is. Arrow keys move,
 * Enter picks, Escape closes and puts focus back on the button.
 */
export function Dropdown({
  label,
  value,
  options,
  onPick,
  children,
  className,
  align = "start",
  matchWidth = false,
  disabled = false,
  title,
}: {
  label: string;
  value?: string | null;
  options: DropdownOption[];
  onPick: (value: string) => void;
  children: ReactNode;
  className?: string;
  align?: "start" | "end";
  /** The menu is at least as wide as the button: for a field, not an icon. */
  matchWidth?: boolean;
  disabled?: boolean;
  title?: string;
}) {
  const [open, setOpen] = useState(false);
  const [at, setAt] = useState(0);
  const [place, setPlace] = useState<{ left: number; top: number; width: number; above: boolean; right: number; room: number } | null>(null);
  const button = useRef<HTMLButtonElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const id = useId();

  const close = useCallback((back = false) => {
    setOpen(false);
    if (back) button.current?.focus();
  }, []);

  const enabled = options.map((one, index) => (one.disabled ? -1 : index)).filter((index) => index >= 0);
  const start = () => {
    const chosen = options.findIndex((one) => one.value === value && !one.disabled);
    setAt(chosen >= 0 ? chosen : (enabled[0] ?? 0));
    setOpen(true);
  };
  const pick = (index: number) => {
    const one = options[index];
    if (!one || one.disabled) return;
    close(true);
    onPick(one.value);
  };

  // Placed from the button each time it opens, and shut by a scroll or resize (it would be left behind).
  useLayoutEffect(() => {
    if (!open || !button.current) return;
    const box = button.current.getBoundingClientRect();
    const below = window.innerHeight - box.bottom - GAP - MARGIN;
    const above = box.top - GAP - MARGIN;
    const flip = below < 160 && above > below;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- measured from the button once the layer is there
    setPlace({ left: box.left, right: window.innerWidth - box.right, top: flip ? box.top - GAP : box.bottom + GAP, width: box.width, above: flip, room: Math.min(MOST, flip ? above : below) });
  }, [open]);
  useEffect(() => {
    if (!open) return;
    const away = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!layer.current?.contains(target) && !button.current?.contains(target)) close();
    };
    const shut = (event: Event) => {
      if (!layer.current?.contains(event.target as Node)) close();
    };
    document.addEventListener("pointerdown", away);
    window.addEventListener("resize", shut);
    window.addEventListener("scroll", shut, true);
    return () => {
      document.removeEventListener("pointerdown", away);
      window.removeEventListener("resize", shut);
      window.removeEventListener("scroll", shut, true);
    };
  }, [open, close]);
  useEffect(() => {
    if (open && place) layer.current?.focus({ preventScroll: true });
  }, [open, place]);
  useEffect(() => {
    layer.current?.querySelector(`[data-at="${at}"]`)?.scrollIntoView({ block: "nearest" });
  }, [at, place]);

  const move = (by: 1 | -1) => {
    const now = enabled.indexOf(at);
    setAt(enabled[(now + by + enabled.length) % enabled.length] ?? at);
  };
  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown") move(1);
    else if (event.key === "ArrowUp") move(-1);
    else if (event.key === "Home") setAt(enabled[0] ?? 0);
    else if (event.key === "End") setAt(enabled[enabled.length - 1] ?? 0);
    else if (event.key === "Enter" || event.key === " ") pick(at);
    else if (event.key === "Escape") close(true);
    else if (event.key === "Tab") close();
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={title}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        disabled={disabled}
        onClick={() => (open ? close() : start())}
        onKeyDown={(event) => {
          if (!open && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
            event.preventDefault();
            start();
          }
        }}
        className={className}
      >
        {children}
      </button>
      {open
        ? createPortal(
            <div
              ref={layer}
              id={id}
              role="listbox"
              aria-label={label}
              tabIndex={-1}
              onKeyDown={onKeyDown}
              style={{
                position: "fixed",
                zIndex: "var(--z-popover)",
                visibility: place ? "visible" : "hidden",
                top: place && !place.above ? place.top : undefined,
                bottom: place?.above ? window.innerHeight - place.top : undefined,
                left: place && align === "start" ? Math.max(MARGIN, Math.min(place.left, window.innerWidth - MARGIN - 160)) : undefined,
                right: place && align === "end" ? Math.max(MARGIN, place.right) : undefined,
                minWidth: matchWidth ? place?.width : undefined,
                maxHeight: place?.room,
                transformOrigin: `${place?.above ? "bottom" : "top"} ${align === "end" ? "right" : "left"}`,
              }}
              className="popover-in flex max-w-[20rem] flex-col overflow-y-auto overscroll-contain rounded-[var(--r-popover)] border border-border bg-surface-elevated p-1.5 shadow-[var(--elev-floating)] outline-none"
            >
              {options.map((one, index) => {
                const on = one.value === value;
                return (
                  <div key={one.value} className="contents">
                    {one.divider && index > 0 ? <div role="separator" className="-mx-1.5 my-1.5 h-px bg-border" /> : null}
                    <button
                      type="button"
                      role="option"
                      aria-selected={on}
                      aria-disabled={one.disabled || undefined}
                      data-at={index}
                      tabIndex={-1}
                      onPointerEnter={() => !one.disabled && setAt(index)}
                      onClick={() => pick(index)}
                      className={`${menuItem} ${at === index ? "bg-menu-hover" : ""} ${one.disabled ? "cursor-default text-foreground-subtle" : "text-foreground"}`}
                    >
                      <span aria-hidden className="grid size-4 shrink-0 place-items-center">
                        {on ? <CheckIcon className="size-3.5" /> : null}
                      </span>
                      {one.swatch ? <span aria-hidden className="size-4 shrink-0 rounded-[var(--r-sm)] border border-border" style={{ background: one.swatch }} /> : null}
                      {one.icon}
                      <span className="min-w-0 flex-1 truncate">{one.label}</span>
                      {one.note ? <span className="shrink-0 text-12 text-foreground-subtle">{one.note}</span> : null}
                    </button>
                  </div>
                );
              })}
            </div>,
            document.body,
          )
        : null}
    </>
  );
}
