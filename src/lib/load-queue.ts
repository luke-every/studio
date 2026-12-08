/**
 * Which screens may load their page to be copied, and when (used by `useLoadTurn` in screen-copies.ts). One screen of each address loads it, a few addresses
 * at a time, lowest rank (nearest the view) first; the others wait. A turn is held until the screen leaves the queue (it has its copy), or for `turnMs` at
 * most, so a page that never answers doesn't hold the rest up.
 */
type Waiter = { src: string; rank: () => number; wake: () => void };

export function loadQueue(atOnce: number, turnMs: number) {
  const waiting = new Set<Waiter>();
  const loading = new Map<string, Waiter>();
  const next = () => {
    const queue = [...waiting].sort((a, b) => a.rank() - b.rank());
    for (const one of queue) {
      if (loading.size >= atOnce) return;
      if (loading.has(one.src)) continue;
      waiting.delete(one);
      loading.set(one.src, one);
      one.wake();
    }
  };
  /** Waits for a turn to load `src`; `wake` is called when it is this one's. Gives back how to leave the queue, or give the turn up. */
  return (src: string, rank: () => number, wake: () => void) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const me: Waiter = {
      src,
      rank,
      wake: () => {
        wake();
        timer = setTimeout(() => {
          if (loading.get(src) === me) loading.delete(src);
          next();
        }, turnMs);
      },
    };
    waiting.add(me);
    next();
    return () => {
      clearTimeout(timer);
      waiting.delete(me);
      if (loading.get(src) !== me) return;
      loading.delete(src);
      next();
    };
  };
}
