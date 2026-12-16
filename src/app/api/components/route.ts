import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

import { NextResponse, type NextRequest } from "next/server";

import { isUnlocked } from "@/lib/gate";
import { userMessage } from "@/lib/registry/errors";
import { studioPath } from "@/lib/registry/local-prototypes";
import { componentsOf, readHandoff, saveHandoff, sinceHandoff, variantsOf, writeStageList } from "@/lib/registry/components";

/** The components a live version changes (new, or extended from production's), worked out from its folder each time. Local studio only: it reads the working folder. */
export async function GET(request: NextRequest) {
  if (!(await isUnlocked())) return NextResponse.json({ ok: false, error: "The studio is locked." }, { status: 401 });
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  if (!/^[\w-]+$/.test(slug)) return NextResponse.json({ ok: false, error: "That isn't a prototype." }, { status: 400 });
  try {
    // `?variants` is the options a handoff can be limited to.
    if (request.nextUrl.searchParams.has("variants")) return NextResponse.json({ ok: true, variants: await variantsOf(slug) });
    // `?handoff` is what was last handed off (when, by whom, with which variants), or nothing.
    if (request.nextUrl.searchParams.has("handoff")) {
      const last = await readHandoff(slug);
      return NextResponse.json({ ok: true, handoff: last ? { at: last.at, by: last.by, variants: last.variants } : null });
    }
    return NextResponse.json({ ok: true, ...(await componentsOf(slug)) });
  } catch (error) {
    return NextResponse.json({ ok: false, error: userMessage(error) }, { status: 500 });
  }
}

/**
 * Writes the list the prototype's stage draws a component alone from, before the playground asks it to. With `?prepare` (the workflow's Handoff to dev, limited to the variants named in `only`) it also works out
 * the components the prototype changes and keeps them in its `.studio` folder, dated. A push takes that file along beside the site (`components.json`) when it is there, for
 * developers, who open pushed versions and not this machine's folder.
 */
export async function POST(request: NextRequest) {
  if (!(await isUnlocked())) return NextResponse.json({ ok: false, error: "The studio is locked." }, { status: 401 });
  const slug = request.nextUrl.searchParams.get("slug") ?? "";
  if (!/^[\w-]+$/.test(slug)) return NextResponse.json({ ok: false, error: "That isn't a prototype." }, { status: 400 });
  try {
    // `?save` keeps the components as they are as what has been handed off, for the next update to compare with.
    if (request.nextUrl.searchParams.has("save")) {
      const handoff = await saveHandoff(slug, request.nextUrl.searchParams.get("by") ?? "", (request.nextUrl.searchParams.get("only") ?? "").split(",").filter(Boolean));
      return NextResponse.json({ ok: true, at: handoff.at });
    }
    await writeStageList(slug);
    // `?list` is the whole list as it is now, for a push that was not prepared: it takes it along, with each component's dummy content.
    if (request.nextUrl.searchParams.has("list")) return NextResponse.json({ ok: true, components: { at: new Date().toISOString(), ...(await componentsOf(slug)) } });
    if (!request.nextUrl.searchParams.has("prepare")) return NextResponse.json({ ok: true });
    const chosen = (request.nextUrl.searchParams.get("only") ?? "").split(",").filter(Boolean);
    const components = { at: new Date().toISOString(), ...(await componentsOf(slug, chosen)) };
    const file = studioPath(slug, "components.json");
    await mkdir(dirname(file), { recursive: true });
    // What the push takes along is always the whole list; an update only shows what changed since the last handoff.
    await writeFile(file, JSON.stringify(components));
    if (request.nextUrl.searchParams.has("since")) return NextResponse.json({ ok: true, components: { at: components.at, ...(await sinceHandoff(slug, components)) } });
    return NextResponse.json({ ok: true, components });
  } catch (error) {
    return NextResponse.json({ ok: false, error: userMessage(error) }, { status: 500 });
  }
}
