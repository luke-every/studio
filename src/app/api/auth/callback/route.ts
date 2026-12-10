import { NextResponse, type NextRequest } from "next/server";

import { githubAccount, isMember, studioPerson } from "@/lib/members";
import { ASKING_COOKIE, destination, sealSession, SESSION_COOKIE, sessionCookie } from "@/lib/session";

/**
 * GitHub sends them back here. Their sign-in is swapped for who they are (the token is used once and not kept): someone in the studio
 * gets a session and goes where they were headed; anyone else goes back to the door, to ask to join.
 */
export async function GET(request: NextRequest) {
  const back = (problem: string, next = "/") => NextResponse.redirect(new URL(`/unlock?problem=${problem}&next=${encodeURIComponent(next)}`, request.url));
  let kept: { state?: string; next?: string } = {};
  try {
    kept = JSON.parse(request.cookies.get("studio.oauth")?.value ?? "{}");
  } catch {
    // An old or broken cookie: start again.
  }
  const next = destination(kept.next ?? null);
  const code = request.nextUrl.searchParams.get("code");
  if (!code || !kept.state || kept.state !== request.nextUrl.searchParams.get("state")) return back("github", next);

  const exchanged: { access_token?: string } = await fetch("https://github.com/login/oauth/access_token", {
    method: "POST",
    headers: { accept: "application/json", "content-type": "application/json" },
    body: JSON.stringify({
      client_id: process.env.STUDIO_GITHUB_CLIENT_ID?.trim(),
      client_secret: process.env.STUDIO_GITHUB_CLIENT_SECRET?.trim(),
      code,
      redirect_uri: new URL("/api/auth/callback", request.nextUrl.origin).toString(),
    }),
    cache: "no-store",
  })
    .then((response) => (response.ok ? response.json() : {}))
    .catch(() => ({}));
  const account = exchanged.access_token ? await githubAccount(exchanged.access_token) : null;
  if (!account) return back("github", next);

  const member = await isMember(account.login);
  // Someone asking is kept for a day: long enough to be let in while the page is open.
  const days = member ? undefined : 1;
  const sealed = await sealSession(member ? await studioPerson(account) : account, days);
  if (!sealed) return back("setup", next);

  const response = NextResponse.redirect(new URL(member ? next : `/unlock?ask=1&next=${encodeURIComponent(next)}`, request.url));
  response.cookies.delete("studio.oauth");
  response.cookies.set({ name: member ? SESSION_COOKIE : ASKING_COOKIE, ...sessionCookie(sealed, days) });
  return response;
}
