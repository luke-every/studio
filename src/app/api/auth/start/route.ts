import { NextResponse, type NextRequest } from "next/server";

import { destination } from "@/lib/session";

/**
 * Sign in with GitHub: off to GitHub with Studio's app, asking for nothing but who they are. The state is kept in a short cookie, with
 * where they were headed, and checked when GitHub sends them back.
 */
export async function GET(request: NextRequest) {
  const client = process.env.STUDIO_GITHUB_CLIENT_ID?.trim();
  const next = destination(request.nextUrl.searchParams.get("next"));
  if (!client || !process.env.STUDIO_GITHUB_CLIENT_SECRET?.trim()) {
    return NextResponse.redirect(new URL(`/unlock?problem=setup&next=${encodeURIComponent(next)}`, request.url));
  }
  const state = crypto.randomUUID();
  const github = new URL("https://github.com/login/oauth/authorize");
  github.searchParams.set("client_id", client);
  github.searchParams.set("redirect_uri", new URL("/api/auth/callback", request.nextUrl.origin).toString());
  github.searchParams.set("state", state);
  github.searchParams.set("allow_signup", "false");
  const response = NextResponse.redirect(github);
  response.cookies.set("studio.oauth", JSON.stringify({ state, next }), { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  return response;
}
