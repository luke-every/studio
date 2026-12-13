/**
 * A shared link before its page has arrived: the info beside the prototype and the prototype's frame, holding their
 * places in the page's own layout, so the link shows something at once and nothing moves when the page replaces it.
 */
export function ShareSkeleton() {
  return (
    <div role="status" aria-label="Opening" className="flex w-full flex-col gap-6 py-4 sm:px-8 lg:h-dvh lg:flex-row lg:gap-3 lg:bg-[var(--shell-ground)] lg:p-3">
      <div className="flex shrink-0 flex-col gap-3 px-4 sm:px-0 lg:w-80 lg:rounded-[var(--r-group)] lg:border lg:border-[var(--shell-border)] lg:bg-[var(--shell-body)] lg:p-8">
        <span aria-hidden className="pulse-soft h-6 w-48 rounded-[var(--r-control)] bg-surface-hover" />
        <span aria-hidden className="pulse-soft h-4 w-64 rounded-[var(--r-control)] bg-surface-hover" />
      </div>
      <span aria-hidden className="pulse-soft h-[min(40rem,70dvh)] w-full rounded-[var(--r-lg)] bg-surface-hover lg:h-full lg:flex-1 lg:rounded-[var(--r-group)] lg:border lg:border-[var(--shell-border)] lg:bg-[var(--shell-body)]" />
    </div>
  );
}
