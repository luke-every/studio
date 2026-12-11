import { z } from "zod";

/**
 * A prototype's flow: the screens it is made of and the taps that lead
 * between them, shown on the studio's canvas.
 *
 * It lives in the same `studio.json` as the controls, so a version carries
 * the flow that matches its own code. A screen is reached the way a control
 * is: by URL parameters on the prototype's address, so the prototype needs no
 * studio code in it. /push writes the flow when the prototype has more than
 * one screen, and leaves it out when it hasn't.
 */

const screen = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  /** The URL parameters that open the prototype on this screen. */
  params: z.record(z.string(), z.string()).default({}),
  /** An address of its own, when it isn't a screen of the prototype (a component placed on the canvas); the parameters are put on it. */
  url: z.string().optional(),
  /** Being made (a variant the studio is copying the code for): drawn as a placeholder that breathes, and not edited, until it is there. */
  pending: z.boolean().optional(),
});

export const flowSchema = z.object({
  flow: z.object({
    screens: z.array(screen).min(2),
    edges: z.array(z.object({ from: z.string(), to: z.string(), label: z.string().optional() })).default([]),
  }),
});

export type Flow = z.infer<typeof flowSchema>["flow"];
export type FlowScreen = Flow["screens"][number];

/** The address with a screen's parameters set on it (keeping any already there, such as controls). */
export function withParams(url: string, params: Record<string, string>) {
  const [path, query = ""] = url.split("?");
  const merged = new URLSearchParams(query);
  for (const [key, value] of Object.entries(params)) merged.set(key, value);
  const text = merged.toString();
  return text ? `${path}?${text}` : path;
}

export type Placed = { x: number; y: number };

/** How many steps away from the first screen each screen is. Screens nothing leads to come last. */
function stepsFromStart(flow: Flow) {
  // Nothing leads anywhere (the variants of a prototype, side by side): in the order given.
  if (!flow.edges.length) return new Map(flow.screens.map(({ id }, index) => [id, index]));
  const depth = new Map<string, number>();
  const queue = [flow.screens[0].id];
  depth.set(queue[0], 0);
  for (let i = 0; i < queue.length; i++) {
    for (const edge of flow.edges) {
      if (edge.from === queue[i] && !depth.has(edge.to)) {
        depth.set(edge.to, depth.get(queue[i])! + 1);
        queue.push(edge.to);
      }
    }
  }
  const last = Math.max(...depth.values());
  return new Map(flow.screens.map(({ id }) => [id, depth.get(id) ?? last + 1]));
}

/**
 * Where each screen goes: a column for each step away from the first screen,
 * screens that share a step stacked in that column. A long flow wraps onto
 * further rows after `perRow` columns, like text, so it doesn't run off as a
 * strip too thin to read. Screens are `cell.height` tall unless `heights` says
 * how tall each one's cell is (its page, its name and the gap below), in which
 * case a column is as tall as its screens add up to.
 */
export function layoutFlow(flow: Flow, cell: { width: number; height: number }, perRow = Infinity, heights?: (id: string) => number, extras?: (id: string) => number) {
  const heightOf = heights ?? (() => cell.height);
  const steps = stepsFromStart(flow);
  const stacked = new Map<number, number>();
  const slot = new Map<string, { step: number; above: number }>();
  const columnHeight = new Map<number, number>();
  for (const { id } of flow.screens) {
    const step = steps.get(id)!;
    stacked.set(step, (stacked.get(step) ?? 0) + 1);
    const above = columnHeight.get(step) ?? 0;
    columnHeight.set(step, above + heightOf(id));
    slot.set(id, { step, above });
  }

  // Each band of columns is as tall as its tallest column.
  const bands: number[] = [];
  for (const [step, total] of columnHeight) {
    const band = Math.floor(step / perRow);
    bands[band] = Math.max(bands[band] ?? 0, total);
  }
  const offsets = bands.map((_, i) => bands.slice(0, i).reduce((sum, band) => sum + band, 0));

  // A column is wider by what its widest screen asks for beyond the cell (room beside it for something drawn there).
  const extra = new Map<number, number>();
  for (const { id } of flow.screens) extra.set(steps.get(id)!, Math.max(extra.get(steps.get(id)!) ?? 0, extras?.(id) ?? 0));
  const columnX = (step: number) => {
    let x = 0;
    for (let at = step - (step % perRow); at < step; at++) x += cell.width + (extra.get(at) ?? 0);
    return x;
  };
  const placed = new Map<string, Placed>();
  for (const [id, { step, above }] of slot) {
    placed.set(id, { x: columnX(step), y: offsets[Math.floor(step / perRow)] + above });
  }
  // A flow with no screens is nothing: without this its width would be the largest of no numbers, minus infinity.
  if (!stacked.size) return { placed, width: 0, height: 0, columns: 0 };
  const last = Math.max(...stacked.keys());
  const bandWidths = new Map<number, number>();
  for (let step = 0; step <= last; step++) bandWidths.set(Math.floor(step / perRow), (bandWidths.get(Math.floor(step / perRow)) ?? 0) + cell.width + (extra.get(step) ?? 0));
  return { placed, width: Math.max(...bandWidths.values()), height: bands.reduce((sum, band) => sum + band, 0), columns: Math.max(...stacked.keys()) + 1 };
}

/** How many columns to a row make the whole flow as large as it can be on screen in this room. */
export function bestPerRow(flow: Flow, cell: { width: number; height: number }, room: { width: number; height: number }) {
  const total = layoutFlow(flow, cell).columns;
  let best = total;
  let bestScale = 0;
  for (let n = total; n >= 1; n--) {
    const { width, height } = layoutFlow(flow, cell, n);
    const scale = Math.min(room.width / width, room.height / height);
    if (scale > bestScale * 1.02) {
      best = n;
      bestScale = scale;
    }
  }
  return best;
}

/** What one copy of a screen is called: the screen as one device shows it. A device's id has no slash in it, so the screen's is everything after the first. */
export const copyKey = (device: string, id: string) => `${device}/${id}`;
export const screenOfCopy = (key: string) => key.slice(key.indexOf("/") + 1);

/**
 * Several devices' copies of every screen, each screen's side by side where the layout put the screen: the first
 * device's where it was, the next to its right after `gap`, and so on. A screen's copies stay together, so the same
 * screen is seen at each size at a glance. Each is placed under its copy's key.
 */
export function spreadCopies(placed: Map<string, Placed>, devices: { id: string; width: number }[], gap: number) {
  const copies = new Map<string, Placed>();
  let x = 0;
  for (const device of devices) {
    for (const [id, spot] of placed) copies.set(copyKey(device.id, id), { x: spot.x + x, y: spot.y });
    x += device.width + gap;
  }
  return copies;
}

/**
 * How far what is at `point` moved when the copies were laid out again (a device switched on or off): as far as the
 * copy nearest it that is in both layouts. Somebody who has moved the view is kept looking at the same thing by moving
 * the view as far.
 */
export function followShift(before: Map<string, Placed>, after: Map<string, Placed>, point: Placed) {
  let held: { id: string; spot: Placed; away: number } | null = null;
  for (const [id, spot] of before) {
    const away = Math.hypot(spot.x - point.x, spot.y - point.y);
    if (after.has(id) && (!held || away < held.away)) held = { id, spot, away };
  }
  const now = held && after.get(held.id);
  return held && now ? { x: now.x - held.spot.x, y: now.y - held.spot.y } : { x: 0, y: 0 };
}

/**
 * The scale and place that show a canvas `content` big in a `room` with `inset` kept clear around it: as tall as the
 * room, and as wide as the row is, the start of it at the left unless all of it fits.
 */
export function fitView(content: { width: number; height: number }, room: { width: number; height: number }, inset: { top: number; side: number }, least: number) {
  const space = { width: room.width - inset.side * 2, height: room.height - inset.top - inset.side };
  const scale = Math.max(least, Math.min(1, space.height / content.height));
  const across = content.width * scale;
  return { scale, x: across <= space.width ? (room.width - across) / 2 : inset.side, y: inset.top + (space.height - content.height * scale) / 2 };
}
