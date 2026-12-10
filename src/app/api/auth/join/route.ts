import { NextResponse, type NextRequest } from "next/server";

import { isMember, studioPerson } from "@/lib/members";
import { askAccess } from "@/lib/registry/access";
import { ASKING_COOKIE, openSession, sealSession, SESSION_COOKIE, sessionCookie } from "@/lib/session";

/**
 * Someone signed in to GitHub who isn't in the studio yet. `{ ask: true }` asks to join (it waits in the notifications to be allowed);
 * without it, it looks again: once they're let in they get a session, and `in` says so.
 */
export async function POST(request: NextRequest) {
  const asking = await openSession(request.cookies.get(ASKING_COOKIE)?.value);
  if (!asking) return NextResponse.json({ error: "Sign in with GitHub again." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { ask?: unknown } | null;
  if (body?.ask === true) await askAccess(asking.login, asking.name);

  if (!(await isMember(asking.login))) return NextResponse.json({ in: false });
  const sealed = await sealSession(await studioPerson(asking));
  if (!sealed) return NextResponse.json({ in: false });
  const response = NextResponse.json({ in: true });
  response.cookies.delete(ASKING_COOKIE);
  response.cookies.set({ name: SESSION_COOKIE, ...sessionCookie(sealed) });
  return response;
}
