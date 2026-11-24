import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { join } from "node:path";

import { NextResponse, type NextRequest } from "next/server";

import { componentsSheet } from "@/lib/design-system/components-page";
import { colourSheet, mergeSheets, sheetPatch, type DsFrame } from "@/lib/design-system/colour";
import { USES } from "@/lib/design-system/colour-uses";
import { countUses, readSources } from "@/lib/design-system/sources";
import { typeSheet } from "@/lib/design-system/type-page";
import { readTypeUsage } from "@/lib/design-system/type-usage";
import { isUnlocked } from "@/lib/gate";
import { readCanvas, saveCanvasPatch } from "@/lib/registry/canvas";
import { userMessage } from "@/lib/registry/errors";

/** The design system's canvas (see components/design-system). */
const SLUG = "design-system";
const VERSION = "v1.0";

/** The ids of the layers a canvas holds. */
const ids = (layers: Record<string, unknown>[] = []) => layers.flatMap((layer) => (typeof layer.id === "string" ? [{ id: layer.id }] : []));

/**
 * Draws the design system on its canvas, as frames and words, with the studio's own components placed in it as real pieces, replacing what was drawn before (only
 * layers whose id starts with `ds-`; anything else on the canvas is left alone). It is drawn again only when what it is made from has changed (the tokens, how often
 * they are used, or the code that draws it), kept as a marker layer named for them: the canvas changes what it holds as it settles (a component is measured, a person
 * moves a swatch), so comparing with what is saved would draw it again at every visit. `?force` draws it regardless. The canvas asks for this when it opens
 * (`?quiet`, answered with whether anything changed); visited by hand it opens the canvas. Reads the stylesheets and code from this working folder, so it is for the
 * local studio.
 */
export async function GET(request: NextRequest) {
  if (!(await isUnlocked())) return NextResponse.json({ ok: false, error: "The studio is locked." }, { status: 401 });
  try {
    const src = join(process.cwd(), "src");
    const [tokens, theme] = await Promise.all([readFile(join(src, "styles", "tokens.css"), "utf8"), readFile(join(src, "styles", "theme.css"), "utf8")]);
    const sources = await readSources(src);
    const uses = countUses(sources, Object.keys(USES));
    const typeUse = await readTypeUsage(sources);

    // What the page is made from, as one short name.
    const drawing = join(src, "lib", "design-system");
    const code = await Promise.all([...(await readdir(drawing)).filter((name) => name.endsWith(".ts")).sort().map((name) => readFile(join(drawing, name), "utf8")), readFile(join(src, "components", "design-system", "stage-components.tsx"), "utf8")]);
    const hash = createHash("sha1").update(tokens).update(theme).update(JSON.stringify(uses)).update(JSON.stringify(typeUse)).update(code.join("\n")).digest("hex").slice(0, 12);
    const marker = `ds-source-${hash}`;

    const saved = await readCanvas(SLUG, VERSION);
    const current = !request.nextUrl.searchParams.has("force") && ids(saved?.canvas.frames).some((layer) => layer.id === marker);
    if (!current) {
      const colours = colourSheet(tokens, theme, { says: USES, uses });
      // Side by side: colour, then the components, then type.
      const components = componentsSheet(tokens, theme, { x: colours.width + 480, y: 0 });
      const sheet = mergeSheets(colours, components, typeSheet(tokens, theme, typeUse, { x: colours.width + 480 + components.width + 480, y: 0 }));
      // A layer nobody can see or touch, there only to say what this was drawn from.
      const note: DsFrame = { id: marker, name: "Drawn from the studio's code", x: 0, y: 0, width: 1, height: 1, fill: "transparent", hidden: true, locked: true };
      await saveCanvasPatch(SLUG, VERSION, sheetPatch({ ...sheet, frames: [note, ...sheet.frames] }, { frames: ids(saved?.canvas.frames), pieces: ids(saved?.canvas.pieces) }), "Studio");
    }
    if (request.nextUrl.searchParams.has("quiet")) return NextResponse.json({ ok: true, changed: !current });
    return NextResponse.redirect(new URL("/design-system", request.url));
  } catch (error) {
    return NextResponse.json({ ok: false, error: userMessage(error, "The design system couldn't be drawn.") }, { status: 400 });
  }
}
