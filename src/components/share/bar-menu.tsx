"use client";

import { useState, type ReactNode } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { CheckIcon, ChevronDownIcon, ExternalIcon, MenuIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";

export type BarItem = { label: string; icon: ReactNode; /** Drawn ticked: what is on now. */ on?: boolean; onSelect?: () => void; /** A link that opens in another tab, in place of `onSelect`. */ href?: string };

/**
 * The left of the bar over a narrow prototype (the document open beside it): everything that is a button there, as rows of one dropdown, so
 * nothing overlaps. The middle (before / after, the language) and the right (Submit) stay as they are.
 */
export function BarMenu({ items, view }: { items: BarItem[]; /** The view controls (size, device), a page of the menu of their own: given a way to close the menu. */ view?: (done: () => void) => ReactNode }) {
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState<"menu" | "view">("menu");
  const close = () => {
    setOpen(false);
    setPage("menu");
  };
  if (!items.length && !view) return null;
  return (
    <MotionPopover
      open={open}
      onClose={close}
      onOpen={() => setOpen(true)}
      align="start"
      className={page === "view" ? "w-72" : "w-56"}
      trigger={
        <IconButton label="Options" tooltip={false} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((now) => canHover() || !now)}>
          <MenuIcon />
        </IconButton>
      }
    >
      {page === "view" && view ? (
        <div className="flex flex-col">
          <button type="button" onClick={() => setPage("menu")} className={`${menuItem} text-foreground`}>
            <ChevronDownIcon className="size-3.5 rotate-90 text-foreground-subtle" />
            View
          </button>
          <div role="separator" className="my-1 h-px bg-border" />
          {view(close)}
        </div>
      ) : (
      <div role="menu" aria-label="Options" className="flex flex-col">
        {items.map((item) =>
          item.href ? (
            <a key={item.label} href={item.href} target="_blank" rel="noreferrer" role="menuitem" className={`${menuItem} text-foreground`}>
              {item.icon}
              <span className="truncate">{item.label}</span>
              <ExternalIcon className="ml-auto text-foreground-subtle" />
            </a>
          ) : (
            <button
              key={item.label}
              type="button"
              role="menuitemcheckbox"
              aria-checked={!!item.on}
              onClick={() => {
                close();
                item.onSelect?.();
              }}
              className={`${menuItem} text-foreground`}
            >
              {item.icon}
              <span className="truncate">{item.label}</span>
              {item.on ? <CheckIcon className="ml-auto size-3.5" /> : null}
            </button>
          ),
        )}
        {view ? (
          <button type="button" role="menuitem" aria-haspopup="true" onClick={() => setPage("view")} className={`${menuItem} justify-between text-foreground`}>
            View
            <ChevronDownIcon className="size-3.5 -rotate-90 text-foreground-subtle" />
          </button>
        ) : null}
      </div>
      )}
    </MotionPopover>
  );
}
