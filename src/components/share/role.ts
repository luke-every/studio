/**
 * Who is looking at a share page, and so what the page offers them. Decided once, here, and read everywhere else: a feature is turned on for a role in this file
 * and nowhere in the page, so it can't be on for somebody it wasn't meant for (a stakeholder was once shown the writer's Submit button that way).
 *
 * - `viewer`: anybody with a share link, or the link to the copy document. Looks, comments, reads the document. Writes nothing.
 * - `writer`: a copywriter (their own link, or the studio's Content mode). Writes in the design and in the document, and hands it in.
 * - `reviewer`: somebody answering a review request. Has a column of its own for the review and none of the writing.
 */
export type Role = "viewer" | "writer" | "reviewer";

export function roleOf({
  request,
  stakeholder,
  writing,
}: {
  request: boolean;
  stakeholder: boolean;
  writing: boolean;
}): Role {
  if (request) return "reviewer";
  if (stakeholder) return "viewer";
  return writing ? "writer" : "viewer";
}

/** What each role is offered. */
export const can = (role: Role) => ({
  /** Words are typed over in the design and in the document, and kept. */
  write: role === "writer",
  /** The copywriter's hand-in, and the writer's before/after choice of what the design shows. */
  submit: role === "writer",
});
