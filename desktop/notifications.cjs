"use strict";
/**
 * Mac notifications. The studio's activity file in the content repository (`activity.json`: every comment, reply, like and copy handed in,
 * from whichever studio it was left on) is looked at every few seconds by the app itself, not its window, so they arrive with every window
 * closed. Each look asks GitHub to send it only if it changed; an unchanged answer costs nothing against the sign-in's hourly allowance, so
 * looking this often is cheap. What is new and for this person (not their own, and not meant for somebody else) is shown as a Mac
 * notification; clicking one opens the studio on it.
 *
 * What was there when the app opened counts as seen: opening it is not greeted with a backlog. The bell has the rest.
 */
const { Notification } = require("electron");

/** How often the file is looked at; longer after a failure, or when the allowance is running low. */
const EVERY_MS = 5_000;
const AFTER_FAILURE_MS = 60_000;
/** Who this person is in the studio is looked up again this often (a new name in the directory). */
const WHO_MS = 30 * 60_000;
/** More than this many at once is one notification saying how many. */
const AT_ONCE = 3;

const same = (a, b) => !!b && String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/**
 * Whether an entry is for this person, as the bell decides it (src/lib/activity.ts, `isFor`): never their own doing; a like only for the
 * person liked; anything else for the prototype's owner and, on a reply, whoever has written in the thread (`for`). Older entries with
 * no `for` go by `to` alone.
 */
function isFor(item, me) {
  if (same(item.author, me.name)) return false;
  if (item.to) return same(item.to, me.name);
  if (Array.isArray(item.for)) return item.for.some((one) => same(one, me.name) || same(one, me.login));
  return true;
}

/** Where it opens in the studio, as the bell's entry does (src/lib/use-activity.ts). */
const hrefOf = (item) =>
  `/prototypes/${item.slug}?v=${item.version}${item.content ? "&content=1" : item.comment ? `&comment=${item.comment}` : ""}`;

/** What it says: who, what they did, on which prototype; then what was written. */
function wordsOf(item) {
  const who = item.author;
  if (item.content) return { title: `${who} handed in copy`, body: `${item.prototype} · ${item.content} change${item.content === 1 ? "" : "s"}` };
  if (item.like) return { title: `${who} liked your comment`, body: `${item.prototype}${item.text ? ` · ${item.text}` : ""}` };
  return { title: `${who} ${item.reply ? "replied" : "commented"} on ${item.prototype}`, body: item.text || "" };
}

/**
 * Starts looking. `token()` is the app's GitHub sign-in (read each time: signing in again changes it), `repo` and `branch` the content
 * repository; `open(href)` brings the studio up on a path. Returns the way to stop.
 */
function watchActivity({ token, repo, branch = "main", open, log = () => {} }) {
  let stopped = false;
  let timer = null;
  let etag = null;
  let seen = null;
  let me = null;
  let meAt = 0;

  const github = (path, headers = {}) => {
    const key = token();
    if (!key) return Promise.resolve(null);
    return fetch(`https://api.github.com${path}`, {
      headers: { authorization: `Bearer ${key}`, accept: "application/vnd.github+json", "user-agent": "Studio", ...headers },
      signal: AbortSignal.timeout(15_000),
    });
  };

  /** This person in the studio, their name and GitHub login: the name is the directory's entry with their GitHub account, else the one with their GitHub name, else that name. */
  async function who() {
    if (me && Date.now() - meAt < WHO_MS) return me;
    const user = await github("/user");
    if (!user?.ok) return me;
    const { login, name } = await user.json();
    const account = { login, name: (name || "").trim() || login };
    let people = [];
    const listed = await github(`/repos/${repo}/contents/people/directory.json?ref=${encodeURIComponent(branch)}`, { accept: "application/vnd.github.raw" });
    if (listed?.ok) people = await listed.json().catch(() => []);
    const found = people.find((one) => one.github && same(one.github, account.login)) ?? people.find((one) => same(one.name, account.name));
    me = { name: found?.name ?? account.name, login: account.login };
    meAt = Date.now();
    return me;
  }

  function show(items) {
    if (!Notification.isSupported()) return;
    const notes =
      items.length > AT_ONCE
        ? [{ title: `${items.length} new in the studio`, body: [...new Set(items.map((item) => item.prototype))].join(", "), href: "/notifications" }]
        : items.map((item) => ({ ...wordsOf(item), href: hrefOf(item) }));
    for (const note of notes) {
      const shown = new Notification({ title: note.title, body: note.body });
      shown.on("click", () => open(note.href));
      shown.show();
    }
  }

  async function look() {
    const response = await github(`/repos/${repo}/contents/activity.json?ref=${encodeURIComponent(branch)}`, {
      accept: "application/vnd.github.raw",
      ...(etag ? { "if-none-match": etag } : {}),
    });
    if (!response) return EVERY_MS;
    const left = Number(response.headers.get("x-ratelimit-remaining") ?? NaN);
    const reset = Number(response.headers.get("x-ratelimit-reset") ?? NaN);
    // Nearly out of the hour's allowance: wait for it to come back, so the studio itself is never short.
    const slow = Number.isFinite(left) && left < 100 && Number.isFinite(reset) ? Math.max(AFTER_FAILURE_MS, reset * 1000 - Date.now()) : EVERY_MS;
    if (response.status === 304) return slow;
    if (!response.ok) {
      log(`activity: GitHub answered ${response.status}`);
      return AFTER_FAILURE_MS;
    }
    etag = response.headers.get("etag");
    const all = await response.json().catch(() => null);
    if (!Array.isArray(all)) return slow;
    if (seen === null) {
      seen = new Set(all.map((item) => item.id));
      log(`watching: ${all.length} entries there already`);
      return slow;
    }
    const fresh = all.filter((item) => item && typeof item.id === "string" && !seen.has(item.id));
    fresh.forEach((item) => seen.add(item.id));
    if (!fresh.length) return slow;
    const person = await who();
    const mine = person ? fresh.filter((item) => isFor(item, person)) : [];
    if (mine.length) show(mine.reverse());
    return slow;
  }

  const next = async () => {
    if (stopped) return;
    let wait = EVERY_MS;
    try {
      wait = await look();
    } catch (error) {
      log(`activity: ${error instanceof Error ? error.message : String(error)}`);
      wait = AFTER_FAILURE_MS;
    }
    if (!stopped) timer = setTimeout(next, wait);
  };
  void next();

  return () => {
    stopped = true;
    clearTimeout(timer);
  };
}

module.exports = { watchActivity };
