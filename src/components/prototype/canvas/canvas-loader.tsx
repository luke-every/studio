"use client";



/** While the pages load: a quiet loader in the middle, which gives way as they arrive. */
export function CanvasLoader({ loadingScreens, saying }: {
  loadingScreens: boolean;
  saying: string;
}) {
  return (
    <>
      <div
        aria-live="polite"
        className={`pointer-events-none absolute inset-0 z-[var(--z-raised)] grid place-items-center transition-opacity duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${loadingScreens ? "" : "opacity-0"}`}
      >
        <div className="flex flex-col items-center gap-3">
          {/* Turns; with reduced motion it breathes instead, so it still says something is happening. */}
          <span aria-hidden className="spin size-7 text-foreground-muted">
            <svg viewBox="0 0 24 24" className="block size-full">
              <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity="0.2" strokeWidth="2.5" />
              <path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" />
            </svg>
          </span>
          <span className="text-14 text-foreground-muted">{saying}</span>
        </div>
      </div>
    </>
  );
}
