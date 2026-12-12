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
  // The prototype page's own shape (PrototypeDetail, PrototypeFrame): one tile the height of the window, its bar (back and name, the view menu,
  // the actions) and the default phone in the middle, so the page arrives where the skeleton already is.
  const pill = "pulse-soft h-8 rounded-[var(--r-full)] bg-surface-hover";
  return (
    <div role="status" aria-label="Opening the prototype" className="flex w-full flex-col pb-4 pt-4 sm:px-4 lg:h-dvh lg:p-0">
      <div className="flex h-[var(--frame-height)] min-w-0 flex-1 flex-col rounded-[var(--r-tile)] bg-tile max-sm:rounded-none max-sm:px-6 max-sm:pb-14 max-sm:pt-8 lg:h-full lg:rounded-none lg:bg-transparent">
        <div aria-hidden className="grid min-h-16 items-center gap-3 max-sm:mb-2 max-sm:grid-cols-[auto_1fr_auto] sm:grid-cols-[1fr_auto_1fr] sm:px-8 sm:py-8">
          <div className="flex items-center gap-2">
            <span className={`${pill} w-8`} />
            <span className={`${pill} w-32`} />
          </div>
          <span className={`${pill} w-40 justify-self-center max-sm:hidden`} />
          <div className="flex items-center gap-2 justify-self-end">
            <span className={`${pill} w-8`} />
            <span className={`${pill} w-8`} />
            <span className={`${pill} w-20`} />
          </div>
        </div>
        <div className="flex min-h-0 flex-1 items-center justify-center sm:px-8 sm:pb-8">
          <span aria-hidden className="pulse-soft aspect-[390/844] h-full max-h-[844px] max-w-full rounded-[var(--r-device)] bg-surface-hover" />
        </div>
      </div>
    </div>
  );
}

/** The skeleton for a page by its address. */
export function PageSkeleton({ path }: { path: string }) {
  return /^\/prototypes\/[^/]+\/?$/.test(path) ? <PrototypeSkeleton /> : <TilesSkeleton />;
}
