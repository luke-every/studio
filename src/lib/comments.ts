import { z } from "zod";

import { DEVICES } from "@/lib/phone";

/**
 * Comments on a prototype.
 *
 * A comment belongs to one version, because versions are immutable and an
 * element path only means something against the files it was made on. It is
 * pinned to the element that was clicked, as a fraction of that element's box,
 * so it keeps its place at any zoom or device size. If the element isn't on
 * screen (another step of a flow, say) the pin isn't either; the comment stays
 * in the list. The page-wide fraction is only for a click on the bare page.
 */

export const anchorSchema = z.object({
  /** Which page of the prototype it was left on: the frame's path. */
  screen: z.string().max(500),
  /** The prototype's own place in its address when it was left, as `stateOf` writes it: going to the comment puts it back. */
  state: z.string().max(500).optional(),
  /** The element clicked, as `selectorFor` writes it. Null when the click was on the bare page. */
  selector: z.string().max(1000).nullable(),
  /** The start of that element's text, so a step that reuses the same markup position isn't mistaken for it. */
  text: z.string().max(80).optional(),
  /** What the page was saying when it was left (see `pageKey`): the step of a flow, which the address alone doesn't tell apart. */
  page: z.string().max(80).optional(),
  /** Which screen of the prototype's flow it was left on, when it has one: opening it goes straight there. */
  flowScreen: z.string().max(80).optional(),
  /**
   * The taps since the prototype's address last changed, oldest first (see `watchTaps`): what opened the sheet, menu or
   * modal it was left on, which the address doesn't say. Going to the comment taps them again when its element isn't there.
   */
  steps: z.array(z.object({ selector: z.string().max(1000), text: z.string().max(80).optional() })).max(5).optional(),
  /** The point inside that element, 0 to 1 across and down. */
  x: z.number().min(0).max(1),
  y: z.number().min(0).max(1),
  /** The same point as a fraction of the whole page, used when no element was clicked. */
  fx: z.number().min(0).max(1),
  fy: z.number().min(0).max(1),
});

/**
 * A comment as it is kept. Loose: a field this copy of the studio doesn't know (a newer one wrote it) is kept as it is,
 * not stripped, so saving a comment never takes it away. What comes in from a browser is checked by `anchorSchema` itself, which stays strict.
 */
export const commentSchema = z.object({
  id: z.string().min(1),
  /** Counts up within the version: the "#3" people say out loud. */
  n: z.number().int().positive(),
  author: z.object({ login: z.string().min(1), name: z.string().min(1) }).loose(),
  at: z.string(),
  text: z.string().min(1).max(2000),
  anchor: anchorSchema.loose(),
  /** A comment is resolved, never deleted. */
  resolvedAt: z.string().optional(),
  /** The setup it was left on: the query of the prototype's address (its controls, its own place, a studio variant; see `setupOf`), none for the version as it is. */
  variant: z.string().optional(),
  /** The id of the device (see `DEVICES`) it was left on; none on older comments, which show on every device. */
  device: z.string().optional(),
  /** What sort of comment it is when it is not plain feedback: a passing thought, a bug, something critical. None is feedback. */
  kind: z.enum(["thought", "bug", "critical"]).optional(),
  /** A note for the developers, drawn beside the screen on a dotted line: kept with the comments, but not one of them. It is never sent to Claude or announced. */
  note: z.boolean().optional(),
  /** The names of the people who liked it. */
  likes: z.array(z.string()).optional(),
  /** Set on a reply, to the comment it answers. */
  parentId: z.string().optional(),
  /** The review request (see `lib/reviews.ts`) it was left for, when it was left by one of the people asked, on the version asked about. */
  review: z.string().optional(),
  /** On Claude's reply in a live version's thread, while that is only its word that it is waiting its turn or at work, and the answer hasn't taken its place yet. Read from Claude's runs, never saved. */
  claude: z.enum(["queued", "working"]).optional(),
  /** On Claude's finished reply in a live version's thread: the change it made can be put back by the studio ("offered"), or has been and can be made again ("undone"). Read from Claude's runs, never saved. */
  undo: z.enum(["offered", "undone"]).optional(),
}).loose();

export { CLAUDE_AUTHOR } from "@/lib/claude-author";

/** The sorts of comment somebody can leave, in the order they are offered. Feedback is what a comment is unless it says otherwise. */
export const COMMENT_KINDS = ["feedback", "thought", "bug", "critical"] as const;
export type CommentKind = (typeof COMMENT_KINDS)[number];
export const KIND_LABEL: Record<CommentKind, string> = { feedback: "Feedback", thought: "Thought", bug: "Bug", critical: "Critical" };

export const commentsFileSchema = z.array(commentSchema);

export type Anchor = z.infer<typeof anchorSchema>;

/** A setup as it is kept: the query's keys in order, so the same place written another way is the same setup. Undefined for none. */
export function setupOf(query: string | undefined) {
  const params = new URLSearchParams(query);
  params.sort();
  return params.toString() || undefined;
}
export type Comment = z.infer<typeof commentSchema>;

/**
 * The comments given, as a prompt to paste into Claude Code, written to be
 * edited: one numbered item each, with where it was left, then a space at the
 * end for anything the reviewers didn't say. Which comments is the caller's
 * choice, so nothing is filtered here.
 *
 * A prototype with variants gets its comments grouped by the variant they were
 * left on, and the prompt says that each group is for that variant alone, so
 * Claude doesn't carry a point over to the baseline or to its neighbours
 * unless it is told to.
 */
export function reviewPrompt(
  title: string,
  comments: Comment[],
  replies: Record<string, Comment[]>,
  /** A setup in words, when the prototype has variants. */
  setupLabel?: (setup?: string) => string | null,
) {
  const item = (comment: Comment) => {
    const { anchor } = comment;
    const lines = [`${comment.n}. ${comment.text.trim()}`, `   - From: ${comment.author.name}`];
    if (anchor.text) lines.push(`   - On: "${anchor.text}"`);
    if (anchor.selector) lines.push(`   - Element: ${anchor.selector}`);
    if (anchor.screen) lines.push(`   - Screen: ${anchor.screen}`);
    const device = DEVICES.find((item) => item.id === comment.device);
    if (device) lines.push(`   - Device: ${device.name}`);
    for (const reply of replies[comment.id] ?? []) lines.push(`   - Reply from ${reply.author.name}: ${reply.text.trim()}`);
    return lines.join("\n");
  };

  const groups = new Map<string, Comment[]>();
  for (const comment of comments) groups.set(comment.variant ?? "", [...(groups.get(comment.variant ?? "") ?? []), comment]);
  const scoped = [...groups.keys()].some((setup) => setupLabel?.(setup || undefined));

  if (!scoped) {
    return [
      `We reviewed ${title} and left this feedback. Change the prototype to address each point, and ask me if anything is unclear.`,
      "",
      "## Feedback",
      "",
      comments.map(item).join("\n\n"),
      "",
      "## Also",
      "",
      "",
    ].join("\n");
  }

  const sections = [...groups].map(([setup, list]) => {
    const label = setupLabel?.(setup || undefined) ?? "Baseline";
    const heading = setup ? `## Variant: ${label} (?${setup})` : "## Baseline (no variant selected)";
    return `${heading}\n\n${list.map(item).join("\n\n")}`;
  });

  return [
    `We reviewed ${title} and left this feedback, grouped by the variant it was left on.`,
    "",
    "Each group applies to the variant in its heading and to nothing else. Change only that variant's code. Leave the baseline and every other variant exactly as they are, and don't carry a point over to another variant even if it looks like it would fit. The only exception is anything I say otherwise under Also. Ask me if anything is unclear.",
    "",
    sections.join("\n\n"),
    "",
    "## Also (this overrides the above)",
    "",
    "",
  ].join("\n");
}
