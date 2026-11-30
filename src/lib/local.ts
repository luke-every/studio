import "server-only";

import type { NextRequest } from "next/server";

/**
 * Whether this is the studio running on somebody's machine (working copies, dev servers, the terminal) and not a deployment.
 *
 * Said outright when it can be: `STUDIO_LOCAL=1` (what the desktop app sets) or `STUDIO_LOCAL=0`. Left unsaid, it is the old
 * rule, "not a production build", so `npm run dev` still works with nothing set. On Vercel it is never on, whatever else is set.
 */
export const workingCopiesOn = () => {
  if (process.env.VERCEL) return false;
  if (process.env.STUDIO_LOCAL) return process.env.STUDIO_LOCAL === "1";
  return process.env.NODE_ENV !== "production";
};

/**
 * Whether a request may use a route that only exists on this machine: this must be the local studio, and a browser that says where
 * the request comes from must say it is this address (so another website's page can't use it). A request that says nothing is a script
 * or a plain address typed in, which is allowed.
 *
 * It keeps other websites out. It does not keep other computers out: anything that can reach the port can leave the header off or
 * make one up. What does that is where the studio listens (this machine only).
 */
export function localRequest(request: NextRequest): boolean {
  if (!workingCopiesOn()) return false;
  const origin = request.headers.get("origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === request.headers.get("host");
  } catch {
    return false;
  }
}
