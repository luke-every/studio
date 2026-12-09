import type { NextRequest } from "next/server";

import { linkSecret } from "@/lib/link-secret";

/**
 * The Mac app's first run: for anyone who knows the studio password, the settings a studio on their Mac shares with this one. The key
 * links are signed with (so a link made on the Mac opens here), and the tokens for Slack and Storyblok. GitHub is not among them: each
 * person signs in to GitHub in the app as themselves. Like the installer's bundle, nothing is handed out unless a password is set.
 */
export async function GET(request: NextRequest) {
  const say = (message: string, status: number) =>
    new Response(message, { status, headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store" } });

  const password = process.env.STUDIO_PASSWORD?.trim();
  if (!password) return say("The studio has no password yet, so it hands nothing out.", 403);
  if (request.headers.get("x-studio-password")?.trim() !== password) return say("Wrong or missing studio password.", 401);

  const settings: Record<string, string> = { STUDIO_LINK_KEY: linkSecret() };
  for (const key of ["SLACK_BOT_TOKEN", "STORYBLOK_TOKEN"]) {
    const value = process.env[key]?.trim();
    if (value) settings[key] = value;
  }
  return Response.json(settings, { headers: { "cache-control": "no-store" } });
}
