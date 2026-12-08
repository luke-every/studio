"use client";

import { CLICK_ZOOM } from "./constants";

/** The zoom tool: a box dragged to zoom into, or a click to zoom in by a step. */
export function ZoomMarquee({ framing, marquee, setMarquee, zoomAt, zoomTo, zooming }: {
  framing: boolean;
  marquee: { x: number; y: number; x2: number; y2: number; } | null;
  setMarquee: React.Dispatch<React.SetStateAction<{ x: number; y: number; x2: number; y2: number; } | null>>;
  zoomAt: (px: number, py: number, factor: number, animate?: boolean) => void;
  zoomTo: (area: { x: number; y: number; x2: number; y2: number; }) => boolean;
  zooming: boolean;
}) {
  return (
    <>
      {zooming && !framing ? (
        <div
          // Over everything, so the drag is the box's and nothing under it (a screen, a pan, a pick) hears it.
          onPointerDown={(event) => {
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            const rect = event.currentTarget.getBoundingClientRect();
            const [x, y] = [event.clientX - rect.left, event.clientY - rect.top];
            setMarquee({ x, y, x2: x, y2: y });
          }}
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setMarquee((now) => (now ? { ...now, x2: event.clientX - rect.left, y2: event.clientY - rect.top } : now));
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            // A click without a drag zooms in a bit, round the point clicked.
            if (marquee && !zoomTo(marquee)) {
              const rect = event.currentTarget.getBoundingClientRect();
              zoomAt(event.clientX - rect.left, event.clientY - rect.top, CLICK_ZOOM);
            }
            setMarquee(null);
          }}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          style={{ zIndex: "var(--z-sticky)" }}
          className="absolute inset-0 cursor-zoom-in"
        >
          {marquee ? (
            <div
              style={{
                left: Math.min(marquee.x, marquee.x2),
                top: Math.min(marquee.y, marquee.y2),
                width: Math.abs(marquee.x2 - marquee.x),
                height: Math.abs(marquee.y2 - marquee.y),
                background: "var(--selection-muted)",
              }}
              className="pointer-events-none absolute border border-[var(--selection)]"
            />
          ) : null}
        </div>
      ) : null}
    </>
  );
}
