"use client";

import { useEffect, useRef, useState } from "react";

/**
 * A setting the studio puts in a prototype's address, the page's language or a variant made in the studio, which the page can also take while it is
 * showing. Until the page on screen says it can (`{ type: "studio:can", what }`), a change changes the address and the page loads again. Once it has,
 * the address keeps the value it was loaded with and each change is posted to it instead (`{ type: message, value }`, null for none), so it changes in
 * place, scrolled where it is. A new document (`documentKey`) starts over from loading. Only the main frame counts (`iframe[data-frame]`), not a canvas.
 *
 * Returns the value to put in the address.
 */
export function useLiveParam(documentKey: string | undefined, value: string | null, what: string, message: string) {
  const [live, setLive] = useState<{ documentKey: string; loaded: string | null; window: Window; origin: string } | null>(null);
  if (live && live.documentKey !== documentKey) setLive(null);
  const latest = useRef({ documentKey, value });
  useEffect(() => {
    latest.current = { documentKey, value };
  });

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "studio:can" || event.data.what !== what || !event.source) return;
      const source = event.source as Window;
      const isMain = [...document.querySelectorAll<HTMLIFrameElement>("iframe[data-frame]")].some((frame) => frame.contentWindow === source);
      const { documentKey, value } = latest.current;
      if (!isMain || !documentKey) return;
      setLive({ documentKey, loaded: value, window: source, origin: event.origin && event.origin !== "null" ? event.origin : "*" });
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [what]);

  // Every change once live, and the one made between the page loading and saying it can.
  useEffect(() => {
    live?.window.postMessage({ type: message, value }, live.origin);
  }, [live, value, message]);

  return live ? live.loaded : value;
}
