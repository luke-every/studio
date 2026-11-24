/**
 * Which layer the pointer is over, kept outside React's state. As state it re-drew the whole canvas each time the pointer crossed from one layer
 * to the next, and on a canvas of hundreds of layers that is most of the time. Here only the layer it leaves and the one it enters hear of it.
 */
export type HoverStore = {
  get: () => string | null;
  /** The id, null for nothing, or a function of the id now (as React's setter takes). */
  set: (next: string | null | ((now: string | null) => string | null)) => void;
  /** Hears when this layer is entered or left. */
  subscribe: (id: string, listener: () => void) => () => void;
  /** Hears every change, for what shows the one hovered among many (the layers panel). */
  watch: (listener: () => void) => () => void;
};

export function createHoverStore(): HoverStore {
  let current: string | null = null;
  const listeners = new Map<string, Set<() => void>>();
  const everyone = new Set<() => void>();
  const tell = (id: string | null) => id && listeners.get(id)?.forEach((listener) => listener());
  return {
    get: () => current,
    set: (next) => {
      const value = typeof next === "function" ? next(current) : next;
      if (value === current) return;
      const was = current;
      current = value;
      tell(was);
      tell(value);
      everyone.forEach((listener) => listener());
    },
    watch: (listener) => {
      everyone.add(listener);
      return () => everyone.delete(listener);
    },
    subscribe: (id, listener) => {
      const set = listeners.get(id) ?? new Set();
      set.add(listener);
      listeners.set(id, set);
      return () => {
        set.delete(listener);
        if (!set.size) listeners.delete(id);
      };
    },
  };
}
