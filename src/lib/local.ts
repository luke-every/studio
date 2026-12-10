import "server-only";

import type { NextRequest } from "next/server";

import { workingCopiesOn } from "./local-mode";

export { workingCopiesOn };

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
