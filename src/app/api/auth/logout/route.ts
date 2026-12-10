import { NextResponse } from "next/server";

import { SESSION_COOKIE } from "@/lib/session";

/** Signs out of this browser: the session goes, and the door is the next thing they see. */
export async function POST() {
  const response = NextResponse.json({ ok: true });
  response.cookies.delete(SESSION_COOKIE);
  return response;
}
