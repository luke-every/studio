const CURRENT = "studio:page";
const PREVIOUS = "studio:came-from";

/**
 * Remembers the studio page before this one, in this tab. A prototype's own pages add to the browser's history as it is used
 * (each screen it moves to), so Back can't be left to the history: it would step back through the prototype. Kept in
 * `sessionStorage` so it also holds across a full page load.
 */
export function trackPage(pathname: string) {
  try {
    const was = sessionStorage.getItem(CURRENT);
    if (was && was !== pathname) sessionStorage.setItem(PREVIOUS, was);
    sessionStorage.setItem(CURRENT, pathname);
  } catch {
    // Not kept: Back goes to the fallback.
  }
}

/** The studio page this one was opened from, if it is known. */
export function cameFrom() {
  try {
    return sessionStorage.getItem(PREVIOUS);
  } catch {
    return null;
  }
}
