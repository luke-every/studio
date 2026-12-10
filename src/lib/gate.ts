import "server-only";

import { cookies } from "next/headers";
import type { NextRequest } from "next/server";

import { doorOn, openSession, sameText, SESSION_COOKIE, studioKey } from "./session";

/**
 * The door, for what isn't a page: someone signed in (the session cookie), or a script or the Mac app sending the studio's key as
 * `x-studio-password` (the header keeps its old name, so the skills already installed go on working). With no door (a studio on a Mac),
 * everything is open, as it always was there.
 */
export async function allowed(request: NextRequest): Promise<boolean> {
  if (!doorOn()) return true;
  const key = studioKey();
  const given = request.headers.get("x-studio-password")?.trim();
  if (key && given && sameText(given, key)) return true;
  return Boolean(await openSession(request.cookies.get(SESSION_COOKIE)?.value));
}

/** Whether whoever is asking is in: for a page or server action that has no request to hand. */
export async function isUnlocked(): Promise<boolean> {
  if (!doorOn()) return true;
  return Boolean(await openSession((await cookies()).get(SESSION_COOKIE)?.value));
}
