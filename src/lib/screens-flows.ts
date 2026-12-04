import { z } from "zod";

/**
 * Screens, flows and notes, as docs/screens-and-flows.md describes them. Only their shape and limits are here: nothing reads or saves them yet.
 * They will live in a version's canvas file beside `pieces` and `frames`, saved by patch, and a screen's stored copy is a file of its own named by hash.
 */

export const LIMITS = { screens: 200, flows: 50, screensInFlow: 20, notes: 500, noteText: 2000, recording: 40 } as const;

/** An id the canvas makes: nothing that could become another path or collide with a key. */
const id = z.string().regex(/^[a-z0-9-]{3,40}$/i);
/** The name of a stored copy: the hash of what is in it. */
export const SNAPSHOT_HASH = /^[a-f0-9]{16,64}$/;
const breakpoint = z.enum(["mobile", "tablet", "desktop"]);

export const screenSchema = z.object({
  id,
  name: z.string().min(1).max(80),
  /** An address of its own, when it isn't a screen of the prototype. */
  url: z.string().max(500).optional(),
  /** The URL parameters that open the page on this screen. */
  params: z.record(z.string().max(60), z.string().max(500)).default({}),
  /** The clicks, in order, that reach it from `origin`: absent for a plain page. */
  steps: z.array(z.object({ click: z.string().min(1).max(500) })).max(40).optional(),
  origin: id.optional(),
  /** The stored copy of the page at each breakpoint, made the first time it is needed. */
  snapshot: z.partialRecord(breakpoint, z.string().regex(SNAPSHOT_HASH)).optional(),
  /** False: a visual reference, shown but never offered Play. */
  restorable: z.boolean().default(true),
});
export type Screen = z.infer<typeof screenSchema>;

export const flowSchema = z.object({
  id,
  name: z.string().min(1).max(80),
  /** One line; carries the condition ("returning customer, card expired"). */
  description: z.string().max(300).optional(),
  /** Screen ids, in order. One is allowed: a single screen is a flow of one. */
  screens: z.array(id).min(1).max(LIMITS.screensInFlow),
  /** The action that leads from one screen to the next ("Tap Pay now"). */
  edges: z.array(z.object({ from: id, to: id, label: z.string().max(120).optional() })).max(LIMITS.screensInFlow * 2).default([]),
  /** Play restores this screen's state first, then goes on with this flow. */
  continues: z.object({ flow: id, screen: id }).optional(),
});
export type Flow = z.infer<typeof flowSchema>;

export const noteSchema = z.object({
  id,
  /** What it is on: `screen:<id>`, `flow:<id>` or `component:<id>`. */
  on: z.string().regex(/^(screen|flow|component):[a-z0-9-]{3,40}$/i),
  text: z.string().min(1).max(LIMITS.noteText),
  by: z.string().max(80).optional(),
  at: z.string(),
  /** Only about this breakpoint, when it is. */
  breakpoint: breakpoint.optional(),
});
export type Note = z.infer<typeof noteSchema>;

/** Two screens are the same screen when the page, its parameters, the steps that reach it and where they begin are the same. */
export function screenKey(screen: Pick<Screen, "url" | "params" | "steps" | "origin">) {
  const params = Object.entries(screen.params ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([screen.url ?? "", params, (screen.steps ?? []).map((step) => step.click), screen.origin ?? ""]);
}

/** What is wrong with a flow among the screens there are, in words a person can act on; empty when nothing is. */
export function flowProblems(flow: Flow, screens: Pick<Screen, "id">[], flows: Pick<Flow, "id" | "screens">[] = []) {
  const known = new Set(screens.map((screen) => screen.id));
  const problems: string[] = [];
  for (const one of flow.screens) if (!known.has(one)) problems.push(`The flow uses a screen that isn't there (${one}).`);
  const inFlow = new Set(flow.screens);
  for (const edge of flow.edges) if (!inFlow.has(edge.from) || !inFlow.has(edge.to)) problems.push("A connection joins a screen that isn't in the flow.");
  if (flow.continues) {
    const from = flows.find((one) => one.id === flow.continues!.flow);
    if (!from || !from.screens.includes(flow.continues.screen)) problems.push("The flow continues from a screen that isn't there.");
    if (flow.continues.flow === flow.id) problems.push("A flow can't continue from itself.");
  }
  return problems;
}
