import { Page, readThemes, swatchOf, type Sheet } from "./colour.ts";
import { readTypeStyles } from "./type-styles.ts";
import { STEPS, type Step, type StepUsage } from "./type-usage.ts";

/**
 * The Type page of the design system: the scale, set in the studio's own face, and under it each size with where it is used (how many elements, on what kind,
 * and real words from the app set at that size). Pure (text in, layers out). The sizes are read from `tokens.css`; `SCALE` says which are text and which
 * are headings, and the check fails when it and the tokens differ.
 *
 * The scale was chosen by Luke (2026-11-24): text 11 (the properties panel and small labels), 12, 14, 16, 18; headings 20, 24, 32, 48.
 */
export const SCALE = { text: [11, 12, 14, 16, 18], headings: [20, 24, 32, 48] } as const;

/** The size a step is in pixels, read from `--fs-<step>` (rem, at 16px to the rem). */
export function pixelsOf(tokensCss: string, step: Step) {
  const match = tokensCss.match(new RegExp(`--fs-${step}:\\s*([\\d.]+)rem`));
  return match ? Math.round(Number(match[1]) * 16 * 100) / 100 : null;
}

const WIDTH = 1424;
const PAD = 24;

export function typeSheet(tokensCss: string, themeCss: string, usage: Record<Step, StepUsage>, origin: { x: number; y: number }): Sheet {
  const { light } = readThemes(tokensCss, themeCss);
  const colour = (name: string) => swatchOf(name, light)?.css ?? "transparent";
  const [ink, muted, paper, line] = [colour("--foreground"), colour("--foreground-muted"), colour("--background"), colour("--border")];
  const page = new Page(ink, muted, paper, line, "ds-type", origin);
  const face = { family: "diatype" as const };
  /** A line of the face, as wide as its words need. */
  const words = (text: string, x: number, y: number, size: number, options: { weight?: number; color?: string; parent?: string; letterSpacing?: number; pitch?: number } = {}) =>
    page.text(text, x, y, Math.ceil(text.length * size * 0.62) + 8, size, { ...face, ...options });

  page.text("Type", 0, 0, 400, 40, { weight: 500 });
  page.text("The scale, and where each size is used.", 0, 52, 700, 13, { color: muted });

  // ---- The scale.
  const top = 96;
  const sample = "Studio makes things visible";
  const rowFor = (size: number) => Math.ceil(size * 1.3) + 20;
  const textRows = SCALE.text.reduce((sum, size) => sum + rowFor(size), 0);
  const headingRows = SCALE.headings.reduce((sum, size) => sum + rowFor(size), 0);
  const scaleHeight = PAD + 18 + 24 + Math.max(textRows, headingRows) + PAD;
  const scale = page.frame("Scale", 0, top, WIDTH, scaleHeight, paper, { radius: 16, stroke: line });
  page.text("The scale", PAD, top + PAD, 300, 14, { weight: 500, parent: scale, family: "diatype" });
  const columns = [
    { title: "Text", sizes: SCALE.text as readonly number[], x: PAD, weight: 400, tracking: -1 },
    { title: "Headings", sizes: SCALE.headings as readonly number[], x: PAD + 560, weight: 500, tracking: -2 },
  ];
  for (const column of columns) {
    page.text(column.title, column.x, top + PAD + 28, 200, 11, { color: muted, parent: scale });
    let y = top + PAD + 18 + 24;
    for (const size of column.sizes) {
      page.text(`text-${size}`, column.x, y + (rowFor(size) - 20 - 13 * 1.3) / 2 + 10, 80, 12, { color: muted, parent: scale });
      words(column.title === "Text" ? sample : "Heading", column.x + 96, y + 10, size, { weight: column.weight, letterSpacing: column.tracking, parent: scale });
      y += rowFor(size);
    }
  }

  // ---- The styles: a size, a weight, a line height and a spacing together. Each specimen is linked to its style, so it is the style and not a copy of it.
  const styles = readTypeStyles(light);
  const stylesTop = top + scaleHeight + 24;
  const lineBox = (style: { size: number; lineHeight: number }) => (style.size * style.lineHeight) / 100;
  const styleRow = (style: { size: number; lineHeight: number }) => Math.max(52, Math.ceil(lineBox(style)) + 24);
  const stylesHeight = PAD + 18 + 28 + styles.reduce((sum, one) => sum + styleRow(one), 0) + PAD;
  const stylesFrame = page.frame("Styles", 0, stylesTop, WIDTH, stylesHeight, paper, { radius: 16, stroke: line });
  page.text("Typography styles", PAD, stylesTop + PAD, 600, 14, { weight: 500, parent: stylesFrame, family: "diatype" });
  for (const [label, x] of [["Style", PAD], ["Is", PAD + 200], ["Set in it", PAD + 560]] as const) page.text(label, x, stylesTop + PAD + 28, 200, 11, { color: muted, parent: stylesFrame });
  let styleTop = stylesTop + PAD + 18 + 28;
  styles.forEach((style, at) => {
    const height = styleRow(style);
    if (at > 0) page.frame("Rule", PAD, styleTop, WIDTH - PAD * 2, 1, line, { parent: stylesFrame });
    page.text(`type-${style.id}`, PAD, styleTop, 180, 12, { parent: stylesFrame, pitch: height });
    page.text(`${style.size} · ${style.weight === 500 ? "Medium" : style.weight === 400 ? "Regular" : style.weight} · ${style.lineHeight}% · ${style.letterSpacing}%`, PAD + 200, styleTop, 340, 12, { parent: stylesFrame, pitch: height, color: muted });
    page.text("Studio makes things visible", PAD + 560, styleTop + (height - lineBox(style)) / 2, 780, style.size, { parent: stylesFrame, family: "diatype", weight: style.weight, pitch: lineBox(style), letterSpacing: style.letterSpacing, typeStyle: style.id });
    styleTop += height;
  });

  // ---- Where each size is used.
  const used = stylesTop + stylesHeight + 24;
  const ROW = (size: number) => Math.max(52, Math.ceil(size * 1.3) + 24);
  const steps = STEPS.flatMap((step) => {
    const px = pixelsOf(tokensCss, step);
    return px === null ? [] : [{ step, px }];
  });
  const usedHeight = PAD + 18 + 28 + steps.reduce((sum, one) => sum + ROW(one.px), 0) + PAD;
  const section = page.frame("Used", 0, used, WIDTH, usedHeight, paper, { radius: 16, stroke: line });
  page.text("Where each size is used", PAD, used + PAD, 600, 14, { weight: 500, parent: section, family: "diatype" });
  const [colStep, colUsed, colWords] = [PAD, PAD + 150, PAD + 560];
  for (const [label, x] of [["Size", colStep], ["Used by", colUsed], ["Set in it, from the app", colWords]] as const) page.text(label, x, used + PAD + 28, 200, 11, { color: muted, parent: section });

  let y = used + PAD + 18 + 28;
  steps.forEach(({ step, px }, at) => {
    const height = ROW(px);
    const row = usage[step];
    const kinds = Object.entries(row.byTag).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([kind, count]) => `${kind} ${count}`).join(" · ");
    if (at > 0) page.frame("Rule", PAD, y, WIDTH - PAD * 2, 1, line, { parent: section });
    page.text(`text-${step} · ${px}px`, colStep, y, 140, 12, { parent: section, pitch: height });
    page.text(row.uses ? `${row.uses} uses   ${kinds}` : "Not used yet", colUsed, y, 380, 12, { parent: section, pitch: height, color: row.uses ? ink : muted });
    // Real words from the app, in the size they are set in.
    const fits = Math.floor(760 / (px * 0.6));
    let shown = "";
    for (const example of row.examples) {
      const next = shown ? `${shown}   ·   ${example.text}` : example.text;
      if (next.length > fits) break;
      shown = next;
    }
    const text = shown || (row.examples[0]?.text ?? "").slice(0, fits);
    page.text(text || "(no words of its own)", colWords, y, 840, px, { parent: section, pitch: height, family: "diatype", weight: row.byTag.h1 || row.byTag.h2 ? 500 : 400, color: text ? ink : muted });
    y += height;
  });
  return { frames: page.frames, pieces: page.pieces, offsets: page.offsets, drawn: [], width: WIDTH };
}
