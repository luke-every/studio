import "server-only";
import { execFile } from "node:child_process";
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { liveOrigin, workingFolder } from "./local-prototypes";
import { chromeHere, takeFramedShot } from "./shot";

/**
 * The picture a tile shows of a working copy running on this machine, which /push never pictured (the content repository's workflow pictures pushed
 * versions). Taken here with the Chrome that is installed (`takeFramedShot`: in a frame, at a phone's size, once the page has drawn and settled), and
 * shrunk to a small JPEG with macOS's `sips`;
 * kept in the prototype's `.studio/` (which /push and its repository leave out). It is served as soon as it exists, and taken again in the background
 * when it is older than REFRESH_MS, so a tile shows the app as it was a few minutes ago, at once, instead of running it every visit.
 */
const WIDTH = 390;
const HEIGHT = 844;
/** The same width as the pushed pictures' (see content-repo/.github/scripts/preview.mjs). */
const OUTPUT_WIDTH = 480;
const REFRESH_MS = 5 * 60_000;
/**
 * The most a picture may take; half of it may go on waiting for the page to draw something. A template built on the website's own code (BYOB, the
 * account) opens on a page that goes on to its real one, which a dev server compiles on its first visit: that can take most of a minute.
 */
const GIVE_UP_MS = 60_000;

const run = promisify(execFile);
const pictureOf = (slug: string) => join(workingFolder(slug), ".studio", "preview.jpg");

/** One picture at a time: each loads a whole app on a dev server that is also being worked in. */
const held = globalThis as { __previewQueue?: { queue: Promise<unknown>; waiting: Set<string> } };
const previews = (held.__previewQueue ??= { queue: Promise.resolve(), waiting: new Set<string>() });

async function take(slug: string) {
  const origin = await liveOrigin(slug);
  if (!origin) throw new Error("Start the server first.");
  if (!chromeHere()) throw new Error("Chrome isn't installed on this Mac.");
  // The page is asked for until it answers, which also has a dev server compile it: a picture of a page that is still coming up is Chrome's error page.
  const say = (step: string) => console.info("[thumbnail]", slug, step);
  say(`asking ${origin}`);
  const until = Date.now() + GIVE_UP_MS / 2;
  while (!(await fetch(`${origin}/`, { cache: "no-store", signal: AbortSignal.timeout(Math.max(1000, Math.min(30_000, until - Date.now()))) }).then((response) => response.status < 400, () => false))) {
    if (Date.now() > until) throw new Error("The page didn't load.");
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  say("page answered, shooting");
  const scratch = await mkdtemp(join(tmpdir(), "studio-preview-"));
  try {
    const png = join(scratch, "shot.png");
    await writeFile(png, await takeFramedShot({ url: `${origin}/?preview=1`, width: WIDTH, height: HEIGHT, most: GIVE_UP_MS / 2 }));
    const out = pictureOf(slug);
    await mkdir(join(out, ".."), { recursive: true });
    // Written beside it and moved into place, so a tile never reads half a picture.
    await run("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "80", "--resampleWidth", String(OUTPUT_WIDTH), png, "--out", `${out}.part`], { timeout: GIVE_UP_MS });
    await rename(`${out}.part`, out);
    say("saved");
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function retake(slug: string) {
  if (previews.waiting.has(slug)) return;
  previews.waiting.add(slug);
  previews.queue = previews.queue
    .then(() => take(slug))
    .catch((error: unknown) => console.error("[thumbnail]", slug, error))
    .finally(() => previews.waiting.delete(slug));
}

/** Takes the picture now, of the working copy as it is running, replacing the one kept (even one chosen by hand). Resolves to a problem to say, or null. */
export async function refreshLocalPicture(slug: string) {
  const run = previews.queue.then(() => take(slug)).then(() => rm(chosenOf(slug), { force: true }));
  previews.queue = run.catch(() => {});
  // Said after a while whatever Chrome is doing, so the menu never stays on "Refreshing".
  const late = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("late")), 2 * GIVE_UP_MS).unref());
  return Promise.race([run, late]).then(
    () => null,
    (error: unknown) => (console.error("[thumbnail]", slug, error), error instanceof Error && /^(Start|Chrome)/.test(error.message) ? error.message : "The picture couldn't be taken. Try again once the page has loaded."),
  );
}

/** Beside the picture when it was chosen by hand (Set as thumbnail on the canvas): it is kept, never taken again over it. */
const chosenOf = (slug: string) => join(workingFolder(slug), ".studio", "preview-chosen");

/** Keeps a picture chosen on the canvas as the working copy's thumbnail, in place of the one the studio takes. */
export async function setLocalPicture(slug: string, jpeg: Buffer) {
  const out = pictureOf(slug);
  await mkdir(join(out, ".."), { recursive: true });
  await writeFile(chosenOf(slug), "");
  await writeFile(`${out}.part`, jpeg);
  await rename(`${out}.part`, out);
}

/** The picture already on disk, with nothing started or taken: what a tile shows when the working copy's dev server has stopped. */
export const savedLocalPicture = (slug: string) => readFile(pictureOf(slug)).catch(() => null);

/** The working copy's picture, if there is one yet; one older than REFRESH_MS, or none, is taken again meanwhile, unless it was chosen by hand. */
export async function localPicture(slug: string) {
  const path = pictureOf(slug);
  const made = await stat(path).catch(() => null);
  const chosen = made ? await stat(chosenOf(slug)).catch(() => null) : null;
  if (!chosen && (!made || Date.now() - made.mtimeMs > REFRESH_MS)) retake(slug);
  return made ? readFile(path).catch(() => null) : null;
}
