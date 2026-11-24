import { Page, readThemes, swatchOf, type Sheet } from "./colour.ts";
import { STEPS, type Step, type StepUsage } from "./type-usage.ts";

/**
 * The Type page of the design system: the scale that was chosen, set in the studio's own face, and under it each size the code uses today with where it is used
 * (how many elements, on what kind, and real words from the app set at that size) and where it would go. Pure (text in, layers out).
 *
 * The scale is a decision, not something read from the code: text 12, 14, 16, 18 and headings 20, 24, 32, 40, 48, 56 (Luke, 2026-11-24).
 */
export const PROPOSED = { text: [12, 14, 16, 18], headings: [20, 24, 32, 40, 48, 56] } as const;

/** The size a step is in pixels, read from `--fs-<step>` (rem, at 16px to the rem). */
export function pixelsOf(tokensCss: string, step: Step) {
  const match = tokensCss.match(new RegExp(`--fs-${step}:\\s*([\\d.]+)rem`));
  return match ? Math.round(Number(match[1]) * 16 * 100) / 100 : null;
}

/** The sizes of the new scale nearest to `px`: one, or two when it is exactly between them (a decision for a person). */
export function nearest(px: number) {
  const all: number[] = [...PROPOSED.text, ...PROPOSED.headings];
  const best = Math.min(...all.map((size) => Math.abs(size - px)));
  return all.filter((size) => Math.abs(size - px) === best);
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
  page.text("The scale, and where each size is used today.", 0, 52, 700, 13, { color: muted });

  // ---- The scale that was chosen.
  const top = 96;
  const sample = "Studio makes things visible";
  const rowFor = (size: number) => Math.ceil(size * 1.3) + 20;
  const textRows = PROPOSED.text.reduce((sum, size) => sum + rowFor(size), 0);
  const headingRows = PROPOSED.headings.reduce((sum, size) => sum + rowFor(size), 0);
  const scaleHeight = PAD + 18 + 24 + Math.max(textRows, headingRows) + PAD;
  const scale = page.frame("Scale", 0, top, WIDTH, scaleHeight, paper, { radius: 16, stroke: line });
  page.text("The scale", PAD, top + PAD, 300, 14, { weight: 500, parent: scale, family: "diatype" });
  const columns = [
    { title: "Text", sizes: PROPOSED.text, x: PAD, weight: 400, tracking: -1 },
    { title: "Headings", sizes: PROPOSED.headings, x: PAD + 560, weight: 500, tracking: -2 },
  ];
  for (const column of columns) {
    page.text(column.title, column.x, top + PAD + 28, 200, 11, { color: muted, parent: scale });
    let y = top + PAD + 18 + 24;
    for (const size of column.sizes) {
      page.text(String(size), column.x, y + (rowFor(size) - 20 - 13 * 1.3) / 2 + 10, 40, 13, { color: muted, parent: scale });
      words(column.title === "Text" ? sample : "Heading", column.x + 56, y + 10, size, { weight: column.weight, letterSpacing: column.tracking, parent: scale });
      y += rowFor(size);
    }
  }

  // ---- Today's sizes, and where they are used.
  const today = top + scaleHeight + 24;
  const ROW = (size: number) => Math.max(52, Math.ceil(size * 1.3) + 24);
  const steps = STEPS.flatMap((step) => {
    const px = pixelsOf(tokensCss, step);
    return px === null ? [] : [{ step, px }];
  });
  const todayHeight = PAD + 18 + 28 + steps.reduce((sum, one) => sum + ROW(one.px), 0) + PAD;
  const section = page.frame("Today", 0, today, WIDTH, todayHeight, paper, { radius: 16, stroke: line });
  page.text("Today, and where each size goes", PAD, today + PAD, 600, 14, { weight: 500, parent: section, family: "diatype" });
  const [colStep, colUsed, colWords, colGoes] = [PAD, PAD + 150, PAD + 560, PAD + 1220];
  for (const [label, x] of [["Size", colStep], ["Used by", colUsed], ["Set in it now", colWords], ["Goes to", colGoes]] as const) page.text(label, x, today + PAD + 28, 200, 11, { color: muted, parent: section });

  let y = today + PAD + 18 + 28;
  steps.forEach(({ step, px }, at) => {
    const height = ROW(px);
    const row = usage[step];
    const kinds = Object.entries(row.byTag).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([kind, count]) => `${kind} ${count}`).join(" · ");
    if (at > 0) page.frame("Rule", PAD, y, WIDTH - PAD * 2, 1, line, { parent: section });
    page.text(`text-${step} · ${px}px`, colStep, y, 140, 12, { parent: section, pitch: height });
    page.text(row.uses ? `${row.uses} uses   ${kinds}` : "Not used", colUsed, y, 380, 12, { parent: section, pitch: height, color: row.uses ? ink : muted });
    // Real words from the app, in the size they are set in now.
    const fits = Math.floor(600 / (px * 0.6));
    let shown = "";
    for (const example of row.examples) {
      const next = shown ? `${shown}   ·   ${example.text}` : example.text;
      if (next.length > fits) break;
      shown = next;
    }
    page.text(shown || (row.examples[0]?.text ?? "").slice(0, fits) || "(no words of its own)", colWords, y, 640, px, { parent: section, pitch: height, family: "diatype", weight: row.byTag.h1 || row.byTag.h2 ? 500 : 400, color: shown || row.examples[0] ? ink : muted });
    const goes = nearest(px);
    page.text(goes.length === 1 ? (goes[0] === px ? `${px}, as it is` : String(goes[0])) : `${goes.join(" or ")}`, colGoes, y, 160, 12, { parent: section, pitch: height, weight: 500 });
    y += height;
  });
  return { frames: page.frames, pieces: page.pieces, offsets: page.offsets, drawn: [], width: WIDTH };
}
