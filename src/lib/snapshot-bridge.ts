import { snapshotOfDocument } from "@/lib/dom-snapshot";

/**
 * Runs inside a prototype's own page (loaded there from the studio as `studio-snapshot.js`, see scripts/build-anchor.ts), for a page the studio can't
 * read from outside: it reads one box of itself, as a copy, to be handed to the studio.
 */
(window as unknown as { __studioSnapshot: unknown }).__studioSnapshot = (from: Element, options: { components?: string[] | null } = {}) =>
  snapshotOfDocument(document, window, document, { ...options, from, width: from.getBoundingClientRect().width });
