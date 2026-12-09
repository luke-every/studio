"use client";

import { StudioStar } from "@/components/ui/studio-star";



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
          {/* Turns; with reduced motion it holds still and only its sheen drifts. */}
          <StudioStar className="size-16" running={loadingScreens} />
          <span className="text-14 text-foreground-muted">{saying}</span>
        </div>
      </div>
    </>
  );
}
