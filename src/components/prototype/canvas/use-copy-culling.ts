import { useRef, useLayoutEffect, useCallback, useEffect } from "react";
import { useCopiesChoice, useScreenKindLabels } from "@/lib/screen-copies";
import { FLAT_BELOW } from "./constants";
import type { CanvasCamera } from "@/lib/canvas-camera";

/** Which copies are drawn: only those in view, and flat (no blurs, no scrolling) while moving or far out. */
export function useCopyCulling({ boxRef, camera }: {
  boxRef: React.RefObject<HTMLDivElement | null>;
  camera: CanvasCamera;
}) {
  const worldEl = useRef<HTMLDivElement>(null);
  // Whether screens are drawn as static copies of their pages (lib/screen-copies.ts) instead of the pages running. Only while developing, for now.
  const [copiesChosen] = useCopiesChoice();
  const [kindLabels] = useScreenKindLabels();
  useLayoutEffect(() => {
    camera.attach({ world: worldEl.current, grid: boxRef.current, gridStep: 24 }, Math.max(window.innerWidth, window.innerHeight));
    return () => camera.detach();
  }, [boxRef, camera]);
  // A copy that is well out of the window isn't drawn: the browser builds a layer for everything that is drawn, which for fifty copies is most of what a pan costs.
  // Told by the camera each frame, and after anything else is drawn (a screen moved, a copy arrived). A margin of two windows on every side has it drawn before it is seen, even when a fast zoom out brings in a lot at once.
  // The screens' boxes are read once per render (not per frame), so a camera frame is arithmetic and then, only for a copy that crossed the edge, a write.
  // Whether the copies are drawn without their blurs just now: see the effect that sets it.
  const flat = useRef(false);
  const cullBoxes = useRef<{ copy: HTMLElement; left: number; top: number; right: number; bottom: number; out: boolean }[]>([]);
  const readCullBoxes = useCallback(() => {
    const world = worldEl.current;
    const boxes: typeof cullBoxes.current = [];
    if (world)
      for (const screen of world.querySelectorAll<HTMLElement>(":scope > [data-screen]")) {
        const copy = screen.firstElementChild;
        if (!(copy instanceof HTMLElement) || !copy.hasAttribute("data-copy")) continue;
        const { offsetLeft: left, offsetTop: top } = screen;
        boxes.push({ copy, left, top, right: left + screen.offsetWidth, bottom: top + screen.offsetHeight, out: copy.style.visibility === "hidden" });
        // A copy come since the canvas went flat (see below) is flat too.
        copy.toggleAttribute("data-moving", flat.current);
      }
    cullBoxes.current = boxes;
  }, []);
  // Reads where the camera and the window are each time it runs: they are never what it depends on.
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const cullCopies = useCallback(() => {
    const win = boxRef.current;
    if (!win) return;
    const { x, y, scale } = camera.current;
    // Half a window beyond each edge: what is further off is not drawn.
    const left = (-x - win.clientWidth * 0.5) / scale;
    const top = (-y - win.clientHeight * 0.5) / scale;
    const right = (-x + win.clientWidth * 1.5) / scale;
    const bottom = (-y + win.clientHeight * 1.5) / scale;
    const changed: typeof cullBoxes.current = [];
    const boxes = cullBoxes.current;
    for (let i = 0; i < boxes.length; i++) {
      const one = boxes[i];
      const out = one.left > right || one.right < left || one.top > bottom || one.bottom < top;
      if (out !== one.out) {
        // Kept in place, not copied: this runs every frame of a pan.
        cullBoxes.current[i].out = out;
        changed.push(one);
      }
    }
    // Hidden, and skipped: `visibility` alone still has the browser walk all of an off-screen copy's thousand elements every frame of a pan, which with
    // a hundred screens was most of the frame. `content-visibility` has it skip what is inside, keeping what it worked out for when it comes back.
    for (const one of changed) {
      one.copy.style.visibility = one.out ? "hidden" : "";
      one.copy.style.contentVisibility = one.out ? "hidden" : "";
    }
  }, [boxRef, camera]);
  useEffect(() => camera.subscribeFrame(cullCopies), [camera, cullCopies]);
  // Blurs (a backdrop blur, a blurred glow) are each a layer of their own, and every change on the page (a hover in the toolbar) has the browser plan its
  // layers again against every copy's elements: with a hundred screens of blurred badges that was 125ms a time, idle. So the copies are drawn without
  // them (the sheet in `dom-snapshot.ts` says how) while the canvas moves, and whenever it is zoomed out past FLAT_BELOW, where a few pixels of blur on
  // a screen drawn at half size are less than one; they are back when it is still and close. Every copy, culled or not, so one coming into view is right.
  useEffect(() => {
    let timer = 0;
    let moving = false;
    const update = () => {
      const on = moving || camera.current.scale < FLAT_BELOW;
      if (on === flat.current) return;
      flat.current = on;
      for (const one of cullBoxes.current) one.copy.toggleAttribute("data-moving", on);
    };
    update();
    const off = camera.subscribeFrame(() => {
      moving = true;
      update();
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        moving = false;
        update();
      }, 160);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, [camera]);
  return { copiesChosen, cullCopies, kindLabels, readCullBoxes, worldEl };
}
