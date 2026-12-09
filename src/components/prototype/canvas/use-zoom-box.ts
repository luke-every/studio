import { useState, useEffect } from "react";
import { MAX_ZOOM, MIN_ZOOM } from "./constants";
import type { CanvasCamera } from "@/lib/canvas-camera";

/** The zoom tool: on while Z is held, and zooming to the boxRef drawn with it. */
export function useZoomBox({ boxRef, camera, size, touch }: {
  boxRef: React.RefObject<HTMLDivElement | null>;
  camera: CanvasCamera;
  size: { width: number; height: number; } | null;
  touch: (value: boolean) => void;
}) {
  // Z held: a drag draws a boxRef, and letting go puts the view there at once.
  const [zooming, setZooming] = useState(false);
  const [marquee, setMarquee] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null);
  useEffect(() => {
    const hold = (on: boolean) => {
      setZooming(on);
      if (!on) setMarquee(null);
    };
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key.toLowerCase() !== "z" || event.metaKey || event.ctrlKey || event.altKey || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      // A canvas that is closed stays loaded out of sight: its keys are not for it then.
      if (boxRef.current?.closest("[inert]")) return;
      if (!event.repeat) hold(true);
    };
    const up = (event: KeyboardEvent) => event.key.toLowerCase() === "z" && hold(false);
    const away = () => hold(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
  }, [boxRef]);
  const zoomTo = (area: { x: number; y: number; x2: number; y2: number }) => {
    const width = Math.abs(area.x2 - area.x);
    const height = Math.abs(area.y2 - area.y);
    if (!size || width < 4 || height < 4) return false;
    const now = camera.target;
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, now.scale * Math.min(size.width / width, size.height / height)));
    // The middle of the boxRef, in the canvas's own units, goes to the middle of the window.
    const centre = { x: (Math.min(area.x, area.x2) + width / 2 - now.x) / now.scale, y: (Math.min(area.y, area.y2) + height / 2 - now.y) / now.scale };
    touch(true);
    camera.set({ scale, x: size.width / 2 - centre.x * scale, y: size.height / 2 - centre.y * scale });
    return true;
  };
  return { marquee, setMarquee, zoomTo, zooming };
}
