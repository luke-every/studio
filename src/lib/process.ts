import { z } from "zod";

/**
 * A prototype's process: the steps its team takes it through, in the order they were added. Copy and review steps are the requests already kept
 * (`copy-requests/`, `reviews/`), so nothing is said twice; what is kept here are the steps that have no request of their own: a handoff to the
 * engineers, or any other step somebody names. A step that is finished is closed and stays in the trail; it is taken out only when the person who looks after it chooses to.
 */
export const stepSchema = z.object({
  id: z.string().min(1),
  kind: z.enum(["handoff", "other"]),
  name: z.string().min(1).max(80),
  by: z.string().min(1),
  at: z.string(),
  closedAt: z.string().optional(),
  /** A handoff updated after it was made: each time, and by whom. */
  updates: z.array(z.object({ at: z.string(), by: z.string() })).max(200).optional(),
});
export const stepsFileSchema = z.array(stepSchema).max(200);
export type ProcessStep = z.infer<typeof stepSchema>;
