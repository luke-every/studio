"use client";

import { useState } from "react";

import { MotionPopover } from "@/components/motion";
import { RecordIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";

const row = "flex h-8 w-full items-center gap-2 rounded-[var(--r-control)] px-3 text-left text-12 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)]";

/** The one button in the tools for flows: the ones on the canvas, to open, and a way to record another. */
export function FlowsButton({ flows, onNew, onOpen }: { flows: { id: string; name: string; count: number }[]; onNew: () => void; onOpen: (id: string) => void }) {
  const [open, setOpen] = useState(false);
  const choose = (id: string | null) => {
    setOpen(false);
    if (id) onOpen(id);
    else onNew();
  };
  return (
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      above
      align="end"
      className="w-64"
      trigger={
        <IconButton tooltipSide="above" label="Flows" variant="ghost" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((on) => !on)}>
          <RecordIcon className="size-[1.125rem]" />
        </IconButton>
      }
    >
      <div role="menu" aria-label="Flows" className="flex max-h-[60dvh] flex-col gap-0.5 overflow-y-auto p-1">
        {flows.map((one) => (
          <button key={one.id} type="button" role="menuitem" onClick={() => choose(one.id)} className={`${row} text-foreground-muted hover:bg-surface-hover hover:text-foreground`}>
            <span className="min-w-0 flex-1 truncate">{one.name}</span>
            <span className="shrink-0 tabular-nums text-foreground-subtle">{one.count}</span>
          </button>
        ))}
        {flows.length ? <div aria-hidden className="mx-1 my-0.5 h-px bg-border" /> : null}
        <button type="button" role="menuitem" onClick={() => choose(null)} className={`${row} font-medium text-foreground hover:bg-surface-hover`}>
          <span className="min-w-0 flex-1 truncate">New flow</span>
        </button>
      </div>
    </MotionPopover>
  );
}
