import { useMemo, useReducer, useEffect } from "react";
import { CanvasCamera } from "@/lib/canvas-camera";
import { MIN_ZOOM, MAX_ZOOM, LABEL_MIN_ZOOM } from "./constants";

/** The canvas's camera: where it looks and how far in, kept outside React and read as a view where something must be drawn again. */
export function useCanvasCamera() {
  // The camera owns the view and writes it to the world and the dot grid itself, once per frame (see lib/canvas-camera.ts); React
  // reads where it is, so everything drawn from the view still follows it. A glide is the browser's own transition, set by the camera.
  const camera = useMemo(
    () =>
      new CanvasCamera(
        { x: 0, y: 0, scale: 1 },
        {
          limits: { min: MIN_ZOOM, max: MAX_ZOOM },
          glideTransition: {
            world: "transform var(--dur-deliberate) var(--curve-standard)",
            grid: "background-position var(--dur-deliberate) var(--curve-standard), background-size var(--dur-deliberate) var(--curve-standard)",
          },
        },
      ),
    [],
  );
  // Read, never subscribed to: a step of a pan or zoom doesn't draw the canvas again. What has to follow the camera frame by frame is drawn by a `CameraLayer`;
  // what is only right once the view has stopped (the width of an outline in the world) is drawn again when it has.
  const view = useMemo(
    () => ({
      get x() {
        return camera.target.x;
      },
      get y() {
        return camera.target.y;
      },
      get scale() {
        return camera.target.scale;
      },
    }),
    [camera],
  );
  const labelled = (scale = view.scale) => scale >= LABEL_MIN_ZOOM;
  const [, drawAgain] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    let wait = 0;
    const off = camera.subscribeFrame(() => {
      window.clearTimeout(wait);
      wait = window.setTimeout(drawAgain, 120);
    });
    return () => {
      window.clearTimeout(wait);
      off();
    };
  }, [camera]);
  return { camera, labelled, view };
}
