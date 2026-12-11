import ts from "typescript";

import { PROTOTYPE_TYPE_STYLES } from "./design-system/prototype-type-styles.ts";
import type { TypeStyle } from "./design-system/type-styles.ts";

/**
 * Cleanup: what a prototype's code does that its design system already has a word for. It reads the classes written in a file and finds the values that were typed in
 * where a step of the scale, a corner name or a colour token exists (`p-[13px]`, `text-[14px]`, `rounded-[8px]`, `bg-[#dad6d2]`), and says what each would be. Pure: no files, so
 * `scripts/check-cleanup.mts` runs it in Node; `registry/cleanup.ts` reads the files and writes the fixes.
 *
 * A finding is `auto` when one answer comes to the same look (`p-[16px]` is `p-4`), a `choice` when there is more than one (13px is 12 or 16) or the answer also changes
 * something (`text-sm` sets a line height too), and `none` when nothing is close (a colour that is no token's).
 */

export type Kind = "colour" | "spacing" | "type" | "radius";
export type Option = { label: string; replacement: string; note?: string; /** A colour token's colour, to draw beside its name. */ swatch?: string; /** Other classes in the same string that the replacement says for itself (a type style sets the line height and spacing), taken out with it. */ drop?: { start: number; end: number; token: string }[] };
export type Finding = {
  /** The same one found again later: its kind, file, class, and which of that class's in the file it is (not the line, which moves as the file is edited). */
  id: string;
  kind: Kind;
  /** The file, relative to the project. */
  file: string;
  line: number;
  /** Where the class is in the file, to replace it. */
  start: number;
  end: number;
  token: string;
  /** What it is a value of, as a person would say it: Background, Padding, Corners, Text size. */
  property: string;
  /** Findings with the same group are the same value for the same thing, and are decided together: the value (without its variants or opacity), and for type what the text says of its weight and face. */
  group: string;
  why: string;
  tier: "auto" | "choice" | "none";
  options: Option[];
};
export type ColourToken = { name: string; value: string };

const STEP = 4;
const SPACING = /^(p|px|py|pt|pr|pb|pl|ps|pe|m|mx|my|mt|mr|mb|ml|ms|me|gap|gap-x|gap-y|space-x|space-y)$/;
const COLOUR = /^(bg|text|border|border-[xytrblse]|ring|fill|stroke|outline|divide|from|via|to|decoration|accent|caret|shadow)$/;
const RADIUS = /^rounded(-(t|r|b|l|s|e|tl|tr|br|bl|ss|se|ee|es))?$/;
const RADIUS_NAMES: Record<number, string> = { 2: "xs", 4: "sm", 6: "md", 8: "lg", 12: "xl", 16: "2xl", 24: "3xl", 32: "4xl" };
/** A class with a value typed in: `[variants:]` `[-]` `utility` `-[value]` `[/opacity]`, at the start of a word. */
/** The classes beside a size that a type style says for itself: `[variants:]` then the class, found from its start. */
const SIBLING = /(?<=^|[\s"'`{}(,])((?:[a-z0-9-]+:)*)((?:leading|tracking|font)-[a-z0-9.\[\]-]+)/g;
const CLASS = /(?<=[\s"'`{}(,])((?:[a-z0-9-]+:)*)(-?)([a-z]+(?:-[a-z]+)*)-\[([^\]\s'"`]+)\](\/\d+)?/g;

/** A length in pixels, from `13px` or `0.5rem`; null for anything else (a variable, a calc). */
function pixels(value: string): number | null {
  const found = /^(-?\d*\.?\d+)(px|rem)?$/.exec(value);
  if (!found) return null;
  const number = parseFloat(found[1]);
  return found[2] === "rem" ? number * 16 : number;
}

type Rgba = [number, number, number, number];
function hexOf(value: string): Rgba | null {
  const found = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(value.trim());
  if (!found) return null;
  const hex = found[1].length <= 4 ? found[1].replace(/./g, "$&$&") : found[1];
  const part = (at: number) => parseInt(hex.slice(at, at + 2), 16);
  return [part(0), part(2), part(4), hex.length === 8 ? part(6) / 255 : 1];
}
/** Where a colour is in OKLab, in which distance is how different two colours look. */
function oklab([r, g, b]: Rgba): [number, number, number] {
  const lin = (c: number) => ((c /= 255) <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  const [R, G, B] = [lin(r), lin(g), lin(b)];
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B);
  const m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B);
  const s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}
const apart = (a: Rgba, b: Rgba) => Math.hypot(...oklab(a).map((one, at) => one - oklab(b)[at]) as [number, number, number]);
/** Colours further apart than this are not close: nothing is offered. Only an identical colour is the same look, so it is the only one changed without asking. */
const CLOSE = 0.08;

const named = (px: number) => (px === 1 ? "px" : String(px / STEP));

const PROPERTY: [RegExp, string][] = [
  [/^bg$/, "Background"],
  [/^text$/, "Text colour"],
  [/^(border|border-[xytrblse]|divide|outline|ring)$/, "Border colour"],
  [/^(fill|stroke)$/, "Icon colour"],
  [/^shadow$/, "Shadow colour"],
  [/^(from|via|to)$/, "Gradient"],
  [/^(p|px|py|pt|pr|pb|pl|ps|pe)$/, "Padding"],
  [/^(m|mx|my|mt|mr|mb|ml|ms|me)$/, "Margin"],
  [/^(gap|gap-x|gap-y|space-x|space-y)$/, "Gap"],
];
const propertyOf = (kind: Kind, utility: string) => (kind === "radius" ? "Corners" : kind === "type" ? "Text size" : (PROPERTY.find(([test]) => test.test(utility))?.[1] ?? "Colour"));

export function scanSource(source: string, file: string, colours: ColourToken[]): Finding[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const tokens = colours.flatMap((one) => {
    const rgba = hexOf(one.value);
    return rgba ? [{ name: one.name, value: one.value, rgba }] : [];
  });
  const found: Finding[] = [];
  const seen = new Map<string, number>();

  const check = (node: ts.Node) => {
    const start = node.getStart(sf);
    const text = source.slice(start, node.end);
    for (const match of text.matchAll(CLASS)) {
      const [token, variants, negative, utility, value, opacity = ""] = match;
      const at = start + match.index;
      const options: Option[] = [];
      let kind: Kind | null = null;
      let why = "";
      let tier: Finding["tier"] = "choice";
      let group = "";
      const swap = (name: string) => `${variants}${name}${opacity}`;

      if (SPACING.test(utility)) {
        const px = pixels(value);
        if (px === null || px < 0 || px > 256) continue;
        kind = "spacing";
        if (px === 1 || px % STEP === 0) {
          tier = "auto";
          options.push({ label: `${utility}-${named(px)}`, replacement: swap(`${negative}${utility}-${named(px)}`) });
          why = `${px}px is a step of the spacing scale.`;
        } else {
          why = `${px}px isn't on the ${STEP}px scale.`;
          for (const to of new Set([Math.floor(px / STEP) * STEP, Math.ceil(px / STEP) * STEP])) options.push({ label: `${utility}-${named(to)} · ${to}px`, replacement: swap(`${negative}${utility}-${named(to)}`) });
        }
      } else if (RADIUS.test(utility)) {
        const px = pixels(value);
        if (px === null || px < 0) continue;
        kind = "radius";
        const name = px === 0 ? "none" : px >= 100 ? "full" : RADIUS_NAMES[px];
        if (name) {
          tier = "auto";
          options.push({ label: `${utility}-${name}`, replacement: swap(`${utility}-${name}`) });
          why = px >= 100 ? "A corner this round is a full one." : `${px}px is a corner of the scale.`;
        } else {
          why = `${px}px isn't one of the scale's corners.`;
          const nearest = Object.keys(RADIUS_NAMES).map(Number).sort((a, b) => Math.abs(a - px) - Math.abs(b - px)).slice(0, 2);
          for (const to of nearest) options.push({ label: `${utility}-${RADIUS_NAMES[to]} · ${to}px`, replacement: swap(`${utility}-${RADIUS_NAMES[to]}`) });
        }
      } else if (utility === "text" && pixels(value) !== null && /px|rem/.test(value)) {
        const px = pixels(value)!;
        kind = "type";
        // What else this text says about its type, in the same string and at the same width: the style sets all of it, so those classes go with the size.
        const siblings = [...text.matchAll(SIBLING)].filter((one) => one[1] === variants);
        const has = (name: string) => siblings.some((one) => one[2] === name);
        const weight = has("font-bold") ? 700 : has("font-semibold") ? 600 : has("font-medium") ? 500 : 400;
        const marist = has("font-serif") || has("font-book");
        const drop = siblings
          .filter((one) => /^(leading-|tracking-|font-(thin|extralight|light|normal|medium|semibold|bold|extrabold|black|sans|serif|book)$)/.test(one[2]))
          .map((one) => ({ start: start + one.index, end: start + one.index + one[0].length, token: one[0] }));
        group = `|${weight}|${marist ? "marist" : "diatype"}`;
        const rank = (style: TypeStyle) => (style.weight === weight ? 0 : 2) + ((style.family === "marist") === marist ? 0 : 1);
        const exact = PROTOTYPE_TYPE_STYLES.filter((one) => one.size === px).sort((a, b) => rank(a) - rank(b));
        const sizes = [...new Set(PROTOTYPE_TYPE_STYLES.map((one) => one.size))].sort((a, b) => Math.abs(a - px) - Math.abs(b - px)).slice(0, 2);
        const near = exact.length ? exact : sizes.map((size) => PROTOTYPE_TYPE_STYLES.filter((one) => one.size === size).sort((a, b) => rank(a) - rank(b))[0]);
        why = exact.length ? `${px}px is typed in: the type system has ${exact.length === 1 ? "a style" : "styles"} for it.` : `${px}px isn't a size in the type system.`;
        for (const style of near.slice(0, 3)) {
          options.push({
            label: style.label,
            replacement: swap(style.id),
            note: `${style.size}/${Math.round((style.lineHeight / 100) * style.size)} · ${style.weight === 400 ? "Regular" : style.weight === 500 ? "Medium" : "Bold"}`,
            drop,
          });
        }
        tier = "choice";
      } else if (COLOUR.test(utility) && hexOf(value)) {
        const rgba = hexOf(value)!;
        kind = "colour";
        const alpha = rgba[3] < 1 ? `/${Math.round(rgba[3] * 100)}` : opacity;
        const ranked = tokens.map((one) => ({ ...one, gap: apart(rgba, one.rgba) })).sort((a, b) => a.gap - b.gap);
        const same = ranked.filter((one) => one.rgba[0] === rgba[0] && one.rgba[1] === rgba[1] && one.rgba[2] === rgba[2]);
        if (same.length) {
          tier = same.length === 1 ? "auto" : "choice";
          for (const one of same) options.push({ label: `${utility}-${one.name}`, replacement: `${variants}${utility}-${one.name}${alpha}`, swatch: one.value });
          why = same.length === 1 ? `That is the colour ${same[0].name}.` : "More than one token is this colour.";
        } else {
          const close = ranked.filter((one) => one.gap <= CLOSE && !same.includes(one)).slice(0, 2);
          for (const one of close) options.push({ label: `${utility}-${one.name}`, replacement: `${variants}${utility}-${one.name}${alpha}`, note: one.gap < 0.03 ? "Very close" : "Close", swatch: one.value });
          tier = close.length ? "choice" : "none";
          why = close.length ? "No token is exactly this colour." : "No token is close to this colour.";
        }
      }
      if (!kind) continue;
      const key = `${kind}:${file}:${token}`;
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      const line = sf.getLineAndCharacterOfPosition(at).line + 1;
      found.push({ id: `${key}:${nth}`, kind, file, line, start: at, end: at + token.length, token, property: propertyOf(kind, utility), group: `${kind}|${utility}|${negative}${value.toLowerCase()}${group}`, why, tier, options });
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node)) {
      // Not what a file imports from, or says to the page.
      if (!(ts.isImportDeclaration(node.parent) || ts.isExportDeclaration(node.parent))) check(node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found.sort((a, b) => a.start - b.start);
}

export type Edit = { start: number; end: number; expect: string; replacement: string };
export type Fix = { edits: Edit[] };

/** What choosing `option` of a finding changes in the file: its class, and the classes the choice says for itself, each taken out with a space beside it. */
export function fixOf(source: string, finding: Finding, option: number): Fix | null {
  const to = finding.options[option];
  if (!to) return null;
  const edits: Edit[] = [{ start: finding.start, end: finding.end, expect: finding.token, replacement: to.replacement }];
  for (const gone of to.drop ?? []) {
    const before = source[gone.start - 1] === " ";
    edits.push({ start: before ? gone.start - 1 : gone.start, end: before || source[gone.end] !== " " ? gone.end : gone.end + 1, expect: before ? ` ${gone.token}` : source[gone.end] === " " ? `${gone.token} ` : gone.token, replacement: "" });
  }
  return { edits };
}

/**
 * The fixes put into a file's text. A fix is all of its edits or none: each is made only where the text is still what it was scanned as (a file that has changed since is
 * left, to be scanned again), and one that overlaps another already taken is left too. Says which of the fixes were made.
 */
export function applyFixes(source: string, fixes: Fix[]) {
  const applied: number[] = [];
  const skipped: number[] = [];
  const taken: Edit[] = [];
  fixes.forEach((fix, at) => {
    const fits = fix.edits.every((edit) => source.slice(edit.start, edit.end) === edit.expect && !taken.some((one) => edit.start < one.end && one.start < edit.end));
    if (!fits) return void skipped.push(at);
    taken.push(...fix.edits);
    applied.push(at);
  });
  let text = source;
  for (const edit of [...taken].sort((a, b) => b.start - a.start)) text = text.slice(0, edit.start) + edit.replacement + text.slice(edit.end);
  return { text, applied, skipped };
}
