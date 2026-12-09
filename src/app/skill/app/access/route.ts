import type { NextRequest } from "next/server";

import { linkSecret } from "@/lib/link-secret";
import { askAccess } from "@/lib/registry/access";

/**
 * The Mac app's setup, for someone signed in to GitHub who can't open the studio's repositories yet: it asks to be let in. Who is asking
 * is whoever GitHub says their sign-in belongs to (it is sent, used once and not kept), so nobody can ask in someone else's name. The ask
 * waits in the notifications for someone who can let them in (src/lib/registry/access.ts).
 */
export async function POST(request: NextRequest) {
  const say = (message: string, status: number) =>
    new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

  // The studio password, or the key the app keeps once it has been given it (the same thing, on most studios).
  const given = request.headers.get("x-studio-password")?.trim();
  const password = process.env.STUDIO_PASSWORD?.trim();
  if (!password) return say("The studio has no password yet, so it takes no asks.", 403);
  if (!given || (given !== password && given !== linkSecret())) return say("Wrong or missing studio password.", 401);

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
