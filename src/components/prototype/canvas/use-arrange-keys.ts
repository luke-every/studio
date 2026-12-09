import { useEffect } from "react";

/** The keys that arrange what is selected: wrap in a frame, unwrap, auto layout, flip, bring forward and back, detach. */
export function useArrangeKeys({ actsNow: actsNowRef, autoLayout, autoLayoutNow: autoLayoutNowRef, box: boxRef, detachInstance, detachNow: detachNowRef, flipSelected, reorderSelected, selectedNow: selectedNowRef, unwrap, unwrapNow: unwrapNowRef, wrap, wrapNow: wrapNowRef }: {
  actsNow: React.RefObject<{ flipSelected: (what: "hidden" | "locked") => void; reorderSelected: (front: boolean) => void; }>;
  autoLayout: () => void;
  autoLayoutNow: React.RefObject<() => void>;
  box: React.RefObject<HTMLDivElement | null>;
  detachInstance: (key: string) => Promise<void>;
  detachNow: React.RefObject<() => void>;
  flipSelected: (what: "hidden" | "locked") => void;
  reorderSelected: (front: boolean) => void;
  selectedNow: React.RefObject<string | null>;
  unwrap: () => void;
  unwrapNow: React.RefObject<() => void>;
  wrap: (withLayout: boolean) => void;
  wrapNow: React.RefObject<(withLayout: boolean) => void>;
}) {
  useEffect(() => {
    wrapNowRef.current = wrap;
    unwrapNowRef.current = unwrap;
    detachNowRef.current = () => {
      const key = selectedNowRef.current;
      if (key) void detachInstance(key);
    };
    autoLayoutNowRef.current = autoLayout;
    actsNowRef.current = { flipSelected, reorderSelected };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || boxRef.current?.closest("[inert]") || event.repeat) return;
      if (event.code === "KeyG" && event.altKey && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        wrapNowRef.current(false);
      } else if (event.code === "KeyB" && event.altKey && (event.metaKey || event.ctrlKey)) {
        event.preventDefault();
        detachNowRef.current();
      } else if (event.code === "KeyG" && event.shiftKey && !event.altKey && (event.metaKey || event.ctrlKey)) {
        // Always the canvas's: the browser would take it for "find previous".
        event.preventDefault();
        unwrapNowRef.current();
      } else if (event.code === "KeyA" && event.shiftKey && !event.metaKey && !event.ctrlKey && !event.altKey) {
        autoLayoutNowRef.current();
      } else if ((event.code === "KeyH" || event.code === "KeyL") && event.shiftKey && !event.altKey && (event.metaKey || event.ctrlKey)) {
        // Hide and lock, as Figma has them: always the canvas's, the browser would open its history, or take the address bar.
        event.preventDefault();
        actsNowRef.current.flipSelected(event.code === "KeyH" ? "hidden" : "locked");
      } else if ((event.code === "BracketRight" || event.code === "BracketLeft") && !event.shiftKey && !event.altKey && !event.metaKey && !event.ctrlKey) {
        actsNowRef.current.reorderSelected(event.code === "BracketRight");
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [actsNowRef, autoLayoutNowRef, boxRef, detachNowRef, unwrapNowRef, wrapNowRef]);
  return {  };
}
