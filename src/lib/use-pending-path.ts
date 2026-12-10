"use client";

import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";

/** The studio's own pages: a click on a link to one of these is a move inside the studio (not a file, a share page or a download). */
const STUDIO_PAGE = /^\/(prototypes\/.+|teams\/.+|archive|collaborate|components|design-qa(\/.*)?|design-system|feedback|live|me|notifications|pulse|search|settings|storybook)?\/?$/;
/** A link that went nowhere (something stopped it) is let go of after this long. */
const GIVE_UP_MS = 10_000;

/**
 * Where a click is taking the studio, from the moment of the click until the page is there: a page can take a moment to come (the
 * studio on a Mac makes each page the first time it is asked for, and fetches nothing ahead), and the shell shows its skeleton
 * meanwhile instead of leaving the old page up as if nothing happened. Null when nothing is on its way.
 */
export function usePendingPath() {
  const pathname = usePathname();
  const [pending, setPending] = useState<{ from: string; to: string } | null>(null);

  useEffect(() => {
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
      if (!(link instanceof HTMLAnchorElement) || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
      // A switch that must feel instant (the phone's tabs): no skeleton in front of it, the page it is on stays until the next is there.
      if (link.closest("[data-instant]")) return;
      const to = new URL(link.href);
      if (to.origin !== window.location.origin || to.pathname === window.location.pathname || !STUDIO_PAGE.test(to.pathname)) return;
      setPending({ from: window.location.pathname, to: to.pathname });
    };
    const onBack = () => setPending(null);
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onBack);
    return () => {
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onBack);
    };
  }, []);

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(() => setPending(null), GIVE_UP_MS);
    return () => window.clearTimeout(timer);
  }, [pending]);

  // Once the address has changed the page is there, and nothing is pending.
  if (pending && pending.from !== pathname) setPending(null);
  return pending && pending.from === pathname ? pending.to : null;
}
