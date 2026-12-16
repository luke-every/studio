import { NextResponse, type NextRequest } from "next/server";

import { LOCAL_STUDIO } from "@/lib/local-mode";

/** Temporary: a page reports how long something took, and it is written to the studio's log. Only on this machine. */
export function GET(request: NextRequest) {
  if (!LOCAL_STUDIO) return new NextResponse("Not found.", { status: 404 });
  console.log("[diag]", Object.fromEntries(request.nextUrl.searchParams));
  return new NextResponse(null, { status: 204 });
}
