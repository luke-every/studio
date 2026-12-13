"use client";

import { useState, type ReactNode } from "react";

import { ShellRailContext } from "./shell-rail";

/**
 * The studio's frame from a laptop up: the page is the ground (`--shell-ground`: white in light, the darkest in dark), the side nav stands straight on it (no bar, no line), and the
 * body is a lighter, rounded box set into it with 12px of room above, below and to the right. `bare` (a prototype) lets the body have the
 * width: the nav slides off the left (see `Sidebar`'s `away`) and the same 12px is left on every side. On a phone it is only a column (and a prototype's own page is framed from a tablet up).
 * On the right is the rail: a prototype's panels (the workflow, the comments, the agent) stand on the ground there, each a box like the body, which narrows to make room.
 */
export function ShellFrame({ side, bare, children }: { side: ReactNode; bare: boolean; children: ReactNode }) {
  const [rail, setRail] = useState<HTMLElement | null>(null);
  // A prototype's own page (`bare`) has no nav to make room for, so it is framed from a tablet up; every other page, which has the side nav, from a laptop.
  const at = bare
    ? {
        root: "md:h-dvh md:overflow-hidden",
        gap: "md:p-3 md:in-data-canvas:!p-0",
        settle: "md:transition-[padding,border-radius,border-color] md:duration-[var(--dur-standard)] md:ease-[var(--curve-standard)] motion-reduce:md:transition-none",
        box: "md:overflow-y-auto md:rounded-[var(--r-group)] md:border md:border-[var(--shell-border)] md:in-data-canvas:!rounded-none md:in-data-canvas:!border-transparent",
        rail: "md:flex md:py-3 md:in-data-canvas:!py-0",
      }
    : {
        root: "lg:h-dvh lg:overflow-hidden",
        gap: "lg:py-3 lg:pr-3 lg:in-data-canvas:!p-0",
        settle: "lg:transition-[padding,border-radius,border-color] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] motion-reduce:lg:transition-none",
        box: "lg:overflow-y-auto lg:rounded-[var(--r-group)] lg:border lg:border-[var(--shell-border)] lg:in-data-canvas:!rounded-none lg:in-data-canvas:!border-transparent",
        rail: "lg:flex lg:py-3 lg:in-data-canvas:!py-0",
      };
  return (
    <ShellRailContext value={rail}>
    <div className={`flex min-h-dvh bg-[var(--shell-ground)] ${at.root}`}>
      {side}
      <div className={`flex min-w-0 flex-1 flex-col ${at.settle} ${at.gap}`}>
        <div className={`flex min-h-0 min-w-0 flex-1 flex-col bg-[var(--shell-body)] ${at.box} ${at.settle}`}>
          {children}
        </div>
      </div>
      {/* Its 12px above and below are the rail's own, so a panel only ever moves sideways; the canvas, whose body has no ground round it, has none. */}
      <div ref={setRail} className={`hidden ${at.rail}`} />
    </div>
    </ShellRailContext>
  );
}
