#!/usr/bin/env node
/** Checks the colour page without a browser: node --no-warnings scripts/check-design-system.mjs. Prints nothing when everything holds. */
import { readFileSync } from "node:fs";

import { componentsSheet } from "../src/lib/design-system/components-page.ts";
import { STUDIO_COMPONENTS } from "../src/lib/design-system/components.ts";
import { nearest, pixelsOf, PROPOSED, typeSheet } from "../src/lib/design-system/type-page.ts";
import { readTypeUsage, STEPS } from "../src/lib/design-system/type-usage.ts";
import { colourSheet, mergeSheets, readThemes, swatchOf, USE_MAX } from "../src/lib/design-system/colour.ts";
import { USES } from "../src/lib/design-system/colour-uses.ts";
import { countUses, readSources } from "../src/lib/design-system/sources.ts";

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};

const tokensCss = readFileSync(new URL("../src/styles/tokens.css", import.meta.url), "utf8");
const themeCss = readFileSync(new URL("../src/styles/theme.css", import.meta.url), "utf8");
const { light, dark } = readThemes(tokensCss, themeCss);

check("a hex token", swatchOf("--paper-100", light)?.css === "#faf9f7");
check("a pointer is followed and named", swatchOf("--background", light)?.css === "#ffffff" && swatchOf("--background", light)?.from === "paper-50");
check("the dark theme replaces the light", swatchOf("--background", dark)?.css === "#121211" && swatchOf("--foreground", dark)?.css === "#faf9f7");
check("an alpha mix keeps the colour and sets the opacity", swatchOf("--alpha-ink-12", light)?.css === "rgba(18, 18, 17, 0.12)", swatchOf("--alpha-ink-12", light)?.css);
check("a mix of two colours lands between them", (() => {
  const mixed = swatchOf("--control-hover", light)?.css ?? "";
  return /^#f[0-9a-f]f[0-9a-f]f[0-9a-f]$/.test(mixed) && mixed !== "#ffffff";
})(), swatchOf("--control-hover", light)?.css);
check("a length is not a colour", swatchOf("--space-md", light) === null);
check("a gradient is not a colour", swatchOf("--intro-backdrop", light) === null);

const sources = await readSources(new URL("../src/", import.meta.url).pathname);
const uses = countUses(sources, Object.keys(USES));
const sheet = colourSheet(tokensCss, themeCss, { says: USES, uses });
const typeUse = await readTypeUsage(sources);
const components = componentsSheet(tokensCss, themeCss, { x: sheet.width + 480, y: 0 });
const all = mergeSheets(sheet, components, typeSheet(tokensCss, themeCss, typeUse, { x: sheet.width + 480 + components.width + 480, y: 0 }));
const ids = [...all.frames, ...all.pieces].map((layer) => layer.id);
check("every layer is generated (ds-) and unique", ids.every((id) => id.startsWith("ds-")) && new Set(ids).size === ids.length);
check("a parent is drawn before what is in it", all.frames.every((frame, at) => !frame.parent || all.frames.findIndex((one) => one.id === frame.parent) < at));
check("every piece is placed", all.pieces.every((piece) => all.offsets[`stage/${piece.id}`]));
check("it has the palette", sheet.frames.some((frame) => frame.name === "--paper-100"));

// Every colour drawn says what it is for, in a line that fits its column; and nothing says it for a colour that is gone.
const lacking = sheet.drawn.filter((name) => !USES[name]);
check("every colour drawn has a use", lacking.length === 0, lacking.join(" "));
const long = Object.entries(USES).filter(([, use]) => use.length > USE_MAX).map(([name]) => name);
check(`a use fits on a line (${USE_MAX} characters)`, long.length === 0, long.join(" "));
const stale = Object.keys(USES).filter((name) => !sheet.drawn.includes(name));
check("no use for a colour that isn't drawn", stale.length === 0, stale.join(" "));
// A few counts that are known: the text colour is everywhere, and a removed colour isn't there to count.
check("counts read the components", uses["--foreground"] > 100 && uses["--border"] > 50, `${uses["--foreground"]} ${uses["--border"]}`);
check("removed colours are gone", !light.has("--graphite-100") && !light.has("--yellow-300") && !light.has("--orb-ember-1") && !light.has("--tint-sand-from") && !light.has("--avatar-bg-1"));

// The components page places real components: each is listed, drawn by the stage, and exported by the file it says.
const stageText = readFileSync(new URL("../src/components/design-system/stage-components.tsx", import.meta.url), "utf8");
const staged = [...stageText.matchAll(/\bid: "([a-z-]+)",\s*props:/g)].map((match) => match[1]);
check("the stage draws what the list says (and nothing else)", JSON.stringify([...staged].sort()) === JSON.stringify(STUDIO_COMPONENTS.map((one) => one.id).sort()), `stage: ${staged.join(",")}`);
for (const component of STUDIO_COMPONENTS) {
  let text = "";
  try {
    text = readFileSync(new URL(`../${component.file}`, import.meta.url), "utf8");
  } catch {
    check(`${component.label} is in ${component.file}`, false, "no such file");
    continue;
  }
  check(`${component.file} exports ${component.label}`, new RegExp(`export (function|const) ${component.label}\\b`).test(text));
}
const placed = all.pieces.filter((piece) => piece.kind !== "text");
check("components are placed on the page", placed.length > 0 && placed.every((piece) => STUDIO_COMPONENTS.some((one) => one.id === piece.story && one.label === piece.component)));
check("every component placed has a theme and a size", placed.every((piece) => (piece.props.theme === "light" || piece.props.theme === "dark") && piece.width > 0 && piece.height > 0));

// The Type page: the sizes are read from tokens.css, the scale is the decision, and the usage is read from the code.
check("every size step is in tokens.css", STEPS.every((step) => pixelsOf(tokensCss, step) !== null), STEPS.filter((step) => pixelsOf(tokensCss, step) === null).join(" "));
check("sizes are read as pixels", pixelsOf(tokensCss, "ui") === 14 && pixelsOf(tokensCss, "sm") === 12 && pixelsOf(tokensCss, "3xl") === 36);
check("the scale is ascending and has no repeats", [...PROPOSED.text, ...PROPOSED.headings].every((size, at, list) => at === 0 || size > list[at - 1]));
check("a size goes to the nearest: one, or both when between", JSON.stringify([nearest(10), nearest(12), nearest(15), nearest(17), nearest(26), nearest(36)]) === JSON.stringify([[12], [12], [14, 16], [16, 18], [24], [32, 40]]), JSON.stringify([nearest(15), nearest(17), nearest(26), nearest(36)]));
const typeUses = STEPS.reduce((sum, step) => sum + typeUse[step].uses, 0);
check("usage is read from the code", typeUse.sm.uses > 100 && typeUse.sm.byTag.p > 20 && typeUses > 400, `sm ${typeUse.sm.uses}, p ${typeUse.sm.byTag.p}, all ${typeUses}`);
check("the Type page is drawn", all.frames.some((frame) => frame.name === "Scale") && all.frames.some((frame) => frame.name === "Today"));

if (process.argv.includes("--list")) console.log(`${all.frames.length} frames, ${all.pieces.length} pieces (${placed.length} of them real components), ${sheet.drawn.length} colours, ${typeUses} text-size uses read`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
