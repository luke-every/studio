/**
 * Auto layout for what is on the canvas: reading how a few things are arranged (side by side or stacked, how far apart, how they
 * line up) and flowing them that way. Pure, in whatever unit the caller uses (the canvas passes real pixels), so it can be checked
 * in Node (scripts/check-layout.mjs).
 */
export type Box = { id: string; x: number; y: number; width: number; height: number };
export type Layout = {
  /** A row, a column, or a grid (CSS grid: `columns` across, as many rows as it takes, each column as wide as its widest and each row as tall as its tallest). */
  direction: "row" | "column" | "grid";
  /** A grid's number of columns (two when absent). */
  columns?: number;
  /** A grid's gap between rows (the gap, when absent); `gap` is then the one between columns. */
  rowGap?: number;
  gap: number;
  align: "start" | "center" | "end";
  padding: number;
  /** Padding for just the sides (left and right) or the ends (top and bottom) when it differs from `padding`. */
  paddingX?: number;
  paddingY?: number;
  /** Along the direction: packed to the `start`, the `center` or the `end` of the room the frame gives them, or `between` spreads them to the ends (the gap is then the least). */
  justify?: "start" | "center" | "end" | "between";
};
/** The padding along x and along y. */
export const paddingOf = (layout: Layout) => ({ x: layout.paddingX ?? layout.padding, y: layout.paddingY ?? layout.padding });

/** The website's own spacing: Tailwind's default scale, which it doesn't override (`gap-1` is 4px, `gap-6` 24px). */
export const SPACING = [0, 2, 4, 6, 8, 10, 12, 14, 16, 20, 24, 28, 32, 36, 40, 44, 48, 56, 64, 80, 96, 112, 128, 144, 160, 192, 224, 256];

/** The nearest step on the scale; a gap that is not near one (further than 3px) is kept as it is. */
export function snapSpacing(px: number): number {
  const value = Math.max(0, px);
  const near = SPACING.reduce((best, step) => (Math.abs(step - value) < Math.abs(best - value) ? step : best), 0);
  return Math.abs(near - value) <= 3 ? near : Math.round(value);
}

/** Middles this close along the direction are the same place: their order is not read from the numbers. */
const TIE = 2;

/**
 * Ordered by where the middle of each is along the direction. Sorted strictly first (a "close enough is equal" comparison is not a real order, and a sort can scramble a chain of
 * them), then each run whose middles are each within `TIE` of the one before it is put back in the order the boxes were given in.
 */
function tied(boxes: Box[], middle: (one: Box) => number): Box[] {
  const given = new Map(boxes.map((one, i) => [one, i]));
  const sorted = [...boxes].sort((a, b) => middle(a) - middle(b) || given.get(a)! - given.get(b)!);
  const out: Box[] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1;
    while (j < sorted.length && middle(sorted[j]) - middle(sorted[j - 1]) <= TIE) j++;
    out.push(...sorted.slice(i, j).sort((a, b) => given.get(a)! - given.get(b)!));
    i = j;
  }
  return out;
}

const overlap = (a0: number, a1: number, b0: number, b1: number) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));

/** How the boxes are arranged: the direction they run in, the gap between neighbours and how they line up across it. */
export function detectLayout(boxes: Box[], force?: "row" | "column"): Layout & { direction: "row" | "column" } {
  let across = 0;
  let down = 0;
  for (let i = 0; i < boxes.length; i++)
    for (let j = i + 1; j < boxes.length; j++) {
      const [a, b] = [boxes[i], boxes[j]];
      across += overlap(a.y, a.y + a.height, b.y, b.y + b.height);
      down += overlap(a.x, a.x + a.width, b.x, b.x + b.width);
    }
  // Side by side shares height; stacked shares width. With neither (a scatter), whichever way the centres are more spread out.
  let direction: "row" | "column" = "row";
  if (down > across) direction = "column";
  else if (down === across && boxes.length > 1) {
    const cx = boxes.map((one) => one.x + one.width / 2);
    const cy = boxes.map((one) => one.y + one.height / 2);
    if (Math.max(...cy) - Math.min(...cy) > Math.max(...cx) - Math.min(...cx)) direction = "column";
  }
  if (force) direction = force;
  const row = direction === "row";
  const start = (one: Box) => (row ? one.x : one.y);
  const length = (one: Box) => (row ? one.width : one.height);
  const sorted = [...boxes].sort((a, b) => start(a) + length(a) / 2 - (start(b) + length(b) / 2));
  const gaps = sorted.slice(1).map((one, i) => Math.max(0, start(one) - (start(sorted[i]) + length(sorted[i]))));
  const middle = [...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)] ?? 0;
  const cross = (one: Box) => (row ? [one.y, one.height] : [one.x, one.width]);
  const spread = (value: (one: Box) => number) => (boxes.length ? Math.max(...boxes.map(value)) - Math.min(...boxes.map(value)) : 0);
  const options: [Layout["align"], number][] = [
    ["start", spread((one) => cross(one)[0])],
    ["center", spread((one) => cross(one)[0] + cross(one)[1] / 2)],
    ["end", spread((one) => cross(one)[0] + cross(one)[1])],
  ];
  const fitting = options.filter(([, apart]) => apart <= 2).sort((a, b) => a[1] - b[1])[0];
  return { direction, gap: snapSpacing(middle), align: fitting?.[0] ?? "start", padding: 0 };
}

/** A box that is wholly inside the frame (a pixel either way); one that hangs out of it is not part of what the frame lays out. */
export const insideFrame = (one: Box, frame: { x: number; y: number; width: number; height: number }, near = 1) =>
  one.x >= frame.x - near && one.y >= frame.y - near && one.x + one.width <= frame.x + frame.width + near && one.y + one.height <= frame.y + frame.height + near;

/**
 * Turning auto layout on for a frame that already has things in it must change nothing: what is in it stays where it is, in the order it is in, at the size it is.
 * So the values are read off what is there, not chosen: the padding and the gap exactly as they are (Cleanup brings them to the scale later), and of the ways it could be
 * packed (each alignment across, start / centre / end / between along) the one that puts everything back where it was. A frame that hugging would change keeps the size it has
 * (`fixed`), and what hangs out of the frame (a badge over its edge) is left out of the flow (`absolute`) and stays where it is. `off` is how far the best way still leaves
 * anything from its place (0 when it is exact).
 */
export function fitLayout(
  layout: Layout & { direction: "row" | "column" },
  boxes: Box[],
  frame: { x: number; y: number; width: number; height: number },
): { layout: Layout; fixed: { x: boolean; y: boolean }; absolute: string[]; off: number } {
  const near = 1;
  const inFrame = (one: Box) => insideFrame(one, frame);
  const absolute = boxes.filter((one) => !inFrame(one)).map((one) => one.id);
  const local = boxes.filter(inFrame).map((one) => ({ ...one, x: one.x - frame.x, y: one.y - frame.y }));
  if (!local.length) return { layout, fixed: { x: false, y: false }, absolute, off: 0 };
  const row = layout.direction === "row";
  const [mainStart, mainSize, crossStart, crossSize] = row ? (["x", "width", "y", "height"] as const) : (["y", "height", "x", "width"] as const);
  const [mainRoom, crossRoom] = row ? [frame.width, frame.height] : [frame.height, frame.width];
  const lead = (key: "x" | "y") => Math.min(...local.map((one) => one[key]));
  const trail = (key: "x" | "y", size: "width" | "height", room: number) => room - Math.max(...local.map((one) => one[key] + one[size]));
  const [mainBefore, mainAfter] = [lead(mainStart), trail(mainStart, mainSize, mainRoom)];
  const [crossBefore, crossAfter] = [lead(crossStart), trail(crossStart, crossSize, crossRoom)];
  // The gap as it is: between neighbours in the order they sit in.
  const ordered = [...local].sort((a, b) => a[mainStart] + a[mainSize] / 2 - (b[mainStart] + b[mainSize] / 2));
  const gaps = ordered.slice(1).map((one, i) => Math.max(0, one[mainStart] - (ordered[i][mainStart] + ordered[i][mainSize])));
  const gap = gaps.length ? Math.round([...gaps].sort((a, b) => a - b)[Math.floor(gaps.length / 2)]) : layout.gap;
  const clean = (value: number) => Math.max(0, Math.round(value));
  let best: { layout: Layout; off: number } | null = null;
  // The alignment already detected is tried first, so where more than one reproduces the positions (a lone centred child fits start too) it is the one kept.
  for (const align of [layout.align, ...(["start", "center", "end"] as const).filter((one) => one !== layout.align)]) {
    for (const justify of ["start", "center", "end", "between"] as const) {
      const padMain = justify === "end" ? mainAfter : justify === "start" ? mainBefore : Math.min(mainBefore, mainAfter);
      const padCross = align === "end" ? crossAfter : align === "start" ? crossBefore : (crossBefore + crossAfter) / 2;
      const [padX, padY] = row ? [clean(padMain), clean(padCross)] : [clean(padCross), clean(padMain)];
      const candidate: Layout = { ...layout, gap, align, justify, padding: 0, paddingX: padX, paddingY: padY };
      const placed = flow(local, candidate, { main: mainRoom - 2 * (row ? padX : padY), cross: crossRoom - 2 * (row ? padY : padX) });
      const off = Math.max(...local.map((one) => Math.max(Math.abs(placed.positions[one.id].x - one.x), Math.abs(placed.positions[one.id].y - one.y))));
      if (!best || off < best.off - 0.01) best = { layout: candidate, off };
    }
  }
  const chosen = best!.layout;
  // Hugging is only kept where it gives the size the frame already is.
  const hugged = flow(local, chosen);
  const fixed = { x: Math.abs(hugged.width - frame.width) > near, y: Math.abs(hugged.height - frame.height) > near };
  return { layout: chosen, fixed, absolute, off: Math.round(best!.off * 10) / 10 };
}

/**
 * Where each box goes, from (0, 0), in the order they now sit along the direction, and how big the whole is. `inner` is the room the frame
 * gives them when it has a size of its own (its inside, along and across the direction): across, they line up in it; along, `between` spreads them over it.
 */
export function flow(boxes: Box[], layout: Layout, inner?: { cross?: number; main?: number }): { positions: Record<string, { x: number; y: number }>; width: number; height: number } {
  const pad = paddingOf(layout);
  if (layout.direction === "grid") return flowGrid(boxes, layout, pad);
  const row = layout.direction === "row";
  const [padMain, padCross] = row ? [pad.x, pad.y] : [pad.y, pad.x];
  const along = (one: Box) => (row ? one.x + one.width / 2 : one.y + one.height / 2);
  const sorted = tied(boxes, along);
  const crossSize = Math.max(inner?.cross ?? 0, ...boxes.map((one) => (row ? one.height : one.width)));
  const used = boxes.reduce((sum, one) => sum + (row ? one.width : one.height), 0);
  const gap = layout.justify === "between" && inner?.main !== undefined && sorted.length > 1 ? Math.max(layout.gap, (inner.main - used) / (sorted.length - 1)) : layout.gap;
  const positions: Record<string, { x: number; y: number }> = {};
  // Packed to the centre or the end, what is in it sits that far along the room the frame gives it (none when the frame has no size of its own: it hugs them).
  const free = layout.justify === "center" || layout.justify === "end" ? Math.max(0, (inner?.main ?? 0) - (used + gap * Math.max(0, sorted.length - 1))) : 0;
  const lead = layout.justify === "center" ? free / 2 : free;
  let cursor = padMain + lead;
  for (const one of sorted) {
    const own = row ? one.height : one.width;
    const room = crossSize - own;
    const offset = padCross + (layout.align === "center" ? room / 2 : layout.align === "end" ? room : 0);
    positions[one.id] = row ? { x: cursor, y: offset } : { x: offset, y: cursor };
    cursor += (row ? one.width : one.height) + gap;
  }
  const main = sorted.length ? cursor - gap + padMain + (free - lead) : padMain * 2;
  const cross = crossSize + padCross * 2;
  return { positions, width: row ? main : cross, height: row ? cross : main };
}

/** The grid: boxes in reading order (by how far down they are, then across), `columns` to a row, each column as wide as its widest box and each row as tall as its tallest. */
function flowGrid(boxes: Box[], layout: Layout, pad: { x: number; y: number }) {
  const columns = Math.max(1, Math.round(layout.columns ?? 2));
  const byDepth = [...boxes].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2));
  const rows: Box[][] = [];
  for (let i = 0; i < byDepth.length; i += columns) rows.push(byDepth.slice(i, i + columns).sort((a, b) => a.x + a.width / 2 - (b.x + b.width / 2)));
  const widths = Array.from({ length: Math.min(columns, boxes.length) }, (_, c) => Math.max(0, ...rows.map((row) => row[c]?.width ?? 0)));
  const heights = rows.map((row) => Math.max(0, ...row.map((one) => one.height)));
  const rowGap = layout.rowGap ?? layout.gap;
  const positions: Record<string, { x: number; y: number }> = {};
  let top = pad.y;
  rows.forEach((row, r) => {
    let left = pad.x;
    row.forEach((one, c) => {
      const [roomX, roomY] = [widths[c] - one.width, heights[r] - one.height];
      positions[one.id] = { x: left + (layout.align === "center" ? roomX / 2 : layout.align === "end" ? roomX : 0), y: top + (layout.align === "center" ? roomY / 2 : layout.align === "end" ? roomY : 0) };
      left += widths[c] + layout.gap;
    });
    top += heights[r] + rowGap;
  });
  const [across, down] = [widths.reduce((sum, one) => sum + one, 0) + layout.gap * Math.max(0, widths.length - 1), heights.reduce((sum, one) => sum + one, 0) + rowGap * Math.max(0, rows.length - 1)];
  return { positions, width: across + pad.x * 2, height: down + pad.y * 2 };
}
