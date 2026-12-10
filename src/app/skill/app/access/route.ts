import type { NextRequest } from "next/server";

import { askAccess } from "@/lib/registry/access";

/**
 * The Mac app's setup, for someone signed in to GitHub who can't open the studio's repositories yet: it asks to be let in. Who is asking
 * is whoever GitHub says their sign-in belongs to (it is sent, used once and not kept), so nobody can ask in someone else's name, and
 * nothing else is needed: asking lets nobody in. The ask
 * waits in the notifications for someone who can let them in (src/lib/registry/access.ts).
 */
export async function POST(request: NextRequest) {
  const say = (message: string, status: number) =>
    new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

  const body = (await request.json().catch(() => null)) as { token?: unknown } | null;
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  if (!token) return say("No GitHub sign-in was sent.", 400);
  const user = await fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
    cache: "no-store",
  });
  if (!user.ok) return say("GitHub didn't recognise that sign-in.", 401);
  const { login, name } = (await user.json()) as { login: string; name: string | null };

  await askAccess(login, name ?? login);
  return say("Asked.", 200);
}
