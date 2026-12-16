import "server-only";

import { after } from "next/server";

import type { Comment } from "@/lib/comments";
import { dueLabel, reviewsFileSchema, variantSchema, type FeedbackReview, type Review } from "@/lib/reviews";
import { z } from "zod";

import { isStoreConfigured, readStoreFileShared, updateStoreFile } from "./store";
import { getPrototype, getPrototypes } from "./index";
import { rememberPeople } from "./directory";
import { linkLine, liveUrl, matchMember, slackMembers, tellOnSlack, tellSlackId } from "./slack";
import { versionSegment } from "./version";
import { named } from "./write";

/** Review requests, one file per prototype beside the comments (see `lib/reviews.ts`). Read-modify-write like them. */

function pathFor(slug: string) {
  // This comes from the browser and becomes a path, so it is checked here.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("That isn't a prototype.");
  return `reviews/${slug}.json`;
}

/** Newest first. */
export async function readReviews(slug: string): Promise<Review[]> {
  const text = await readStoreFileShared(pathFor(slug));
  return text ? reviewsFileSchema.parse(JSON.parse(text)) : [];
}

/**
 * A short log of which requests changed and when, newest first, so the Feedback page can ask "what is new since I last looked"
 * and read only those, not every prototype's file. A request is in it once, at its latest change. It keeps the last LOG_MAX
 * requests; somebody who has been away longer than that reads everything again.
 */
const LOG = "reviews/_changes.json";
const LOG_MAX = 500;
type Change = { slug: string; id: string; at: string };

async function readLog(): Promise<Change[]> {
  const text = await readStoreFileShared(LOG);
  return text ? (JSON.parse(text) as Change[]) : [];
}

/** Written after the change itself, and never the reason it fails: a missed entry costs the page one full read. */
async function noteChange(slug: string, id: string) {
  try {
    await updateStoreFile(LOG, (text) => {
      const log = text ? (JSON.parse(text) as Change[]) : [];
      const next = [{ slug, id, at: new Date().toISOString() }, ...log.filter((one) => !(one.slug === slug && one.id === id))].slice(0, LOG_MAX);
      return { content: JSON.stringify(next), message: `Review activity on ${slug}` };
    });
  } catch (error) {
    console.error("noting a review change failed", error);
  }
}

const slim = (slug: string, review: Review): FeedbackReview => ({
  slug,
  id: review.id,
  version: review.version,
  due: review.due,
  dueBy: review.dueBy,
  by: review.by,
  at: review.at,
  closedAt: review.closedAt,
  reviewers: review.reviewers.map(({ name, openedAt, doneAt, verdict }) => ({ name, openedAt, doneAt, verdict })),
});

/**
 * What the Feedback page needs: every request when it has none yet (or has been away past the log), otherwise only the
 * requests that changed after `since`. `cursor` is what to ask from next time.
 */
export async function feedbackSince(since?: string): Promise<{ full: boolean; cursor: string; reviews: FeedbackReview[] }> {
  const started = new Date().toISOString();
  const log = await readLog();
  const gone = !since || (log.length >= LOG_MAX && log[log.length - 1].at > since);

  if (gone) {
    const all = await Promise.all((await getPrototypes()).map(async (prototype) => (await readReviews(prototype.slug)).map((review) => slim(prototype.slug, review))));
    return { full: true, cursor: log[0]?.at ?? started, reviews: all.flat() };
  }

  const fresh = log.filter((one) => one.at > since);
  const files = new Map<string, Promise<Review[]>>();
  const reviews = (
    await Promise.all(
      fresh.map(async (one) => {
        if (!files.has(one.slug)) files.set(one.slug, readReviews(one.slug));
        const found = (await files.get(one.slug)!).find((review) => review.id === one.id);
        return found ? [slim(one.slug, found)] : [];
      }),
    )
  ).flat();
  return { full: false, cursor: fresh[0]?.at ?? since, reviews };
}

type Request = { slug: string; version: string; message: string; due?: string; dueBy?: "lunch" | "eod"; reviewers: { name: string; slackId?: string }[]; by?: string; variants?: { setup: string; label: string }[]; /** Not told on Slack: the person who asked sends the links themselves. */ quiet?: boolean };

export async function requestReview(input: Request) {
  const prototype = await getPrototype(input.slug);
  if (!prototype) throw new Error("That prototype isn't here any more.");
  const version = prototype.versions.find((one) => !one.live && !one.blank && one.version === input.version);
  if (!version) throw new Error("Choose a version that has been pushed.");

  const by = named(input.by);
  // Each person once, by who they are on Slack when that is known, else by name.
  const seen = new Set<string>();
  const people = input.reviewers.flatMap((one) => {
    const name = one.name.trim();
    const slackId = one.slackId?.trim() || undefined;
    if (slackId && !/^[UW][A-Z0-9]{6,}$/.test(slackId)) throw new Error("One of the people chosen isn't on Slack as that. Choose them again.");
    const id = slackId ?? name.toLowerCase();
    if (!name || seen.has(id)) return [];
    seen.add(id);
    return [{ name, slackId }];
  });
  if (!people.length) throw new Error("Choose who should review it.");
  const asked = z.array(variantSchema).max(20).safeParse(input.variants ?? []);
  if (!asked.success) throw new Error("Those variations couldn't be read. Choose them again.");
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");

  const review: Review = {
    id: crypto.randomUUID(),
    version: version.version,
    message: input.message.trim(),
    variants: asked.data.length ? asked.data : undefined,
    due: input.due || undefined,
    dueBy: input.due ? (input.dueBy === "lunch" ? "lunch" : "eod") : undefined,
    by: by.name,
    at: new Date().toISOString(),
    // Each has a key of their own: their link is how the review page knows who is looking, so nobody signs in.
    reviewers: people.map((one) => ({ ...one, key: crypto.randomUUID() })),
  };
  await updateStoreFile(pathFor(input.slug), (text) => ({
    content: JSON.stringify([review, ...(text ? reviewsFileSchema.parse(JSON.parse(text)) : [])]),
    message: `Review of ${input.slug} ${review.version} requested of ${people.map((one) => one.name).join(", ")}`,
  }));

  // Everybody on it joins the studio's people, with their Slack photo if they have one, and the change is noted. Like the messages, never the reason a request fails,
  // and not waited for by the links: each is a round trip of its own.
  const bookkeeping = (async () => {
    try {
      const workspace = await slackMembers().catch(() => []);
      const photo = (id?: string) => workspace.find((member) => member.id === id)?.image;
      const asking = matchMember(by.name, workspace);
      await Promise.all([
        noteChange(input.slug, review.id),
        rememberPeople([...review.reviewers.map((one) => ({ name: one.name, slackId: one.slackId, image: photo(one.slackId) })), { name: by.name, slackId: asking?.id, image: asking?.image }]),
      ]);
    } catch (error) {
      console.error("remembering people failed", error);
    }
  })();

  const links = review.reviewers.map((one) => {
    const path = `/r/${input.slug}/${review.id}?k=${one.key}`;
    return { name: one.name, url: liveUrl(path) ?? path };
  });
  if (input.quiet) {
    after(() => bookkeeping);
    return { id: review.id, links };
  }

  // Saved first: whether anybody hears about it is a separate matter.
  const due = review.due ? ` by ${dueLabel(review.due, review.dueBy)}` : "";
  await Promise.all([
    bookkeeping,
    ...review.reviewers.map((one) => {
      const link = linkLine(`/r/${input.slug}/${review.id}?k=${one.key}`, "Open the review");
      const text = `*${by.name}* asked you to review *${prototype.name}* ${review.version}${due}.${review.message ? `\n>${review.message.replace(/\n/g, "\n>")}` : ""}${review.variants ? `\nLook at: ${review.variants.map((one) => one.label).join(", ")}` : ""}${link}`;
      return one.slackId ? tellSlackId(one.slackId, text) : tellOnSlack(one.name, text);
    }),
  ]);
  return { id: review.id, links };
}

/** The person who asked puts a request away (it was read, or isn't needed), or takes it back out. Nobody is told. */
export async function setReviewClosed(slug: string, id: string, closed: boolean) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? reviewsFileSchema.parse(JSON.parse(text)) : [];
    if (!all.some((item) => item.id === id)) throw new Error("That review isn't here any more.");
    const at = new Date().toISOString();
    return { content: JSON.stringify(all.map((item) => (item.id === id ? { ...item, closedAt: closed ? (item.closedAt ?? at) : undefined } : item))), message: `Review of ${slug}: ${closed ? "closed" : "reopened"}` };
  });
  await noteChange(slug, id);
}

/** Changes what was said with a request, and when an answer is wanted. Nobody is told. */
export async function editReview(slug: string, id: string, input: { message: string; due?: string; dueBy?: "lunch" | "eod" }) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  if (input.due !== undefined && !/^\d{4}-\d{2}-\d{2}$/.test(input.due)) throw new Error("That isn't a day.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? reviewsFileSchema.parse(JSON.parse(text)) : [];
    if (!all.some((item) => item.id === id)) throw new Error("That review isn't here any more.");
    const next = all.map((item) => (item.id === id ? { ...item, message: input.message.trim().slice(0, 2000), due: input.due || undefined, dueBy: input.due ? (input.dueBy ?? item.dueBy) : undefined } : item));
    return { content: JSON.stringify(next), message: `Review of ${slug}: edited a request` };
  });
  await noteChange(slug, id);
}

/** Takes a request away for good: its links stop working. Comments already left stay with the version. Nobody is told. */
export async function deleteReview(slug: string, id: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? reviewsFileSchema.parse(JSON.parse(text)) : [];
    return { content: JSON.stringify(all.filter((item) => item.id !== id)), message: `Review of ${slug}: removed a request` };
  });
  await noteChange(slug, id);
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Changes one reviewer's part of a request from what the file holds now, and says what the request was before and after.
 * `change` must be re-runnable (see `updateStoreFile`). A request or reviewer that isn't there is an error the person can read.
 */
async function changeReviewer(slug: string, id: string, name: string, change: (reviewer: Review["reviewers"][number]) => Review["reviewers"][number]) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  let before!: Review;
  let after!: Review;
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? reviewsFileSchema.parse(JSON.parse(text)) : [];
    const found = all.find((item) => item.id === id);
    if (!found) throw new Error("That review isn't here any more.");
    if (!found.reviewers.some((one) => same(one.name, name))) throw new Error("This review was asked of somebody else.");
    before = found;
    after = { ...found, reviewers: found.reviewers.map((one) => (same(one.name, name) ? change(one) : one)) };
    return { content: JSON.stringify(all.map((item) => (item.id === id ? after : item))), message: `Review of ${slug} ${found.version}: ${name}` };
  });
  await noteChange(slug, id);
  return { before, after };
}

const mine = (review: Review, name: string) => review.reviewers.find((one) => same(one.name, name))!;

/** A reviewer has opened it. Only the first time is kept, and only the first time tells the person who asked. */
export async function openReview(input: { slug: string; id: string; name: string }) {
  const existing = (await readReviews(input.slug)).find((item) => item.id === input.id);
  if (existing && existing.reviewers.some((one) => same(one.name, input.name) && one.openedAt)) return;

  const { before, after } = await changeReviewer(input.slug, input.id, input.name, (one) => ({ ...one, openedAt: one.openedAt ?? new Date().toISOString() }));
  if (mine(before, input.name).openedAt) return;

  const prototype = await getPrototype(input.slug);
  await tellOnSlack(after.by, `*${mine(after, input.name).name}* opened your review of *${prototype?.name ?? input.slug}* ${after.version}.${linkLine(`/prototypes/${input.slug}/reviews`, "See the reviews")}`);
}

/** A reviewer sends their review: done, with an overall response if they want to say one. Theirs once sent. */
export async function finishReview(input: { slug: string; id: string; name: string; response: string }) {
  const response = input.response.trim();
  const at = new Date().toISOString();

  const { after } = await changeReviewer(input.slug, input.id, input.name, (one) => {
    if (one.doneAt) throw new Error("You've already sent this review.");
    return { ...one, openedAt: one.openedAt ?? at, doneAt: at, response: response || undefined };
  });

  const prototype = await getPrototype(input.slug);
  const done = after.reviewers.filter((one) => one.doneAt).length;
  await tellOnSlack(
    after.by,
    `*${mine(after, input.name).name}* finished their review of *${prototype?.name ?? input.slug}* ${after.version} (${done} of ${after.reviewers.length} in).${response ? `\n>${response.replace(/\n/g, "\n>")}` : ""}${linkLine(`/prototypes/${input.slug}?${new URLSearchParams({ v: after.version, comments: "1" })}`, "See the feedback")}`,
  );
}

/** The id of the review a comment is for, if it was left by one of the people asked, on the version asked about. */
export async function reviewFor(input: { slug: string; version: string; by: string; review?: string }) {
  if (!input.review) return undefined;
  const found = (await readReviews(input.slug)).find((item) => item.id === input.review);
  if (!found || versionSegment(found.version) !== versionSegment(input.version)) return undefined;
  return found.reviewers.some((one) => same(one.name, input.by)) ? found.id : undefined;
}

/** A request without anybody's personal keys, for the studio's own pages: a key is for the one link it is in. */
export const publicReviews = (all: Review[]): Review[] =>
  all.map((review) => ({ ...review, reviewers: review.reviewers.map(({ name, slackId, openedAt, doneAt, verdict, response }) => ({ name, slackId, openedAt, doneAt, verdict, response })) }));

/** The person a personal link is for, and the request, or an error that can be read. The key is theirs alone and is looked for in the stored request. */
export async function reviewerFor(slug: string, id: string, key: string) {
  const review = (await readReviews(slug)).find((item) => item.id === id);
  const one = key ? review?.reviewers.find((person) => person.key === key) : undefined;
  if (!review || !one) throw new Error("This link isn't valid.");
  return { review, name: one.name };
}

/** Where the person a link is for has got to, and nobody else's. */
export async function reviewerState(slug: string, id: string, key: string) {
  const { review, name } = await reviewerFor(slug, id, key);
  const one = mine(review, name);
  return { name: one.name, openedAt: one.openedAt, doneAt: one.doneAt, verdict: one.verdict, response: one.response };
}

export async function openReviewAs(slug: string, id: string, key: string) {
  const { name } = await reviewerFor(slug, id, key);
  await openReview({ slug, id, name });
}

export async function finishReviewAs(slug: string, id: string, key: string, response: string) {
  const { name } = await reviewerFor(slug, id, key);
  await finishReview({ slug, id, name, response });
}

/**
 * A reply in a review's thread is told on Slack to the other side: to the person whose comment it answers, by their own link, when
 * somebody else replied (the person who asked, say); to the person who asked, when a reviewer is the one replying. Never throws.
 */
export async function tellReviewReply(input: { slug: string; version: string; parent: Comment; reply: Comment }) {
  try {
    const { parent, reply } = input;
    if (!parent.review || same(parent.author.name, reply.author.name)) return;
    const review = (await readReviews(input.slug)).find((item) => item.id === parent.review);
    if (!review) return;
    const prototype = await getPrototype(input.slug);
    const where = `*${prototype?.name ?? input.slug}* ${review.version}`;
    const quote = `>${reply.text.trim().replace(/\n/g, "\n>")}`;

    const replier = review.reviewers.find((one) => same(one.name, reply.author.name));
    if (replier) {
      // A reviewer answering: the person who asked hears, at the comment in the studio.
      if (same(review.by, replier.name)) return;
      const link = linkLine(`/prototypes/${input.slug}?${new URLSearchParams({ v: review.version, comment: parent.id })}`, "See the thread");
      await tellOnSlack(review.by, `*${replier.name}* replied on ${where}:\n${quote}${link}`);
      return;
    }
    // Somebody else answering a reviewer's comment: that reviewer hears, at the comment in their review.
    const asked = review.reviewers.find((one) => same(one.name, parent.author.name));
    if (!asked?.key) return;
    const link = linkLine(`/r/${input.slug}/${review.id}?${new URLSearchParams({ k: asked.key, comment: parent.id })}`, "See the reply");
    const text = `*${reply.author.name}* replied to your comment on ${where}:\n${quote}${link}`;
    await (asked.slackId ? tellSlackId(asked.slackId, text) : tellOnSlack(asked.name, text));
  } catch (error) {
    console.error("telling about a reply failed", error);
  }
}

/** One person's personal link to a request, to send by other means than Slack: the live address when it is known, else the path alone. */
export async function reviewerLink(slug: string, id: string, name: string) {
  const review = (await readReviews(slug)).find((item) => item.id === id);
  const one = review?.reviewers.find((person) => same(person.name, name));
  if (!one?.key) throw new Error("That person has no link on this request.");
  const path = `/r/${slug}/${id}?k=${one.key}`;
  return liveUrl(path) ?? path;
}
