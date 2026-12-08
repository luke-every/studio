import type { Filters, FillLayer, Shadow } from "./canvas-saved.ts";

/**
 * The looks CSS has that a frame keeps as data, and back: shadows, filters and gradients, read from what the browser reports (computed values) and written as the CSS
 * that draws them. Pure, so both the snapshot of a page and the canvas use them, and a check runs them without a browser.
 */

const round = (n: number) => Math.round(n * 100) / 100;

/** A list split at the commas outside brackets: the layers of a background, the shadows of a box. */
export function splitTop(value: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < value.length; at++) {
    if (value[at] === "(") depth++;
    else if (value[at] === ")") depth--;
    else if (value[at] === "," && depth === 0) {
      parts.push(value.slice(from, at).trim());
      from = at + 1;
    }
  }
  parts.push(value.slice(from).trim());
  return parts.filter(Boolean);
}

const COLOUR = /(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix)\([^)]*(?:\([^)]*\)[^)]*)*\)|#[0-9a-f]{3,8}\b|\b[a-z]+\b/i;

// ---- Shadows

/** The shadows of a computed `box-shadow` (`rgba(0, 0, 0, .2) 0px 4px 8px 0px, inset …`), in the page's pixels; none for `none` or one it can't read. */
export function parseShadows(value: string): Shadow[] {
  if (!value || value === "none") return [];
  const out: Shadow[] = [];
  for (const part of splitTop(value)) {
    const inset = /\binset\b/.test(part);
    const rest = part.replace(/\binset\b/, " ").trim();
    const colour = rest.match(new RegExp(`^(${COLOUR.source})|(${COLOUR.source})$`, "i"));
    if (!colour) return [];
    const lengths = rest.replace(colour[0], " ").trim().split(/\s+/).map(parseFloat);
    if (lengths.length < 2 || lengths.length > 4 || lengths.some((n) => !Number.isFinite(n))) return [];
    out.push({ x: lengths[0], y: lengths[1], blur: lengths[2] ?? 0, spread: lengths[3] ?? 0, color: colour[0], ...(inset ? { inset: true } : {}) });
  }
  return out;
}

/** Shadows as a `box-shadow` value (hidden ones left out), the first drawn on top. */
export const formatShadows = (shadows: Shadow[] | undefined) =>
  (shadows ?? [])
    .filter((one) => !one.hidden)
    .map((one) => `${one.inset ? "inset " : ""}${round(one.x)}px ${round(one.y)}px ${round(one.blur)}px ${round(one.spread)}px ${one.color}`)
    .join(", ");

// ---- Filters

const PERCENT: (keyof Filters)[] = ["brightness", "contrast", "saturate", "grayscale", "sepia", "invert"];

/** A computed `filter` or `backdrop-filter` (`blur(4px) brightness(1.2)`), in the page's pixels; functions it has no field for (`drop-shadow`, `url()`) are left out. */
export function parseFilters(value: string): Filters {
  const out: Filters = {};
  if (!value || value === "none") return out;
  for (const [, name, argument] of value.matchAll(/([a-z-]+)\(([^)]*)\)/g)) {
    const number = parseFloat(argument);
    if (!Number.isFinite(number)) continue;
    if (name === "blur") out.blur = number;
    else if (name === "hue-rotate") out.hue = /rad/.test(argument) ? (number * 180) / Math.PI : /turn/.test(argument) ? number * 360 : number;
    else if ((PERCENT as string[]).includes(name)) out[name as keyof Filters] = round(/%/.test(argument) ? number : number * 100);
  }
  return out;
}

export const hasFilters = (filters: Filters | undefined): filters is Filters => !!filters && Object.values(filters).some((n) => n !== undefined);

/** Filters as a CSS value: only what is set. */
export function formatFilters(filters: Filters | undefined): string {
  if (!filters) return "";
  const parts: string[] = [];
  if (filters.blur) parts.push(`blur(${round(filters.blur)}px)`);
  for (const name of PERCENT) if (filters[name] !== undefined) parts.push(`${name}(${round(filters[name]!)}%)`);
  if (filters.hue) parts.push(`hue-rotate(${round(filters.hue)}deg)`);
  return parts.join(" ");
}

// ---- Gradients

type Gradient = Extract<FillLayer, { kind: "gradient" }>;

const SIDES: Record<string, number> = { "to top": 0, "to right": 90, "to bottom": 180, "to left": 270 };

/** Colour stops (`rgb(0, 0, 0) 0%, red 50%, blue`) as a list from 0 to 100: a stop with no place is spread between those that have one. Null when a stop has a length or a hint. */
function parseStops(parts: string[]): Gradient["stops"] | null {
  const raw: { color: string; at?: number }[] = [];
  for (const part of parts) {
    const colour = part.match(new RegExp(`^(${COLOUR.source})`, "i"));
    if (!colour) return null;
    const places = part.slice(colour[0].length).trim().split(/\s+/).filter(Boolean);
    if (places.some((place) => !/^-?\d*\.?\d+%$/.test(place))) return null;
    if (!places.length) raw.push({ color: colour[0] });
    for (const place of places) raw.push({ color: colour[0], at: parseFloat(place) });
  }
  if (raw.length < 2) return null;
  if (raw[0].at === undefined) raw[0].at = 0;
  if (raw[raw.length - 1].at === undefined) raw[raw.length - 1].at = 100;
  for (let at = 1; at < raw.length; at++) {
    if (raw[at].at !== undefined) continue;
    let end = at;
    while (raw[end].at === undefined) end++;
    const from = raw[at - 1].at!;
    for (let step = at; step < end; step++) raw[step].at = from + ((raw[end].at! - from) * (step - at + 1)) / (end - at + 1);
  }
  return raw.map((one) => ({ color: one.color, at: round(Math.min(100, Math.max(0, one.at!))) }));
}

/** One computed gradient layer as a fill; null where it is not one the fills can say (repeating, hints, corner keywords, lengths), so it is kept as CSS. */
export function parseGradient(layer: string): Gradient | null {
  const match = layer.match(/^(linear|radial|conic)-gradient\(([\s\S]*)\)$/);
  if (!match) return null;
  const shape = match[1] as Gradient["shape"];
  const parts = splitTop(match[2]);
  let angle = shape === "linear" ? 180 : 0;
  let at: Gradient["at"];
  const first = parts[0] ?? "";
  const isColour = new RegExp(`^(${COLOUR.source})`, "i").test(first) && !/^(to|circle|ellipse|from|at|closest|farthest)\b/.test(first);
  if (!isColour) {
    parts.shift();
    if (shape === "linear") {
      if (/^-?\d*\.?\d+deg$/.test(first)) angle = parseFloat(first);
      else if (first in SIDES) angle = SIDES[first];
      else return null;
    } else {
      const position = first.match(/(?:^|\s)at\s+(-?\d*\.?\d+)%\s+(-?\d*\.?\d+)%$/);
      const rest = first.replace(/(?:^|\s)at\s+.*$/, "").trim();
      if (position) at = { x: parseFloat(position[1]), y: parseFloat(position[2]) };
      else if (/\bat\b/.test(first)) return null;
      if (shape === "radial" && rest && rest !== "ellipse" && rest !== "circle") return null;
      if (shape === "conic") {
        const from = rest.match(/^from\s+(-?\d*\.?\d+)deg$/);
        if (from) angle = parseFloat(from[1]);
        else if (rest) return null;
      }
    }
  }
  const stops = parseStops(parts);
  return stops ? { kind: "gradient", shape, angle, ...(at ? { at } : {}), stops } : null;
}

/** The gradient layers of a computed `background-image`: the ones the fills can say, top first, and the rest left as the CSS they were. */
export function parseGradients(backgroundImage: string): { fills: Gradient[]; raw: string } {
  const fills: Gradient[] = [];
  const raw: string[] = [];
  for (const layer of splitTop(backgroundImage)) {
    if (!/^(repeating-)?(linear|radial|conic)-gradient\(/.test(layer)) continue;
    const parsed = parseGradient(layer);
    if (parsed) fills.push(parsed);
    else raw.push(layer);
  }
  return { fills, raw: raw.join(", ") };
}

/** A gradient fill as the CSS that draws it. */
export function formatGradient(fill: Gradient): string {
  const stops = fill.stops.map((stop) => `${stop.color} ${round(stop.at)}%`).join(", ");
  const at = fill.at ? ` at ${round(fill.at.x)}% ${round(fill.at.y)}%` : "";
  if (fill.shape === "linear") return `linear-gradient(${round(fill.angle)}deg, ${stops})`;
  if (fill.shape === "radial") return `radial-gradient(ellipse${at}, ${stops})`;
  return `conic-gradient(from ${round(fill.angle)}deg${at}, ${stops})`;
}

// ---- Turning

/** A computed matrix as a turn in degrees, when it only turns (no scale, no skew): else null, and it is kept as the matrix. */
export function rotationOf([a, b, c, d]: [number, number, number, number]): number | null {
  const turns = Math.abs(a * a + b * b - 1) < 0.001 && Math.abs(c * c + d * d - 1) < 0.001 && Math.abs(a * c + b * d) < 0.001 && Math.abs(a * d - b * c - 1) < 0.001;
  return turns ? round((Math.atan2(b, a) * 180) / Math.PI) : null;
}
