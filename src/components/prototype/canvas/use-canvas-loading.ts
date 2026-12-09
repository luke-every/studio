import { useState, useEffect } from "react";
import { LOADING_LINES, REVEAL_AT_MOST_MS } from "./constants";
import { perfOn } from "@/lib/canvas-perf";
import { isPiece } from "./helpers";
import type { Device } from "@/lib/phone";

/** Which screens have loaded, and when the canvas shows: after the loader has been up a while and the screens are laid out. */
export function useCanvasLoading({ copies, isDrawn }: {
  copies: { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }[];
  isDrawn: (id: string) => boolean;
}) {
  // Nothing is shown while the pages load: a quiet loader, then every screen arrives together, left to right, at the size it will stay.
  // That is once. A device switched on later has its screens put in place at once, each a breathing placeholder that
  // its page fades in over when it has loaded, so the room made for it is never blank; the rest stay as they are.
  const [readyIds, setReadyIds] = useState<ReadonlySet<string>>(new Set());
  const [saying] = useState(() => LOADING_LINES[Math.floor(Math.random() * LOADING_LINES.length)]);
  const [revealed, setRevealed] = useState(false);
  // The canvas is on show once it has measured its room and been fitted: each screen is there from then, as its placeholder, and gives way to its page as that arrives.
  const [laidOut, setLaidOut] = useState(false);
  // The loader is there for REVEAL_AT_MOST_MS at most: then the canvas is shown as it is, a screen still on its way as its breathing placeholder, its copy fading in when it comes.
  // Counted from when the loader appears (the canvas mounting), not from when it has measured itself.
  const [loaderFrom] = useState(() => performance.now());
  const [waited, setWaited] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setWaited(true), Math.max(0, REVEAL_AT_MOST_MS - (performance.now() - loaderFrom)));
    return () => window.clearTimeout(timer);
  }, [loaderFrom]);
  if (!revealed && waited && laidOut) {
    setRevealed(true);
    // eslint-disable-next-line react-hooks/purity -- only a log, under ?perf
    if (perfOn()) console.info(`[canvas] loader shown ${Math.round(performance.now() - loaderFrom)}ms`);
  }
  // A canvas with screens always gives its loader the whole REVEAL_AT_MOST_MS, however soon they are in, so it reads as taking its time to load; one of frames, words and components only (nothing to wait for) is shown at once.
  if (!revealed && copies.every((copy) => isPiece(copy.id))) {
    setRevealed(true);
  }
  // A text is there as soon as it is drawn. Everything else is a page: it is there once it has loaded.
  const arrived = (id: string) => isDrawn(id) || readyIds.has(id);
  // The loader is for a prototype's screens, which are placeholders until their pages are in. A canvas of frames, words and components has nothing to wait for.
  const loadingScreens = !revealed && copies.some((copy) => !isPiece(copy.id));
  const without = (ids: ReadonlySet<string>, id: string) => {
    if (!ids.has(id)) return ids;
    const next = new Set(ids);
    next.delete(id);
    return next;
  };
  return { arrived, laidOut, loadingScreens, readyIds, revealed, saying, setLaidOut, setReadyIds, without };
}
