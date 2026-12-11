import { NextResponse, type NextRequest } from "next/server";

import { isUnlocked } from "@/lib/gate";
import { userMessage } from "@/lib/registry/errors";
import { componentsOf } from "@/lib/registry/components";

/** The components a live version changes (new, or extended from production's), worked out from its folder each time. Local studio only: it reads the working folder. */
export async function GET(request: NextRequest) {
  if (!(await isUnlocked())) return NextResponse.json({ ok: false, error: "The studio is locked." }, { status: 401 });
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  if (!/^[\w-]+$/.test(slug)) return NextResponse.json({ ok: false, error: "That isn't a prototype." }, { status: 400 });
  try {
    return NextResponse.json({ ok: true, components: await componentsOf(slug) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: userMessage(error) }, { status: 500 });
  }
}
