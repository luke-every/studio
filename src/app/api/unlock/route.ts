import { NextResponse, type NextRequest } from "next/server";

import { unlock } from "@/lib/gate";

/**
 * Says the word at the door. A route rather than a server action because a
 * server action that sets a cookie re-renders the page it was called from,
 * and the door page leaves as soon as it is open, cutting the welcome short.
 *
 * Wrong guesses are slowed and counted per address, so the word can't be tried thousands of times a minute.
 * The count is kept in memory, so on Vercel it is per server instance: it makes guessing slow, not impossible.
 */
const TRIES = 8;
const WINDOW = 15 * 60_000;
const failures = new Map<string, { count: number; first: number }>();

export async function POST(request: NextRequest) {
  const who = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  const now = Date.now();
  const past = failures.get(who);
  if (past && now - past.first > WINDOW) failures.delete(who);
  if ((failures.get(who)?.count ?? 0) >= TRIES) return NextResponse.json({ ok: false }, { status: 429 });

  const body = (await request.json().catch(() => null)) as { password?: unknown } | null;
  const opened = await unlock(typeof body?.password === "string" ? body.password : "");
  if (opened) {
    failures.delete(who);
    return NextResponse.json({ ok: true });
  }

  if (failures.size > 1000) failures.clear();
  const seen = failures.get(who);
  failures.set(who, { count: (seen?.count ?? 0) + 1, first: seen?.first ?? now });
  await new Promise((resolve) => setTimeout(resolve, 1000));
  return NextResponse.json({ ok: false }, { status: 401 });
}
