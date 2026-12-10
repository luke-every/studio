import ts from "typescript";

/**
 * Cleanup: what a prototype's code does that its design system already has a word for. It reads the classes written in a file and finds the values that were typed in
 * where a step of the scale, a corner name or a colour token exists (`p-[13px]`, `text-[14px]`, `rounded-[8px]`, `bg-[#dad6d2]`), and says what each would be. Pure: no files, so
 * `scripts/check-cleanup.mts` runs it in Node; `registry/cleanup.ts` reads the files and writes the fixes.
 *
 * A finding is `auto` when one answer comes to the same look (`p-[16px]` is `p-4`), a `choice` when there is more than one (13px is 12 or 16) or the answer also changes
 * something (`text-sm` sets a line height too), and `none` when nothing is close (a colour that is no token's).
 */

export type Kind = "colour" | "spacing" | "type" | "radius";
export type Option = { label: string; replacement: string; note?: string };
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
  /** The element it is on, as `data-studio-loc` writes it (file:line:col), when it is on one; a class map such as a variant's has none. */
  element?: string;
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
const SIZE_NAMES: Record<number, string> = { 12: "xs", 14: "sm", 16: "base", 18: "lg", 20: "xl", 24: "2xl", 30: "3xl", 36: "4xl", 48: "5xl", 60: "6xl", 72: "7xl", 96: "8xl", 128: "9xl" };
/** A class with a value typed in: `[variants:]` `[-]` `utility` `-[value]` `[/opacity]`, at the start of a word. */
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

export function scanSource(source: string, file: string, colours: ColourToken[]): Finding[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const tokens = colours.flatMap((one) => {
    const rgba = hexOf(one.value);
    return rgba ? [{ name: one.name, rgba }] : [];
  });
  const found: Finding[] = [];
  const seen = new Map<string, number>();

  const elementOf = (node: ts.Node) => {
    for (let up: ts.Node | undefined = node; up && !ts.isSourceFile(up); up = up.parent) {
      if (ts.isJsxOpeningElement(up) || ts.isJsxSelfClosingElement(up)) {
        const at = sf.getLineAndCharacterOfPosition(up.tagName.getStart(sf));
        return `${file}:${at.line + 1}:${at.character + 1}`;
      }
      if (ts.isFunctionLike(up)) return undefined;
    }
    return undefined;
  };

  const check = (node: ts.Node) => {
    const start = node.getStart(sf);
    const text = source.slice(start, node.end);
    const hasLeading = /(^|[\s"'`{}(,])(?:[a-z0-9-]+:)*leading-/.test(text);
    for (const match of text.matchAll(CLASS)) {
      const [token, variants, negative, utility, value, opacity = ""] = match;
      const at = start + match.index;
      const options: Option[] = [];
      let kind: Kind | null = null;
      let why = "";
      let tier: Finding["tier"] = "choice";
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
        const note = hasLeading ? undefined : "Also sets the line height.";
        const name = SIZE_NAMES[px];
        if (name) {
          // The size's own class also sets a line height: only where this one has its own is it the same look.
          tier = hasLeading ? "auto" : "choice";
          options.push({ label: `text-${name}`, replacement: swap(`text-${name}`), note });
          why = `${px}px is a size of the type scale.`;
        } else {
          why = `${px}px isn't a size of the type scale.`;
          const nearest = Object.keys(SIZE_NAMES).map(Number).sort((a, b) => Math.abs(a - px) - Math.abs(b - px)).slice(0, 2);
          for (const to of nearest) options.push({ label: `text-${SIZE_NAMES[to]} · ${to}px`, replacement: swap(`text-${SIZE_NAMES[to]}`), note });
        }
      } else if (COLOUR.test(utility) && hexOf(value)) {
        const rgba = hexOf(value)!;
        kind = "colour";
        const alpha = rgba[3] < 1 ? `/${Math.round(rgba[3] * 100)}` : opacity;
        const ranked = tokens.map((one) => ({ ...one, gap: apart(rgba, one.rgba) })).sort((a, b) => a.gap - b.gap);
        const same = ranked.filter((one) => one.rgba[0] === rgba[0] && one.rgba[1] === rgba[1] && one.rgba[2] === rgba[2]);
        if (same.length) {
          tier = same.length === 1 ? "auto" : "choice";
          for (const one of same) options.push({ label: `${utility}-${one.name}`, replacement: `${variants}${utility}-${one.name}${alpha}` });
          why = same.length === 1 ? `That is the colour ${same[0].name}.` : "More than one token is this colour.";
        } else {
          const close = ranked.filter((one) => one.gap <= CLOSE && !same.includes(one)).slice(0, 2);
          for (const one of close) options.push({ label: `${utility}-${one.name}`, replacement: `${variants}${utility}-${one.name}${alpha}`, note: one.gap < 0.03 ? "Very close" : "Close" });
          tier = close.length ? "choice" : "none";
          why = close.length ? "No token is exactly this colour." : "No token is close to this colour.";
        }
      }
      if (!kind) continue;
      const key = `${kind}:${file}:${token}`;
      const nth = seen.get(key) ?? 0;
      seen.set(key, nth + 1);
      found.push({ id: `${key}:${nth}`, kind, file, line: sf.getLineAndCharacterOfPosition(at).line + 1, start: at, end: at + token.length, token, element: elementOf(node), why, tier, options });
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

/** The fixes put into a file's text: each is replaced only where the text is still what it was scanned as (a file that has changed since is left, to be scanned again). */
export function applyFixes(source: string, fixes: { start: number; end: number; expect: string; replacement: string }[]) {
  let text = source;
  const applied: number[] = [];
  const skipped: number[] = [];
  const order = fixes.map((fix, at) => ({ fix, at })).sort((a, b) => b.fix.start - a.fix.start);
  let floor = Infinity;
  for (const { fix, at } of order) {
    if (fix.end > floor || source.slice(fix.start, fix.end) !== fix.expect) {
      skipped.push(at);
      continue;
    }
    text = text.slice(0, fix.start) + fix.replacement + text.slice(fix.end);
    floor = fix.start;
    applied.push(at);
  }
  return { text, applied, skipped };
}
