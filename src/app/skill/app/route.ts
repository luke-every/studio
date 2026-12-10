import type { NextRequest } from "next/server";

import { githubAccount, isMember } from "@/lib/members";
import { sameText, studioKey } from "@/lib/session";

/**
 * The Mac app's setup: the settings a studio on a Mac shares with this one, for someone in the studio. The key links are signed with
 * (so a link made on the Mac opens here, and the app's scripts can reach this studio), and the tokens for Slack and Storyblok. GitHub
 * is not among them: each person signs in to GitHub in the app as themselves.
 *
 * Who is asking is their GitHub sign-in (`authorization: Bearer`, used once and not kept), and they must be in the studio. A Mac set up
 * before there was sign-in sends the key it was given instead.
 */
export async function GET(request: NextRequest) {
  const say = (message: string, status: number) =>
    new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

  const key = studioKey();
  if (!key) return say("The studio has no key yet, so it hands nothing out.", 403);
  const given = request.headers.get("x-studio-password")?.trim();
  const token = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "").trim();
  if (!(given && sameText(given, key))) {
    const account = token ? await githubAccount(token) : null;
    if (!account) return say("Sign in to GitHub first.", 401);
    if (!(await isMember(account.login))) return say(`${account.login} isn't in the studio yet.`, 403);
  }

  const settings: Record<string, string> = { STUDIO_LINK_KEY: key };
  for (const name of ["SLACK_BOT_TOKEN", "STORYBLOK_TOKEN"]) {
    const value = process.env[name]?.trim();
    if (value) settings[name] = value;
  }
  return Response.json(settings, { headers: { "cache-control": "no-store" } });
}
