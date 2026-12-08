"use client";

import type { CanvasShape } from "@/lib/canvas-saved";

/** What is being drawn, as it is drawn: the lasso, a text's box, a frame's, a shape's, a path's points. */
export function DrawingPreviews({ addFrame, addShape, addText, finishPath, framing, lasso, penAt, penned, pulledTo, setFraming, setPenAt, setPenned, setSketch, shaping, sketch, texting }: {
  addFrame: (area: { x: number; y: number; x2: number; y2: number; }) => void;
  addShape: (kind: CanvasShape, area: { x: number; y: number; x2: number; y2: number; }) => void;
  addText: (clientX: number, clientY: number) => void;
  finishPath: (closed: boolean) => void;
  framing: boolean;
  lasso: { x: number; y: number; x2: number; y2: number; } | null;
  penAt: { x: number; y: number; } | null;
  penned: { x: number; y: number; }[];
  pulledTo: (from: { x: number; y: number; }, x: number, y: number, locked: boolean, line: boolean) => { x2: number; y2: number; };
  setFraming: React.Dispatch<React.SetStateAction<boolean>>;
  setPenAt: React.Dispatch<React.SetStateAction<{ x: number; y: number; } | null>>;
  setPenned: React.Dispatch<React.SetStateAction<{ x: number; y: number; }[]>>;
  setSketch: React.Dispatch<React.SetStateAction<{ x: number; y: number; x2: number; y2: number; } | null>>;
  shaping: CanvasShape | null;
  sketch: { x: number; y: number; x2: number; y2: number; } | null;
  texting: boolean;
}) {
  return (
    <>
      {lasso ? (
        <div
          style={{ left: Math.min(lasso.x, lasso.x2), top: Math.min(lasso.y, lasso.y2), width: Math.abs(lasso.x2 - lasso.x), height: Math.abs(lasso.y2 - lasso.y), background: "var(--selection-muted)" }}
          className="pointer-events-none absolute border border-[var(--selection)]"
        />
      ) : null}
      {texting ? (
        <div
          // Over everything: the click is the text's, and nothing under it (a screen, a pan, a pick) hears it.
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => {
            event.stopPropagation();
            addText(event.clientX, event.clientY);
          }}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          style={{ zIndex: "var(--z-sticky)" }}
          className="absolute inset-0 cursor-text"
        />
      ) : null}
      {framing ? (
        <div
          // Over everything, so the drag is the frame's and nothing under it hears it.
          onPointerDown={(event) => {
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            const rect = event.currentTarget.getBoundingClientRect();
            const [x, y] = [event.clientX - rect.left, event.clientY - rect.top];
            setSketch({ x, y, x2: x, y2: y });
          }}
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setSketch((now) => (now ? { ...now, ...pulledTo(now, event.clientX - rect.left, event.clientY - rect.top, event.shiftKey, shaping === "line" || shaping === "arrow") } : now));
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            if (sketch) addFrame(sketch);
            setSketch(null);
            setFraming(false);
          }}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          style={{ zIndex: "var(--z-sticky)" }}
          className="absolute inset-0 cursor-crosshair"
        >
          {sketch ? (
            <div
              style={{ left: Math.min(sketch.x, sketch.x2), top: Math.min(sketch.y, sketch.y2), width: Math.abs(sketch.x2 - sketch.x), height: Math.abs(sketch.y2 - sketch.y), background: "var(--selection-muted)" }}
              className="pointer-events-none absolute border border-[var(--selection)]"
            />
          ) : null}
        </div>
      ) : null}
      {shaping && shaping !== "path" ? (
        <div
          // Over everything, as the frame tool's is: the drag is the shape's.
          onPointerDown={(event) => {
            event.stopPropagation();
            event.currentTarget.setPointerCapture(event.pointerId);
            const rect = event.currentTarget.getBoundingClientRect();
            const [x, y] = [event.clientX - rect.left, event.clientY - rect.top];
            setSketch({ x, y, x2: x, y2: y });
          }}
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setSketch((now) => (now ? { ...now, ...pulledTo(now, event.clientX - rect.left, event.clientY - rect.top, event.shiftKey, shaping === "line" || shaping === "arrow") } : now));
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            if (sketch) addShape(shaping, sketch);
            setSketch(null);
          }}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
          style={{ zIndex: "var(--z-sticky)" }}
          className="absolute inset-0 cursor-crosshair"
        >
          {sketch ? (
            shaping === "line" || shaping === "arrow" ? (
              <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
                <line x1={sketch.x} y1={sketch.y} x2={sketch.x2} y2={sketch.y2} stroke="var(--selection)" strokeWidth={1.5} />
              </svg>
            ) : (
              <div
                style={{ left: Math.min(sketch.x, sketch.x2), top: Math.min(sketch.y, sketch.y2), width: Math.abs(sketch.x2 - sketch.x), height: Math.abs(sketch.y2 - sketch.y), background: "var(--selection-muted)", borderRadius: shaping === "ellipse" ? "50%" : undefined, clipPath: shaping === "polygon" ? "polygon(50% 0, 100% 100%, 0 100%)" : undefined }}
                className="pointer-events-none absolute border border-[var(--selection)]"
              />
            )
          ) : null}
        </div>
      ) : null}
      {shaping === "path" ? (
        <div
          // Each click is a point; a click back on the first closes the shape, and Enter or a double-click leaves it open.
          onPointerDown={(event) => event.stopPropagation()}
          onPointerMove={(event) => {
            const rect = event.currentTarget.getBoundingClientRect();
            setPenAt({ x: event.clientX - rect.left, y: event.clientY - rect.top });
          }}
          onPointerUp={(event) => {
            event.stopPropagation();
            const rect = event.currentTarget.getBoundingClientRect();
            const point = { x: event.clientX - rect.left, y: event.clientY - rect.top };
            const first = penned[0];
            if (first && penned.length >= 3 && Math.hypot(point.x - first.x, point.y - first.y) <= 8) return finishPath(true);
            setPenned((now) => [...now, point]);
          }}
          onDoubleClick={(event) => {
            event.stopPropagation();
            // The two clicks of the double-click each added a point at the same place: one goes.
            setPenned((now) => (now.length > 1 ? now.slice(0, -1) : now));
            finishPath(false);
          }}
          onClick={(event) => event.stopPropagation()}
          style={{ zIndex: "var(--z-sticky)" }}
          className="absolute inset-0 cursor-crosshair"
        >
          <svg aria-hidden className="pointer-events-none absolute inset-0 size-full overflow-visible">
            <polyline points={[...penned, ...(penAt ? [penAt] : [])].map((point) => `${point.x},${point.y}`).join(" ")} fill="none" stroke="var(--selection)" strokeWidth={1.5} />
            {penned.map((point, index) => (
              <circle key={index} cx={point.x} cy={point.y} r={index === 0 ? 4 : 3} fill="var(--selection-foreground)" stroke="var(--selection)" strokeWidth={1.5} />
            ))}
          </svg>
        </div>
      ) : null}
    </>
  );
}
