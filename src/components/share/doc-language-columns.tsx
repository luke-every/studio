"use client";

import { useState } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { CheckIcon, ChevronDownIcon, GlobeIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";

/** Which languages the document has a column for: each is turned on or off on its own, and the menu stays open while they are. */
export function DocLanguageColumns({ languages }: { languages: { id: string; name: string; on: boolean; onToggle: () => void }[] }) {
  const [open, setOpen] = useState(false);
  const count = languages.filter((one) => one.on).length;
  return (
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      align="end"
      className="w-52"
      trigger={
        <IconButton onClick={() => setOpen((now) => canHover() || !now)} aria-haspopup="menu" aria-expanded={open} aria-label={`Language columns, ${count} on`}>
          <GlobeIcon className="size-4" />
          Languages
          <span className="text-12 tabular-nums text-foreground-subtle">{count}</span>
          <ChevronDownIcon className="size-3.5 text-foreground-subtle" />
        </IconButton>
      }
    >
      <div role="menu" aria-label="Language columns" className="flex flex-col p-1.5">
        {languages.map((one) => (
          <button key={one.id} type="button" role="menuitemcheckbox" aria-checked={one.on} onClick={one.onToggle} className={`${menuItem} justify-between ${one.on ? "text-foreground" : "text-foreground-muted"}`}>
            <span>
              {one.name} <span className="text-11 uppercase text-foreground-subtle">{one.id}</span>
            </span>
            {one.on ? <CheckIcon className="size-3.5" /> : null}
          </button>
        ))}
      </div>
    </MotionPopover>
  );
}
