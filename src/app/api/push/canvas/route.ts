import { NextResponse, type NextRequest } from "next/server";

import { allowed } from "@/lib/gate";

import { carryCanvas } from "@/lib/registry/canvas";
import { userMessage } from "@/lib/registry/errors";

/**
 * /push gives the version it has just made a canvas: the one before it, with the one made on the designer's machine laid over it (see `carryCanvas`), so the version opens with its screens, flows and notes.
 * Authorised with the studio password, as /api/push is.
 */
export async function POST(request: NextRequest) {
  if (!(await allowed(request))) return NextResponse.json({ error: "Sign in to the studio, or send its key." }, { status: 401 });
  const body = (await request.json().catch(() => null)) as { slug?: unknown; version?: unknown; canvas?: unknown } | null;
  if (typeof body?.slug !== "string" || typeof body.version !== "string") {
    return NextResponse.json({ error: "A canvas needs a `slug` and a `version`." }, { status: 400 });
  }
  try {
    return NextResponse.json({ ok: true, carried: await carryCanvas(body.slug, body.version, body.canvas ?? null) });
  } catch (error) {
    return NextResponse.json({ error: userMessage(error, "The canvas couldn't be carried.") }, { status: 400 });
  }
}
