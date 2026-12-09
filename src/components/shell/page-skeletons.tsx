/** A page's places held while it comes: tiles for the studio's lists, a heading and a frame for a prototype. */
export function TilesSkeleton() {
  return (
    <div aria-hidden className="grid w-full grid-cols-1 gap-y-8 px-5 pb-8 pt-2 sm:grid-cols-2 sm:gap-x-4 sm:px-8 md:grid-cols-3 md:gap-x-6 md:gap-y-10">
      {[0, 1, 2].map((tile) => (
        <div key={tile} className="flex flex-col gap-4">
          <div className="pulse-soft h-80 rounded-[var(--r-tile)] bg-surface md:h-[var(--tile-height)]" />
          <div className="pulse-soft h-4 w-1/3 rounded-[var(--r-tag)] bg-surface" />
        </div>
      ))}
    </div>
  );
}

export function PrototypeSkeleton() {
  return (
    <div role="status" aria-label="Opening the prototype" className="mx-auto flex w-full max-w-5xl flex-col gap-6 px-6 py-10">
      <span aria-hidden className="pulse-soft h-6 w-48 rounded-[var(--r-control)] bg-surface-hover" />
      <span aria-hidden className="pulse-soft h-[min(32rem,60dvh)] w-full rounded-[var(--r-lg)] bg-surface-hover" />
    </div>
  );
}

/** The skeleton for a page by its address. */
export function PageSkeleton({ path }: { path: string }) {
  return /^\/prototypes\/[^/]+\/?$/.test(path) ? <PrototypeSkeleton /> : <TilesSkeleton />;
}
