import type { TypeStyle } from "./type-styles.ts";

/**
 * The type system of what is prototyped: the styles the design is made in and the build is written in, one list for all of it. The canvas offers them as presets, cleanup
 * finds sizes typed in by hand and offers the style that fits, and a text written to code names its style (`heading-h2`) rather than five loose classes. The class is a
 * Tailwind utility, defined once in the prototype's stylesheet (`typeUtilitiesCss`, put there by `registry/type-styles-install.ts`) and by the developers in the website's.
 *
 * Display and headings are set in Marist (which has only its Book weight), the rest in Diatype; every style is tracked at -2%. Size / line height in pixels.
 */
type Row = { id: string; label: string; group: TypeStyle["group"]; size: number; leading: number; weight: 400 | 500 | 700; family: "diatype" | "marist" };

const ROWS: Row[] = [
  { id: "display-large", label: "Display / Large", group: "Headings", size: 48, leading: 52, weight: 400, family: "marist" },
  { id: "heading-h1", label: "Heading / H1", group: "Headings", size: 34, leading: 38, weight: 400, family: "marist" },
  { id: "heading-h2", label: "Heading / H2", group: "Headings", size: 28, leading: 32, weight: 400, family: "marist" },
  { id: "heading-h3", label: "Heading / H3", group: "Headings", size: 24, leading: 30, weight: 400, family: "marist" },
  { id: "heading-h4", label: "Heading / H4", group: "Headings", size: 18, leading: 26, weight: 400, family: "marist" },
  { id: "heading-h5", label: "Heading / H5", group: "Headings", size: 16, leading: 24, weight: 400, family: "marist" },
  { id: "body-xl-regular", label: "Body / XL / Regular", group: "Text", size: 20, leading: 28, weight: 400, family: "diatype" },
  { id: "body-xl-medium", label: "Body / XL / Medium", group: "Text", size: 20, leading: 28, weight: 500, family: "diatype" },
  { id: "body-lg-regular", label: "Body / LG / Regular", group: "Text", size: 18, leading: 26, weight: 400, family: "diatype" },
  { id: "body-lg-medium", label: "Body / LG / Medium", group: "Text", size: 18, leading: 26, weight: 500, family: "diatype" },
  { id: "body-base-regular", label: "Body / Base / Regular", group: "Text", size: 16, leading: 24, weight: 400, family: "diatype" },
  { id: "body-base-medium", label: "Body / Base / Medium", group: "Text", size: 16, leading: 24, weight: 500, family: "diatype" },
  { id: "body-sm-regular", label: "Body / SM / Regular", group: "Text", size: 14, leading: 18, weight: 400, family: "diatype" },
  { id: "body-sm-medium", label: "Body / SM / Medium", group: "Text", size: 14, leading: 18, weight: 500, family: "diatype" },
  { id: "body-sm-bold", label: "Body / SM / Bold", group: "Text", size: 14, leading: 18, weight: 700, family: "diatype" },
  { id: "caption-regular", label: "Caption / Regular", group: "Text", size: 12, leading: 16, weight: 400, family: "diatype" },
  { id: "caption-medium", label: "Caption / Medium", group: "Text", size: 12, leading: 16, weight: 500, family: "diatype" },
  { id: "button-label", label: "Button / Label", group: "Labels", size: 14, leading: 20, weight: 500, family: "diatype" },
];

/** Every style is tracked at this, in percent of its size. */
export const TRACKING = -2;

export const PROTOTYPE_TYPE_STYLES: TypeStyle[] = ROWS.map((row) => ({
  id: row.id,
  label: row.label,
  group: row.group,
  size: row.size,
  weight: row.weight,
  lineHeight: Math.round((row.leading / row.size) * 10000) / 100,
  letterSpacing: TRACKING,
  family: row.family,
}));

/** The leading of a style in pixels (the line height as a percentage of the size, drawn back). */
const leadingPx = (style: TypeStyle) => Math.round((style.lineHeight / 100) * style.size);

/** The styles as custom properties, for a canvas to draw a layer that is linked to one: the names `layer-boxes` reads (`--type-<id>-size` and so on). */
export function typeVariables(): Record<string, string> {
  return Object.fromEntries(
    PROTOTYPE_TYPE_STYLES.flatMap((style) => [
      [`--type-${style.id}-size`, `${style.size}px`],
      [`--type-${style.id}-weight`, String(style.weight)],
      [`--type-${style.id}-leading`, String(style.lineHeight / 100)],
      [`--type-${style.id}-tracking`, `${style.letterSpacing / 100}em`],
    ]),
  );
}

export const TYPE_BLOCK_START = "/* studio:type-styles — written by Studio, replaced as a whole. */";
export const TYPE_BLOCK_END = "/* /studio:type-styles */";

/** The Tailwind utilities, one per style: what a class such as `heading-h2` is in a prototype's stylesheet, between markers so it can be put there again as it changes. */
export function typeUtilitiesCss(): string {
  const utilities = PROTOTYPE_TYPE_STYLES.map(
    (style) =>
      `@utility ${style.id} {\n  font-family: var(${style.family === "marist" ? "--font-serif" : "--font-sans"});\n  font-size: ${style.size}px;\n  line-height: ${leadingPx(style)}px;\n  font-weight: ${style.weight};\n  letter-spacing: ${style.letterSpacing / 100}em;\n}`,
  );
  return `${TYPE_BLOCK_START}\n${utilities.join("\n")}\n${TYPE_BLOCK_END}\n`;
}

/** A stylesheet with the block in it: put at the end the first time, and replaced in place after, so what the prototype wrote for itself is never touched. */
export function withTypeStyles(sheet: string): string {
  const block = typeUtilitiesCss();
  const start = sheet.indexOf(TYPE_BLOCK_START);
  const end = sheet.indexOf(TYPE_BLOCK_END);
  if (start !== -1 && end > start) return sheet.slice(0, start) + block + sheet.slice(end + TYPE_BLOCK_END.length).replace(/^\n/, "");
  return `${sheet.replace(/\s*$/, "\n")}\n${block}`;
}
