import "server-only";

import { anchorSchema, commentSchema, commentsFileSchema, type Anchor, type Comment } from "@/lib/comments";
import type { CommentKind } from "@/lib/comments";

import * as claude from "./claude-runs";
import { readStudioFile, updateStudioFile, workingCopiesOn, WORKING_VERSION } from "./local-prototypes";
import { isStoreConfigured, readStoreFileShared, updateStoreFile } from "./store";
import { VERSION_PATTERN, versionSegment } from "./version";
import { getPrototype } from "@/lib/registry";
import { keysOf } from "./content";
import { tellWritersOfDocComment } from "./copy-requests";
import { announceComment, announceLike } from "./push";
import { reviewFor, tellReviewReply } from "./reviews";
import { named } from "./write";

/**
 * Comments, one file per version beside the registry. Read-modify-write like
 * the registry itself: fine for a handful of people commenting by hand.
 *
 * A working copy's (v0.0, on this machine) are kept in its own folder instead
 * and announced to nobody (see `readStudioFile`): nobody else can see it. There
 * a comment can ask Claude to make a change (see `claude-runs.ts`).
 */

const working = (version: string) => version === WORKING_VERSION && workingCopiesOn();

/**
 * What the copy document's comments are kept under: the document is the prototype's, not a version's, so what is said in it is there on every version.
 * Each is on a line by its key in the copy file (selector `line:<key>`). Made from the comments the versions have kept on the document before this.
 */
export const DOC = "doc";

function pathFor(slug: string, version: string) {
  // These come from the browser and become a path, so they are checked here.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug) || (version !== DOC && !VERSION_PATTERN.test(version))) {
    throw new Error("That isn't a prototype version.");
  }
  if (version === DOC) return `comments/${slug}/doc.json`;
  return `comments/${slug}/${versionSegment(version)}.json`;
}

/**
 * What a file holds, for showing. A comment this copy of the studio can't read is left out rather than hiding all the rest.
 * Saving doesn't do this (see `update`): it stops instead, so a comment that couldn't be read is never written away.
 */
const readable = (text: string | null): Comment[] => {
  const items: unknown = text ? JSON.parse(text) : [];
  return Array.isArray(items) ? items.flatMap((item) => { const comment = commentSchema.safeParse(item); return comment.success ? [comment.data] : []; }) : [];
};

/** The version people are sent to for a comment: the copy document is the prototype's, so its comments open on the current one. */
async function shownVersion(slug: string, version: string) {
  return version === DOC ? ((await getPrototype(slug).catch(() => undefined))?.current.key ?? version) : version;
}

/** What the versions kept on the copy document, put under the lines' keys: the document's comments from before it had a file of its own. */
async function docFromVersions(slug: string): Promise<Comment[]> {
  const prototype = await getPrototype(slug);
  const found = [prototype?.current, ...(prototype?.versions ?? [])].filter((one): one is NonNullable<typeof one> => !!one && !one.live);
  const versions = [...new Map(found.map((one) => [one.key, one])).values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const out: Comment[] = [];
  for (const version of versions) {
    const keys = await keysOf(slug, version.key).catch(() => null);
    for (const item of readable(await readStoreFileShared(pathFor(slug, version.key)).catch(() => null))) {
      if (!item.anchor.screen.startsWith("copy/")) continue;
      const at = /^line:(\d+)$/.exec(item.anchor.selector ?? "")?.[1];
      const key = at !== undefined ? keys?.get(Number(at)) : undefined;
      out.push(key ? { ...item, anchor: { ...item.anchor, selector: `line:${key}` } } : item);
    }
  }
  return out;
}

async function load(slug: string, version: string) {
  const path = pathFor(slug, version);
  if (working(version)) {
    // Claude may have finished since: settled first, so its answer is in what is read, and a reply it is still working behind says so.
    const runs = await claude.runsOf(slug);
    const changes = await claude.changesOf(slug);
    const text = await readStudioFile(slug, "comments.json");
    return readable(text).map((item) =>
      runs[item.id] || changes[item.id] ? { ...item, claude: runs[item.id], undo: changes[item.id] } : item,
    );
  }
  const text = await readStoreFileShared(path);
  if (text === null && version === DOC) {
    const made = await docFromVersions(slug);
    if (made.length && isStoreConfigured()) await updateStoreFile(path, (now) => ({ content: now ?? JSON.stringify(made), message: `Comments: one file for the copy document of ${slug}` })).catch(() => undefined);
    return made;
  }
  return readable(text);
}

/**
 * Change a version's comments from whatever the file holds now, retrying on a
 * fresh copy if somebody else saved first (see `updateStoreFile`). `change`
 * must be re-runnable and free of side effects; it returns the new list, the
 * commit message and whatever the caller wants back.
 */
async function update<T>(
  slug: string,
  version: string,
  change: (comments: Comment[]) => { comments: Comment[]; message: string; result: T },
): Promise<T> {
  const path = pathFor(slug, version);
  let result!: T;
  const write = (text: string | null, earlier: Comment[] = []) => {
    const done = change(text ? commentsFileSchema.parse(JSON.parse(text)) : earlier);
    result = done.result;
    return { content: JSON.stringify(done.comments), message: done.message };
  };
  if (working(version)) {
    await updateStudioFile(slug, "comments.json", write);
    return result;
  }
  if (!isStoreConfigured()) {
    throw new Error("No content repository is connected, so nothing can be saved.");
  }
  // The copy document starts from what the versions kept on it, so the first comment after the change doesn't hide them.
  const earlier = version === DOC ? await docFromVersions(slug) : [];
  await updateStoreFile(path, (text) => write(text, earlier));
  return result;
}

export const readComments = load;

export const addComment = (input: CommentInput) => post(input);

type CommentInput = {
  slug: string;
  version: string;
  text: string;
  /** Where it is left. A reply takes its comment's place, so it needs none. */
  anchor?: Anchor;
  /** The comment this answers. Replies go one level deep. */
  parentId?: string;
  /** The setup it is left on (see `Comment`), if any. A reply takes its comment's. */
  variant?: string;
  /** The device it is left on (see `Comment`). */
  device?: string;
  /** Left as a note for the developers (see `Comment`). */
  note?: boolean;
  by?: string;
  /** The commenter's chosen face, for the notification only; it is not kept. */
  avatar?: number;
  /** What sort of comment it is (see `COMMENT_KINDS`); feedback, the usual one, is not kept. */
  kind?: CommentKind;
  /** The review request the commenter was in when they left it; kept only if it is theirs and for this version (see `reviewFor`). */
  review?: string;
};

/** Saves a comment. */
async function post(input: CommentInput) {
  const text = input.text.trim();
  if (!text) throw new Error("Write something first.");
  const id = crypto.randomUUID();
  const at = new Date().toISOString();
  const review = input.parentId ? undefined : await reviewFor({ slug: input.slug, version: input.version, by: named(input.by).name, review: input.review });

  const { comment, parent, thread } = await update(input.slug, input.version, (comments) => {
    const parent = input.parentId ? comments.find((item) => item.id === input.parentId) : undefined;
    if (input.parentId && (!parent || parent.parentId)) throw new Error("That comment isn't there to reply to.");
    const anchor = parent?.anchor ?? (input.anchor ? anchorSchema.parse(input.anchor) : null);
    if (!anchor) throw new Error("A comment has to be left somewhere.");

    const variant = parent ? parent.variant : input.variant;
    const comment: Comment = {
      id,
      // A reply shares its comment's number: it is part of that thread, not a new one.
      n: parent?.n ?? Math.max(0, ...comments.filter((item) => item.variant === variant && !item.note === !input.note).map((item) => item.n)) + 1,
      author: named(input.by),
      at,
      text,
      anchor,
      variant,
      device: parent ? parent.device : input.device,
      parentId: parent?.id,
      note: input.note || undefined,
      kind: parent || input.note ? undefined : input.kind === "thought" || input.kind === "bug" || input.kind === "critical" ? input.kind : undefined,
      // A reply is part of its comment's thread, so of its review.
      review: parent ? parent.review : review,
    };
    return {
      comments: [...comments, comment],
      message: `${parent ? "Reply to" : comment.note ? "Note" : "Comment"} #${comment.n} on ${input.slug} ${input.version}`,
      // Who has written in the thread a reply joins: they hear about it.
      result: { comment, parent, thread: parent ? [parent.author.name, ...comments.filter((item) => item.parentId === parent.id).map((item) => item.author.name)] : [] },
    };
  });
  if (comment.note) return comment;
  if (working(input.version)) {
    // A comment for Claude starts it in the background; whatever happens to that, the comment itself is saved.
    await claude.ask(input.slug, comment).catch(() => {});
  } else {
    const shown = await shownVersion(input.slug, input.version);
    await announceComment({ slug: input.slug, version: shown, comment, avatar: input.avatar, thread, doc: input.version === DOC });
    // A comment in the copy document is also for the copywriters, who are not in the studio to be told there.
    if (comment.anchor.screen.startsWith("copy/")) await tellWritersOfDocComment(input.slug, { by: comment.author.name, text: comment.text, quote: comment.anchor.text, reply: !!parent, thread });
    if (parent) await tellReviewReply({ slug: input.slug, version: shown, parent, reply: comment });
  }
  return comment;
}

/** Replaces one comment by id with what `change` makes of it. */
function changeOne(
  input: { slug: string; version: string; id: string },
  change: (found: Comment) => { next: Comment; message: string },
) {
  return update(input.slug, input.version, (comments) => {
    const found = comments.find((item) => item.id === input.id);
    if (!found) throw new Error("That comment isn't there any more.");
    const { next, message } = change(found);
    return {
      comments: comments.map((item) => (item.id === next.id ? next : item)),
      message: `${message} on ${input.slug} ${input.version}`,
      result: { next, found },
    };
  });
}

/** Puts back what Claude changed for one of its replies on a working copy, or makes it again (see `claude-runs.ts`). The reply's id is all it is given: which files is the studio's own record. */
export async function undoClaudeChange(input: { slug: string; id: string; redo?: boolean }) {
  if (!workingCopiesOn()) throw new Error("That isn't a prototype on this machine.");
  await claude.undo(input.slug, input.id, input.redo);
}

/** Likes or unlikes a comment for somebody, by name: nobody signs in, so a name is who a like is from. */
export async function setLiked(input: { slug: string; version: string; id: string; by: string; liked: boolean; avatar?: number }) {
  const by = input.by.trim();
  if (!by) throw new Error("Choose who you are to like a comment.");
  const { next, found } = await changeOne(input, (found) => {
    const others = (found.likes ?? []).filter((name) => name !== by);
    return {
      next: { ...found, likes: input.liked ? [...others, by] : others },
      message: `${input.liked ? "Like" : "Unlike"} comment #${found.n}`,
    };
  });
  // Only a new like of somebody else's comment is news.
  if (!working(input.version) && input.liked && !found.likes?.includes(by) && by.toLowerCase() !== found.author.name.toLowerCase()) {
    await announceLike({ slug: input.slug, version: await shownVersion(input.slug, input.version), comment: next, by, avatar: input.avatar });
  }
  return next;
}

export async function setResolved(input: { slug: string; version: string; id: string; resolved: boolean }) {
  const { next } = await changeOne(input, (found) => ({
    next: { ...found, resolvedAt: input.resolved ? new Date().toISOString() : undefined },
    message: `${input.resolved ? "Resolve" : "Reopen"} comment #${found.n}`,
  }));
  return next;
}

/** Rewrites a note for the developers; a comment's words stay as they were said. */
export async function setNoteText(input: { slug: string; version: string; id: string; text: string }) {
  const text = input.text.trim();
  if (!text) throw new Error("Write something first.");
  const { next } = await changeOne(input, (found) => {
    if (!found.note) throw new Error("Only a note can be edited.");
    return { next: { ...found, text: text.slice(0, 2000) }, message: `Edit note #${found.n}` };
  });
  return next;
}

/** Takes a comment away, and the replies that answer it. */
export async function removeComment(input: { slug: string; version: string; id: string }) {
  return update(input.slug, input.version, (comments) => {
    const found = comments.find((item) => item.id === input.id);
    if (!found) throw new Error("That comment isn't there any more.");
    return {
      // A reply goes one level deep, so what answers a comment is everything pointing at it.
      comments: comments.filter((item) => item.id !== found.id && item.parentId !== found.id),
      message: `Delete comment #${found.n} on ${input.slug} ${input.version}`,
      result: found.id,
    };
  });
}
