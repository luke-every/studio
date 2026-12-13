import "server-only";

import { createECDH, createHmac } from "node:crypto";

import webpush, { type PushSubscription } from "web-push";

import { avatarSrc, AVATAR_COUNT, defaultProfile } from "@/lib/avatars";
import { linkSecret } from "@/lib/link-secret";
import { isFor, type Activity } from "@/lib/activity";
import type { Comment } from "@/lib/comments";

import { recordActivity } from "./activity";
import { getPrototype } from "./index";
import { readStoreFile, updateStoreFile } from "./store";
import { InfraError } from "./errors";

/**
 * Push notifications: a phone's comment reaching the people who asked to hear.
 *
 * Devices that turned notifications on are listed in one file beside the
 * registry, with the name of whoever was using it. Nobody signs in, so that
 * name is only used to skip telling people about their own comments.
 *
 * Web Push needs a key pair. It is worked out from the studio password, the
 * way review links are signed, so there is nothing more to set up and
 * changing the password simply retires every device (they turn it on again).
 */

const PATH = "push/subscriptions.json";

type Device = { subscription: PushSubscription; name: string };

function keys() {
  // Made from the studio's key, so they are the same on every instance and every deploy, and a subscription outlives both.
  const secret = linkSecret();
  const ecdh = createECDH("prime256v1");
  ecdh.setPrivateKey(createHmac("sha256", secret).update("push:vapid").digest());
  return { publicKey: ecdh.getPublicKey().toString("base64url"), privateKey: ecdh.getPrivateKey().toString("base64url") };
}

/** What a browser needs to subscribe to this studio. */
export const pushPublicKey = () => keys().publicKey;

const parse = (text: string | null) => (text ? (JSON.parse(text) as Device[]) : []);

const load = async () => parse(await readStoreFile(PATH));

/** Change the device list from whatever it holds now, so two devices turning notifications on don't undo each other. */
const update = (message: string, change: (devices: Device[]) => Device[]) =>
  updateStoreFile(PATH, (text) => ({ content: JSON.stringify(change(parse(text))), message }));

function validSubscription(value: unknown): value is PushSubscription {
  const sub = value as PushSubscription;
  return (
    typeof sub?.endpoint === "string" &&
    sub.endpoint.startsWith("https://") &&
    typeof sub.keys?.p256dh === "string" &&
    typeof sub.keys?.auth === "string"
  );
}

export async function addDevice(subscription: unknown, name: string) {
  if (!validSubscription(subscription)) throw new Error("That device can't be notified.");
  await update("Add a device for notifications", (devices) => [
    ...devices.filter((device) => device.subscription.endpoint !== subscription.endpoint),
    { subscription, name: name.trim().slice(0, 40) },
  ]);
}

export async function removeDevice(endpoint: string) {
  if ((await load()).some((device) => device.subscription.endpoint === endpoint)) {
    await update("Remove a device from notifications", (devices) => devices.filter((device) => device.subscription.endpoint !== endpoint));
  }
}

/** Readies web-push with this studio's keys. */
function configure() {
  const base = process.env.VERCEL_PROJECT_PRODUCTION_URL;
  webpush.setVapidDetails(base ? `https://${base}` : "mailto:studio@localhost.invalid", keys().publicKey, keys().privateKey);
}

/** Sends one device a test, and says exactly what the push service answered if it refused. */
export async function sendTest(endpoint: string) {
  const device = (await load()).find((item) => item.subscription.endpoint === endpoint);
  if (!device) throw new Error("This device isn't registered. Switch notifications off and on again.");
  configure();
  try {
    await webpush.sendNotification(
      device.subscription,
      JSON.stringify({ title: "Studio", body: "Notifications are working.", icon: avatarSrc(defaultProfile(device.name || "Guest").avatar), url: "/" }),
    );
  } catch (error) {
    const failure = error as { statusCode?: number; body?: string };
    throw new InfraError(`The push service refused it (${failure.statusCode ?? "no answer"}): ${failure.body || "no reason given"}`);
  }
}

/** The face to show: the one the person's own device said they chose, else the one their name works out to. */
function faceOf(name: string, chosen?: number) {
  return avatarSrc(chosen !== undefined && Number.isInteger(chosen) && chosen >= 0 && chosen < AVATAR_COUNT ? chosen : defaultProfile(name).avatar);
}

/**
 * Who hears about something on a prototype: its owner (by name and GitHub login), and on a reply everyone who has written in the thread,
 * never whoever did it.
 */
function hearing(author: string, owner: { login: string; name: string } | undefined, thread: string[] = []) {
  const names = [...(owner ? [owner.name, owner.login] : []), ...thread];
  const seen = new Set<string>();
  return names.filter((name) => {
    const key = name.trim().toLowerCase();
    if (!key || key === author.trim().toLowerCase() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

/**
 * Puts something on the bell's list and pushes it to the devices that should hear: the people it is for (see `isFor`), never whoever
 * did it. Never throws: what happened is saved whether or not anyone is told.
 */
async function announce(input: { activity: Activity; title: string; icon: string; to?: string }) {
  try {
    const { activity } = input;
    await recordActivity(activity);

    const devices = await load();
    const targets = devices.filter((device) => isFor({ ...activity, to: input.to ?? activity.to }, { name: device.name }));
    if (!targets.length) return;

    configure();
    const payload = JSON.stringify({
      title: input.title,
      body: activity.text,
      icon: input.icon,
      url: `/prototypes/${activity.slug}?v=${activity.version}${activity.content || activity.note || activity.doc ? "&content=1" : `&comment=${activity.comment}`}`,
    });

    const gone: string[] = [];
    await Promise.all(
      targets.map((device) =>
        webpush.sendNotification(device.subscription, payload, { TTL: 60 * 60 * 24 }).catch((error: { statusCode?: number; body?: string }) => {
          if (error.statusCode === 404 || error.statusCode === 410) gone.push(device.subscription.endpoint);
          else console.error("push refused", error.statusCode, error.body);
        }),
      ),
    );
    if (gone.length) await update("Drop devices that stopped listening", (current) => current.filter((device) => !gone.includes(device.subscription.endpoint)));
  } catch (error) {
    console.error("announcing failed", error);
  }
}

/** A comment or reply was left: everyone but its author hears. */
export async function announceComment(input: { slug: string; version: string; comment: Comment; avatar?: number; thread?: string[]; doc?: boolean }) {
  const { comment } = input;
  const found = await getPrototype(input.slug).catch(() => undefined);
  const prototype = found?.name ?? input.slug;
  await announce({
    activity: {
      id: comment.id,
      at: comment.at,
      author: comment.author.name,
      slug: input.slug,
      version: input.version,
      prototype,
      text: comment.text,
      reply: !!comment.parentId,
      comment: comment.parentId ?? comment.id,
      ...(input.doc ? { doc: true } : {}),
      for: hearing(comment.author.name, found?.owner, input.thread),
    },
    title: `${comment.author.name} ${comment.parentId ? "replied" : "commented"} on ${prototype}`,
    icon: faceOf(comment.author.name, input.avatar),
  });
}

/** Somebody submitted their changes of copy for review (Content mode): everyone but them hears. */
export async function announceContent(input: { slug: string; version: string; by: string; count: number; at: string }) {
  const found = await getPrototype(input.slug).catch(() => undefined);
  const prototype = found?.name ?? input.slug;
  await announce({
    activity: {
      id: `content:${input.slug}:${input.version}:${input.by}:${input.at}`,
      at: input.at,
      author: input.by,
      slug: input.slug,
      version: input.version,
      prototype,
      text: `${input.count} ${input.count === 1 ? "change" : "changes"} to review`,
      reply: false,
      content: input.count,
      for: hearing(input.by, found?.owner),
    },
    title: `${input.by} submitted copy for ${prototype}`,
    icon: faceOf(input.by),
  });
}

/** Somebody left a note on a line of copy: the prototype's owner hears, never whoever left it. */
export async function announceNote(input: { id: string; slug: string; version: string; by: string; text: string; at: string }) {
  const found = await getPrototype(input.slug).catch(() => undefined);
  const prototype = found?.name ?? input.slug;
  await announce({
    activity: { id: `note:${input.id}`, at: input.at, author: input.by, slug: input.slug, version: input.version, prototype, text: input.text, reply: false, note: true, for: hearing(input.by, found?.owner) },
    title: `${input.by} left a note on the copy of ${prototype}`,
    icon: faceOf(input.by),
  });
}

/** Somebody liked a comment: only the person who wrote it hears. */
export async function announceLike(input: { slug: string; version: string; comment: Comment; by: string; avatar?: number }) {
  const { comment, by } = input;
  const prototype = (await getPrototype(input.slug).catch(() => undefined))?.name ?? input.slug;
  await announce({
    activity: {
      // One entry per person and comment, so liking again moves it up rather than listing it twice.
      id: `like:${comment.id}:${by}`,
      at: new Date().toISOString(),
      author: by,
      slug: input.slug,
      version: input.version,
      prototype,
      text: comment.text,
      reply: false,
      like: true,
      to: comment.author.name,
      comment: comment.parentId ?? comment.id,
    },
    title: `${by} liked your ${comment.parentId ? "reply" : "comment"} on ${prototype}`,
    icon: faceOf(by, input.avatar),
    to: comment.author.name,
  });
}
