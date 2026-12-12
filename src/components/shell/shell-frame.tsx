import type { ReactNode } from "react";

/**
 * The studio's frame from a laptop up: the page is the darkest ground, the side nav stands straight on it (no bar, no line), and the
 * body is a lighter, rounded box set into it with 12px of room above, below and to the right. `bare` (a prototype) lets the body have the
 * width: the nav slides off the left (see `Sidebar`'s `away`) and the same 12px is left on every side. On a phone it is only a column.
 */
export function ShellFrame({ side, bare, children }: { side: ReactNode; bare: boolean; children: ReactNode }) {
  const settle = "lg:transition-[padding,border-radius,border-color] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] motion-reduce:lg:transition-none";
  return (
    <div className="flex min-h-dvh bg-surface-inset lg:h-dvh lg:overflow-hidden">
      {side}
      <div className={`flex min-w-0 flex-1 flex-col ${settle} ${bare ? "lg:p-3" : "lg:py-3 lg:pr-3"} lg:in-data-canvas:!p-0`}>
        <div
          className={`flex min-h-0 min-w-0 flex-1 flex-col bg-background lg:overflow-y-auto lg:rounded-[var(--r-group)] lg:border lg:border-border lg:in-data-canvas:!rounded-none lg:in-data-canvas:!border-transparent ${settle}`}
        >
          {children}
        </div>
      </div>
    </div>
  );
}
