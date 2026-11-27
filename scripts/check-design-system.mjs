#!/usr/bin/env node
/** Checks the colour page without a browser: node --no-warnings scripts/check-design-system.mjs. Prints nothing when everything holds. */
import { readFileSync } from "node:fs";

import { componentsSheet } from "../src/lib/design-system/components-page.ts";
import { STUDIO_COMPONENTS } from "../src/lib/design-system/components.ts";
import { propsOf } from "../src/lib/design-system/props.ts";
import { layoutFrom, namedTokenOfClasses, sizeTokenOfClasses, toLayers, tokenOfClasses } from "../src/lib/detach-instance.ts";
import { TYPE_SIZES } from "../src/lib/design-system/type-scale.ts";
import { readTypeStyles, styleOf, TYPE_STYLES } from "../src/lib/design-system/type-styles.ts";
import { pixelsOf, SCALE, typeSheet } from "../src/lib/design-system/type-page.ts";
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
const stageText = ["stage-components", "stage-studio"].map((name) => readFileSync(new URL(`../src/components/design-system/${name}.tsx`, import.meta.url), "utf8")).join("\n");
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

// The Type page: the sizes are read from tokens.css, the usage from the code, and what the page says is the scale is the scale.
check("every step is a size in tokens.css, named for its pixels", STEPS.every((step) => pixelsOf(tokensCss, step) === Number(step)), STEPS.filter((step) => pixelsOf(tokensCss, step) !== Number(step)).join(" "));
check("the page's scale is the tokens' scale", JSON.stringify([...SCALE.text, ...SCALE.headings].map(String)) === JSON.stringify([...STEPS]), JSON.stringify(STEPS));
check("the scale is ascending and has no repeats", [...SCALE.text, ...SCALE.headings].every((size, at, list) => at === 0 || size > list[at - 1]));
check("no size of the old scale is left", !/--fs-(2xs|xs|sm|ui|nav|md|lg|xl|2xl|3xl|base)\b/.test(tokensCss));
const typeUses = STEPS.reduce((sum, step) => sum + typeUse[step].uses, 0);
check("usage is read from the code", typeUse["12"].uses > 100 && typeUse["12"].byTag.p > 20 && typeUses > 400, `12 ${typeUse["12"].uses}, p ${typeUse["12"].byTag.p}, all ${typeUses}`);
check("the Type page is drawn", all.frames.some((frame) => frame.name === "Scale") && all.frames.some((frame) => frame.name === "Used"));

// The props of a component are read from its own file, however its props are written (a `Props` type, or in the function's own signature).
{
  const read = async (file, name) => Object.fromEntries((await propsOf(new URL(`../${file}`, import.meta.url).pathname, name)).map((spec) => [spec.name, spec]));
  const button = await read("src/components/ui/button.tsx", "Button");
  const icon = await read("src/components/ui/button.tsx", "IconButton");
  const chip = await read("src/components/ui/chip.tsx", "Chip");
  const options = (spec) => (spec?.kind === "options" ? [...spec.options].sort().join() : "");
  check("Button: variant is one of four", options(button.variant) === "destructive,positive,primary,secondary", JSON.stringify(button.variant));
  check("Button: loading is on or off", button.loading?.kind === "boolean", JSON.stringify(button.loading));
  check("IconButton: variant is `Extract<Look, ...>`", options(icon.variant) === "ghost,primary,secondary", JSON.stringify(icon.variant));
  check("IconButton: size is `keyof typeof controlSize`", options(icon.size) === "md,sm", JSON.stringify(icon.size));
  check("Chip: tone is the file's `Tone`", options(chip.tone).includes("match") && options(chip.tone).includes("exception"), JSON.stringify(chip.tone));
  check("Chip: hollow is on or off", chip.hollow?.kind === "boolean", JSON.stringify(chip.hollow));
}

// Detach instance: a component taken apart into layers. Checked on a Button's shape (a pill that hugs its words, 40 high, 20 across each side).
{
  const facts = { display: "inline-flex", direction: "row", wrap: "nowrap", gap: 8, alignItems: "center", justify: "center", padding: { top: 0, right: 20, bottom: 0, left: 20 }, hasAbsolute: false };
  const frame = { width: 96, height: 40 };
  const label = { id: "0", x: 20, y: 11, width: 56, height: 18 };
  const arranged = layoutFrom(facts, frame, [label]);
  check("a button's layout is kept: a row, centred, 20 across", arranged?.layout.direction === "row" && arranged.layout.align === "center" && arranged.layout.paddingX === 20 && arranged.layout.paddingY === 0, JSON.stringify(arranged));
  check("it hugs across and is 40 high of its own", arranged?.sizing.width === "hug" && arranged?.sizing.height === "fixed", JSON.stringify(arranged?.sizing));
  check("a layout that would move the words is not kept", layoutFrom(facts, frame, [{ ...label, x: 30 }]) === undefined);
  check("nothing is laid out round something positioned on its own", layoutFrom({ ...facts, hasAbsolute: true }, frame, [label]) === undefined);
  check("a wrapping or uneven box is not an auto layout", layoutFrom({ ...facts, wrap: "wrap" }, frame, [label]) === undefined && layoutFrom({ ...facts, padding: { top: 0, right: 20, bottom: 0, left: 12 } }, frame, [label]) === undefined);
  const column = layoutFrom({ ...facts, direction: "column", alignItems: "flex-start", padding: { top: 8, right: 8, bottom: 8, left: 8 }, gap: 4 }, { width: 70, height: 56 }, [{ id: "0", x: 8, y: 8, width: 54, height: 18 }, { id: "1", x: 8, y: 30, width: 40, height: 18 }]);
  check("a column with a gap is read", column?.layout.direction === "column" && column.layout.gap === 4 && column.sizing.width === "hug" && column.sizing.height === "hug", JSON.stringify(column));

  let count = 0;
  const id = (prefix) => `${prefix}-${++count}`;
  const tree = { kind: "frame", name: "button", x: 0, y: 0, width: 96, height: 40, look: { fill: "rgb(18, 18, 17)", radius: 20 }, layout: arranged?.layout, sizing: arranged?.sizing, children: [{ kind: "frame", name: "span", x: 20, y: 11, width: 56, height: 18, look: {}, children: [{ kind: "text", text: "Button", x: 20, y: 11, width: 56, height: 18, size: 14, weight: 500, color: "rgb(250, 249, 247)", lineHeight: 130, letterSpacing: -1 }] }] };
  const made = toLayers(tree, { x: 100, y: 200 }, { scale: 0.5, parent: "frame-home", name: "Button", id, picture: () => "picture-1" });
  const [outer, inner] = made.frames;
  check("every layer is made, the frames before what is in them", made.frames.length === 2 && made.pieces.length === 1 && made.root === outer.id);
  check("the outer frame is where it goes, halved, named, in the frame it was in", outer.x === 100 && outer.y === 200 && outer.width === 48 && outer.height === 20 && outer.name === "Button" && outer.parent === "frame-home");
  check("what is in it is in it, and shares nothing else", inner.parent === outer.id && inner.x === 110 && inner.y === 205.5 && made.pieces[0].piece.parent === inner.id);
  check("the frame keeps its colour, corners and layout", outer.fill === "rgb(18, 18, 17)" && outer.radius === 10 && outer.layout?.direction === "row" && outer.sizing?.width === "hug");
  check("a frame with no colour is see-through, not white", inner.fill === "transparent");
  check("the words keep their own size, at their own place", made.pieces[0].piece.props.size === 14 && made.pieces[0].piece.props.weight === 500 && made.pieces[0].x === 110 && made.pieces[0].y === 205.5);
  check("ids are not shared", new Set([...made.frames.map((one) => one.id), ...made.pieces.map((one) => one.piece.id)]).size === 3);
}

// Detach instance keeps the studio's tokens: a layer is linked to the token a component's own classes name, and never to one guessed from a colour.
{
  const known = new Set(["--accent", "--accent-foreground", "--border", "--control-hover", "--surface", "--foreground-muted", "--fs-14", "--fs-12", "--tracking-tight", "--leading-relaxed", "--leading-normal"]);
  const isToken = (name) => known.has(name);
  const has = (classes, prefix) => tokenOfClasses(classes.split(" "), prefix, isToken);
  check("bg-accent is --accent", has("inline-flex h-10 bg-accent text-accent-foreground hover:bg-accent-hover", "bg") === "--accent");
  check("text-accent-foreground is the colour, text-14 is not", has("text-14 text-accent-foreground", "text") === "--accent-foreground" && has("text-14 font-medium", "text") === undefined);
  check("border-border is --border; `border` alone is none", has("border border-border bg-surface", "border") === "--border" && has("border", "border") === undefined);
  check("an arbitrary var is the token", has("bg-[var(--control-hover)]", "bg") === "--control-hover");
  check("an opacity, a state and a name that isn't a token are not links", has("bg-accent/50", "bg") === undefined && has("hover:bg-surface", "bg") === undefined && has("bg-transparent", "bg") === undefined);
  check("text-14 is --fs-14; a size the page doesn't have is none", sizeTokenOfClasses(["text-14"], isToken) === "--fs-14" && sizeTokenOfClasses(["text-13"], isToken) === undefined);
  check("tracking and leading are read as written or as named", namedTokenOfClasses(["tracking-[var(--tracking-tight)]"], "tracking", isToken) === "--tracking-tight" && namedTokenOfClasses(["tracking-tight"], "tracking", isToken) === "--tracking-tight" && namedTokenOfClasses(["leading-relaxed"], "leading", isToken) === "--leading-relaxed" && namedTokenOfClasses(["leading-9"], "leading", isToken) === undefined);

  let count = 0;
  const made = toLayers(
    { kind: "frame", name: "button", x: 0, y: 0, width: 96, height: 40, look: { fill: "rgb(18, 18, 17)", fillVar: "--accent", stroke: "rgb(230, 228, 224)", strokeVar: "--border", strokeWidth: 1 }, children: [{ kind: "text", text: "Button", x: 20, y: 11, width: 56, height: 18, size: 14, weight: 500, color: "rgb(250, 249, 247)", colorVar: "--accent-foreground", sizeVar: "--fs-14", leadingVar: "--leading-normal", trackingVar: "--tracking-tight", lineHeight: 150, letterSpacing: -2 }] },
    { x: 0, y: 0 },
    { scale: 0.5, theme: "dark", id: (prefix) => `${prefix}-${++count}`, picture: () => "p" },
  );
  const [frame] = made.frames;
  const words = made.pieces[0].piece;
  check("the fill and the stroke are the tokens", frame.fill === "var(--accent)" && frame.stroke === "var(--border)", `${frame.fill} ${frame.stroke}`);
  check("the words are linked: colour, size, line height and spacing", words.props.color === "var(--accent-foreground)" && words.props.sizeVar === "--fs-14" && words.props.leadingVar === "--leading-normal" && words.props.trackingVar === "--tracking-tight", JSON.stringify(words.props));
  check("a component in the dark makes its layers dark", frame.theme === "dark" && words.props.theme === "dark");
  check("with no links the colours are the colours they came to", toLayers({ kind: "frame", name: "x", x: 0, y: 0, width: 10, height: 10, look: { fill: "rgb(1, 2, 3)" }, children: [] }, { x: 0, y: 0 }, { scale: 0.5, id: (prefix) => `${prefix}-0`, picture: () => "p" }).frames[0].fill === "rgb(1, 2, 3)");
}
check("the panel's sizes are the tokens' sizes", JSON.stringify(TYPE_SIZES.map(String)) === JSON.stringify([...STEPS]), JSON.stringify(TYPE_SIZES));

// Typography styles: a size, a weight, a line height and a spacing together. The list, the tokens and the classes are one set; each style comes to what it says.
{
  const typography = readFileSync(new URL("../src/styles/typography.css", import.meta.url), "utf8");
  const styles = readTypeStyles(light);
  const declared = [...new Set([...themeCss.matchAll(/--type-([a-z0-9-]+)-(?:size|weight|leading|tracking):/g)].map((match) => match[1]))].sort();
  check("the styles listed are the styles in theme.css", JSON.stringify(declared) === JSON.stringify(TYPE_STYLES.map((one) => one.id).sort()), declared.join(","));
  const whole = TYPE_STYLES.filter((one) => ["size", "weight", "leading", "tracking"].some((part) => !new RegExp(`--type-${one.id}-${part}:`).test(themeCss)));
  check("each style has all four of size, weight, line height and spacing", whole.length === 0, whole.map((one) => one.id).join(" "));
  const classless = TYPE_STYLES.filter((one) => !typography.includes(`@utility type-${one.id} {`));
  check("each style is a class", classless.length === 0, classless.map((one) => one.id).join(" "));
  const by = Object.fromEntries(styles.map((one) => [one.id, one]));
  check("body 14 is 14, regular, 150%, -1%", by["body-14"]?.size === 14 && by["body-14"].weight === 400 && by["body-14"].lineHeight === 150 && by["body-14"].letterSpacing === -1, JSON.stringify(by["body-14"]));
  check("heading 24 is 24, medium, 125%, -2%", by["heading-24"]?.size === 24 && by["heading-24"].weight === 500 && by["heading-24"].lineHeight === 125 && by["heading-24"].letterSpacing === -2, JSON.stringify(by["heading-24"]));
  check("every style is on the scale", styles.every((one) => TYPE_SIZES.includes(one.size)), styles.filter((one) => !TYPE_SIZES.includes(one.size)).map((one) => one.id).join(" "));
  check("a text that is exactly a style is that style", styleOf(styles, { size: 14, weight: 400, lineHeight: 150, letterSpacing: -1 }) === "body-14" && styleOf(styles, { size: 14, weight: 500, lineHeight: 150, letterSpacing: -1 }) === "label-14");
  check("a text that is none of them is none", styleOf(styles, { size: 14, weight: 700, lineHeight: 150, letterSpacing: -1 }) === undefined && styleOf(styles, { size: 13, weight: 400, lineHeight: 150, letterSpacing: -1 }) === undefined);
  let count = 0;
  const linked = toLayers({ kind: "text", text: "Hi", x: 0, y: 0, width: 10, height: 20, size: 14, weight: 400, color: "rgb(0, 0, 0)", lineHeight: 150, letterSpacing: -1, typeStyle: "body-14" }, { x: 0, y: 0 }, { scale: 0.5, id: (prefix) => `${prefix}-${++count}`, picture: () => "p" });
  check("the style comes through a detach", linked.pieces[0].piece.props.typeStyle === "body-14");
  const page = typeSheet(tokensCss, themeCss, typeUse, { x: 0, y: 0 });
  check("the Type page shows each style, linked to it", TYPE_STYLES.every((one) => page.pieces.some((piece) => piece.props.typeStyle === one.id)));
}

if (process.argv.includes("--list")) console.log(`${all.frames.length} frames, ${all.pieces.length} pieces (${placed.length} of them real components), ${sheet.drawn.length} colours, ${typeUses} text-size uses read`);
if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
