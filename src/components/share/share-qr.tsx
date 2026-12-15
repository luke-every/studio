"use client";

import { useMemo, useSyncExternalStore } from "react";

import { QrSkeleton } from "@/components/prototype/qr-skeleton";
import { qrPath } from "@/lib/qr";

/**
 * A QR code for this very page, so a phone that scans it opens the shared prototype; it sits in the Open menu. Themed with the `--qr-*` tokens.
 * `setup` (a review's) is the screen the prototype is on, as its query: the code carries it, so the phone opens on that screen.
 */
export function ShareQr({ setup, caption = true }: { setup?: string; /** The line above the code (it is left out where the code is shown as a picture). */ caption?: boolean }) {
  const href = useSyncExternalStore(
    () => () => {},
    () => {
      const url = new URL(window.location.href);
      url.hash = "";
      // A phone can't reach "localhost": on this machine's own address, the Mac's network name stands in (NEXT_PUBLIC_LOCAL_HOSTNAME, in .env.local only).
      const network = process.env.NEXT_PUBLIC_LOCAL_HOSTNAME;
      if (network && url.hostname === "localhost") url.hostname = network;
      if (setup !== undefined) {
        if (setup) url.searchParams.set("s", setup);
        else url.searchParams.delete("s");
      }
      return url.href;
    },
    () => "",
  );
  const { size, path } = useMemo(() => (href ? qrPath(href) : { size: 0, path: "" }), [href]);

  return (
    <div className="flex flex-col items-center gap-1.5 px-2 pb-2">
      {caption ? <p className="text-11 text-foreground-subtle">Scan to open on mobile</p> : null}
      <div className="rounded-[var(--r-control)] bg-[var(--qr-bg)] p-2">
        <div className="relative size-20 text-[var(--qr-fg)]">
          {href ? (
            <svg viewBox={`0 0 ${size} ${size}`} role="img" aria-label="Scan to open this prototype on your phone" shapeRendering="crispEdges" className="absolute inset-0 size-full">
              <path d={path} fill="currentColor" />
            </svg>
          ) : (
            <QrSkeleton />
          )}
        </div>
      </div>
    </div>
  );
}
