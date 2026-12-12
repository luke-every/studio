#!/usr/bin/env node
/** Checks the auto layout maths without a browser: node --no-warnings scripts/check-layout.mjs. Prints nothing when everything holds. */
import { detectLayout, fitLayout, flow, snapSpacing } from "../src/lib/canvas-layout.ts";

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};
const box = (id, x, y, width, height) => ({ id, x, y, width, height });

check("snaps to the scale", snapSpacing(23) === 24 && snapSpacing(5) === 4 && snapSpacing(0) === 0);
check("keeps a gap far from the scale", snapSpacing(150) === 150 || snapSpacing(150) === 144, String(snapSpacing(150)));

// Side by side: a row, the gap between them, top-aligned.
{
  const found = detectLayout([box("a", 0, 0, 100, 40), box("b", 124, 0, 80, 40), box("c", 228, 0, 60, 40)]);
  check("row", found.direction === "row" && found.gap === 24 && found.align === "start", JSON.stringify(found));
}
// Stacked, centred across.
{
  const found = detectLayout([box("a", 0, 0, 100, 40), box("b", 10, 52, 80, 40), box("c", 20, 104, 60, 40)]);
  check("column, centred", found.direction === "column" && found.gap === 12 && found.align === "center", JSON.stringify(found));
}
// Flowing puts them in the order they sit, and sizes the whole.
{
  const out = flow([box("b", 300, 0, 50, 20), box("a", 0, 5, 40, 30)], { direction: "row", gap: 8, align: "center", padding: 4 });
  check("order and gap", out.positions.a.x === 4 && out.positions.b.x === 52, JSON.stringify(out.positions));
  check("centred across", out.positions.a.y === 4 && out.positions.b.y === 9, JSON.stringify(out.positions));
  check("size", out.width === 4 + 40 + 8 + 50 + 4 && out.height === 38, `${out.width}x${out.height}`);
}

// A grid: two columns, each as wide as its widest, each row as tall as its tallest, in reading order whatever order they come in.
{
  const out = flow([box("d", 50, 40, 10, 30), box("a", 0, 0, 40, 20), box("c", 0, 40, 40, 10), box("b", 50, 0, 20, 20)], { direction: "grid", columns: 2, gap: 8, rowGap: 4, align: "start", padding: 0 });
  const at = (id) => JSON.stringify(out.positions[id]);
  check("grid cells", at("a") === '{"x":0,"y":0}' && at("b") === '{"x":48,"y":0}' && at("c") === '{"x":0,"y":24}' && at("d") === '{"x":48,"y":24}', JSON.stringify(out.positions));
  check("grid size", out.width === 68 && out.height === 54, `${out.width}x${out.height}`);
}

// Padding per side, and spreading along the direction.
{
  const out = flow([box("a", 0, 0, 40, 20), box("b", 60, 0, 40, 20)], { direction: "row", gap: 8, align: "start", padding: 4, paddingX: 10, paddingY: 2, justify: "between" }, { main: 200 });
  check("per-side padding", out.positions.a.x === 10 && out.positions.a.y === 2, JSON.stringify(out.positions));
  check("spreads to the ends", out.positions.b.x === 10 + 40 + (200 - 80) , JSON.stringify(out.positions));
}

// Packed to the centre or the end of the room along the direction, the frame's size holds.
{
  const kids = [box("a", 0, 0, 40, 20), box("b", 50, 0, 40, 20)];
  const centred = flow(kids, { direction: "row", gap: 10, align: "start", padding: 0, justify: "center" }, { main: 200 });
  check("centred along", centred.positions.a.x === 55 && centred.positions.b.x === 105 && centred.width === 200, JSON.stringify(centred));
  const ended = flow(kids, { direction: "column", gap: 0, align: "start", padding: 4, justify: "end" }, { main: 100 });
  check("ended along", ended.positions.a.y === 4 + 60 && ended.positions.b.y === 4 + 60 + 20 && ended.height === 108, JSON.stringify(ended));
  const hugging = flow(kids, { direction: "row", gap: 10, align: "start", padding: 0, justify: "center" });
  check("no room, no offset", hugging.positions.a.x === 0 && hugging.width === 90, JSON.stringify(hugging));
}

// Turning auto layout on changes nothing: the card is 109 x 123 with 12, MEALS and a price centred in it, and a badge hanging over the top edge.
{
  const card = { x: 0, y: 0, width: 109, height: 123 };
  const kids = [box("12", 46, 32, 17, 20), box("meals", 34.5, 54, 40, 16), box("price", 22, 72, 65, 18), box("badge", 15, -10, 38, 21)];
  const fit = fitLayout(detectLayout(kids.filter((one) => one.id !== "badge")), kids, card);
  check("an overhang is left out of the flow", fit.absolute.join() === "badge", fit.absolute.join());
  check("it is a column, centred, and reproduces where they are", fit.layout.direction === "column" && fit.layout.align === "center" && fit.off <= 0.5, JSON.stringify(fit));
  check("the frame is not changed in size", !fit.fixed.x && !fit.fixed.y, JSON.stringify(fit.fixed));
  const placed = flow(kids.filter((one) => one.id !== "badge"), fit.layout, { main: 123 - 2 * fit.layout.paddingY, cross: 109 - 2 * fit.layout.paddingX });
  check("nothing moves, in the same order", kids.slice(0, 3).every((one) => Math.abs(placed.positions[one.id].x - one.x) <= 0.5 && Math.abs(placed.positions[one.id].y - one.y) <= 0.5), JSON.stringify(placed.positions));
  // Room that is not the same on both sides keeps the frame its size and packs to the nearer side.
  const top = [box("a", 10, 24, 80, 20), box("b", 10, 52, 80, 20)];
  const uneven = fitLayout(detectLayout(top), top, { x: 0, y: 0, width: 100, height: 245 });
  check("uneven room keeps the height and packs to the top", uneven.fixed.y && uneven.layout.justify === "start" && uneven.layout.paddingY === 24 && uneven.layout.gap === 8 && uneven.off <= 0.5, JSON.stringify(uneven));
}

// Centred things in a column share the same middle across: as a row their order is a tie, and a tie keeps the order they were given in (not float noise).
{
  const centred = [[19, 20], [39, 16], [32.3, 9], [22, 17]].map(([width, height], i) => box("abcd"[i], -69.2 + (i % 2 ? 0.2 : -0.1) - width / 2, 0, width, height));
  const asRow = flow(centred, { direction: "row", gap: 2, align: "center", padding: 0 });
  const order = Object.entries(asRow.positions).sort((a, b) => a[1].x - b[1].x).map(([id]) => id).join("");
  check("a tie keeps the given order", order === "abcd", order);
}

// A chain of middles each within the tie of the next is one cluster and keeps the given order, whatever order the sort meets them in.
{
  const chain = [[3, "c"], [1.5, "b"], [0, "a"]].map(([x, id]) => box(id, x - 5, 0, 10, 10));
  const out = flow(chain, { direction: "row", gap: 0, align: "start", padding: 0 });
  const order = Object.entries(out.positions).sort((a, b) => a[1].x - b[1].x).map(([id]) => id).join("");
  check("a chain of near middles keeps the given order", order === "cba", order);
}

// A lone child in the middle of its frame fits start as well as centre: the centre it was detected as is the one kept, so resizing the frame keeps it in the middle.
{
  const frame = { x: 0, y: 0, width: 100, height: 100 };
  const lone = [box("a", 30, 40, 40, 20)];
  const fit = fitLayout({ direction: "column", gap: 0, align: "center", padding: 0 }, lone, frame);
  check("a centred lone child stays centre", fit.layout.align === "center" && fit.off <= 0.5, `${fit.layout.align} off ${fit.off}`);
}

if (failures.length) {
  console.log(failures.map((failure) => `FAIL ${failure}`).join("\n"));
  process.exit(1);
}
