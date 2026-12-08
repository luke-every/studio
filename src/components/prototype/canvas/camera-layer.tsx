import { useEffect, useLayoutEffect, useReducer, useRef } from "react";
import { flushSync } from "react-dom";
import { CanvasCamera, type View as CameraView } from "@/lib/canvas-camera";

/**
 * What has to follow the view as it moves (names, arrows, pins, handles, the cards at a pin), without the whole canvas, and every screen on it, being drawn again
 * for each step of a pan or zoom.
 *
 * Plain, it is drawn again each camera frame, before the browser paints, so it is never a frame behind the world. With `follow` it is drawn once and then carried
 * by the camera like the world is: one transform on the layer, from where the view was when it was drawn to where it is, which is exact for a pan and moves
 * everything together for a zoom. No React in the frame at all. It is drawn again (and the transform put back) when the view has stopped, or when a zoom has
 * carried it so far that what is meant to stay one size (a name, a handle) would show as stretched. Not for what is placed against the window (`position: fixed`),
 * which a transform would take its place from.
 */
export function CameraLayer({ camera, render, follow = false, idle = false, level }: { camera: CanvasCamera; render: () => React.ReactNode; follow?: boolean; /** Has nothing to draw: it isn't drawn again as the camera moves. */ idle?: boolean; /** What the layer shows at a zoom, as a string: drawn again the moment that changes (a name that appears at a size). */ level?: (scale: number) => string }) {
  const [, again] = useReducer((n: number) => n + 1, 0);
  const layer = useRef<HTMLDivElement>(null);
  // The view it was drawn from: the target, which is what `render` reads.
  const drawn = useRef<CameraView>(camera.target);
  // The `--k` last written: a pan leaves it at 1 and so writes nothing, which would otherwise make the browser look at every style under the layer each frame.
  const sent = useRef(1);
  useLayoutEffect(() => {
    sent.current = 1;
    drawn.current = { ...camera.target };
    layer.current?.style.removeProperty("transform");
    layer.current?.style.removeProperty("--k");
  });
  // Read when a frame comes, so a new function each render doesn't make the layer subscribe again.
  const levelOf = useRef(level);
  useEffect(() => {
    levelOf.current = level;
  });
  useEffect(
    () =>
      idle ? undefined : camera.subscribeFrame((now) => {
        if (!follow) return void flushSync(again);
        const from = drawn.current;
        const k = now.scale / from.scale;
        const level = levelOf.current;
        if (Math.abs(k - 1) > 0.2 || (level && level(now.scale) !== level(from.scale))) return void flushSync(again);
        // On whole device pixels, as the world is, so words in it stay as sharp as they are at rest.
        const dpr = window.devicePixelRatio || 1;
        const snap = (value: number) => Math.round(value * dpr) / dpr;
        // What is to stay one size (a name) is told how far the layer is carried, and is scaled back by it.
        if (k !== sent.current) {
          sent.current = k;
          layer.current?.style.setProperty("--k", String(k));
        }
        layer.current?.style.setProperty("transform", `translate(${snap(now.x - from.x * k)}px, ${snap(now.y - from.y * k)}px) scale(${k})`);
      }),
    [camera, follow, idle],
  );
  if (!follow) return <>{render()}</>;
  return (
    <div ref={layer} style={{ transformOrigin: "0 0" }} className="pointer-events-none absolute inset-0">
      {render()}
    </div>
  );
}
