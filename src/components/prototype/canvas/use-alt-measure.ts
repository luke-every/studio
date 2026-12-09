import { useState, useEffect } from "react";
import type { CanvasCamera } from "@/lib/canvas-camera";

/** Alt held: where the pointer is on the canvas, followed as it moves, so the measures from what is selected show at once. */
export function useAltMeasure({ altNow: altNowRef, box: boxRef, camera, lastPointer: lastPointerRef }: {
  altNow: React.RefObject<boolean>;
  box: React.RefObject<HTMLDivElement | null>;
  camera: CanvasCamera;
  lastPointer: React.RefObject<{ x: number; y: number; } | null>;
}) {
  // Alt held: measures from what is selected to what the pointer is over, as Figma's redlines do (see `measured` below). The pointer's place is kept
  // as it moves (in the canvas's own units), so pressing Alt with it still shows at once.
  const [alt, setAlt] = useState(false);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const worldOf = (clientX: number, clientY: number) => {
    const rect = boxRef.current!.getBoundingClientRect();
    const now = camera.target;
    return { x: (clientX - rect.left - now.x) / now.scale, y: (clientY - rect.top - now.y) / now.scale };
  };
  useEffect(() => {
    const hold = (on: boolean) => {
      altNowRef.current = on;
      setAlt(on);
      if (on && lastPointerRef.current && boxRef.current) setCursor(worldOf(lastPointerRef.current.x, lastPointerRef.current.y));
    };
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Alt" || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      // A canvas that is closed stays loaded out of sight: its keys are not for it then.
      if (boxRef.current?.closest("[inert]")) return;
      if (!event.repeat) hold(true);
    };
    const up = (event: KeyboardEvent) => event.key === "Alt" && hold(false);
    const away = () => hold(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
    // `worldOf` only reads refs and the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  return { alt, cursor, setCursor, worldOf };
}
