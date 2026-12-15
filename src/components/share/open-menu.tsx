"use client";

import { useState } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { ExternalIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";

import { ShareQr } from "./share-qr";

/**
 * Opening the shared prototype, on hover (a tap on a touch screen): in a new tab first, then a code to scan to open it on a phone.
 * Either is left out where it doesn't belong: `href` is the address for the tab, `qr` is there to draw the code (with `setup`, the screen a review is on).
 */
export function OpenMenu({ href, qr, ghost = false }: { href?: string; qr?: { setup?: string }; ghost?: boolean }) {
  const [open, setOpen] = useState(false);
  return (
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      className="w-56"
      trigger={
        <IconButton variant={ghost ? "ghost" : undefined} label="Open the prototype" tooltip={false} tooltipAlign="end" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((now) => canHover() || !now)}>
          <ExternalIcon />
        </IconButton>
      }
    >
      <OpenMenuBody href={href} qr={qr} onDone={() => setOpen(false)} />
    </MotionPopover>
  );
}

/** What the Open menu holds, drawn alone (the welcome shows it as it is). */
export function OpenMenuBody({ href, qr, onDone, quiet = false }: { href?: string; qr?: { setup?: string }; onDone?: () => void; /** Without the line over the code. */ quiet?: boolean }) {
  return (
    <div role="menu" className="flex flex-col">
      {href ? (
        <a role="menuitem" href={href} target="_blank" rel="noreferrer" onClick={onDone} className={`${menuItem} text-foreground`}>
          <ExternalIcon />
          Open in new tab
        </a>
      ) : null}
      {qr ? (
        <div className={href ? "mt-1 border-t border-divider pt-3" : "pt-1"}>
          <ShareQr setup={qr.setup} caption={!quiet} />
        </div>
      ) : null}
    </div>
  );
}
