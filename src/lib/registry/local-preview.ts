import "server-only";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rename, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { liveOrigin, workingFolder } from "./local-prototypes";

/**
 * The picture a tile shows of a working copy running on this machine, which /push never pictured (the content repository's workflow pictures pushed
 * versions). Taken here with the Chrome that is installed, in a profile of its own, at a phone's size, and shrunk to a small JPEG with macOS's `sips`;
 * kept in the prototype's `.studio/` (which /push and its repository leave out). It is served as soon as it exists, and taken again in the background
 * when it is older than REFRESH_MS, so a tile shows the app as it was a few minutes ago, at once, instead of running it every visit.
 */
const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const WIDTH = 390;
const HEIGHT = 844;
/** Chrome won't make a window narrower than about 500px, even with no screen, so the phone is a frame in the middle of a wider one, cropped back out. */
const WINDOW_WIDTH = 640;
const SCALE = 2;
/** The same width as the pushed pictures' (see content-repo/.github/scripts/preview.mjs). */
const OUTPUT_WIDTH = 480;
const REFRESH_MS = 5 * 60_000;
/** Time the page has to load and settle, then the most a picture may take before it is given up. */
const SETTLE_MS = 4000;
const GIVE_UP_MS = 45_000;

const run = promisify(execFile);
const pictureOf = (slug: string) => join(workingFolder(slug), ".studio", "preview.jpg");

/** One picture at a time: each loads a whole app on a dev server that is also being worked in. */
let queue = Promise.resolve();
const waiting = new Set<string>();

async function take(slug: string) {
  const origin = await liveOrigin(slug);
  if (!origin || !existsSync(CHROME)) return;
  const scratch = await mkdtemp(join(tmpdir(), "studio-preview-"));
  try {
    const png = join(scratch, "shot.png");
    // In a frame, as a tile shows it: the page knows it is embedded, so an in-page demo bar stays hidden here as it does there.
    const host = join(scratch, "host.html");
    await writeFile(host, `<!doctype html><body style="margin:0;background:#fff"><iframe src="${origin}/" style="display:block;margin:0 auto;border:0;width:${WIDTH}px;height:${HEIGHT}px"></iframe></body>`);
    await run(
      CHROME,
      [
        "--headless=new",
        `--user-data-dir=${join(scratch, "profile")}`,
        "--no-first-run",
        "--hide-scrollbars",
        "--mute-audio",
        `--force-device-scale-factor=${SCALE}`,
        `--window-size=${WINDOW_WIDTH},${HEIGHT}`,
        `--virtual-time-budget=${SETTLE_MS}`,
        `--screenshot=${png}`,
        `file://${host}`,
      ],
      { timeout: GIVE_UP_MS },
    );
    const out = pictureOf(slug);
    await mkdir(join(out, ".."), { recursive: true });
    // The frame is centred, and `-c` crops about the centre: what is left is the phone.
    await run("sips", ["-c", String(HEIGHT * SCALE), String(WIDTH * SCALE), png, "--out", png], { timeout: GIVE_UP_MS });
    // Written beside it and moved into place, so a tile never reads half a picture.
    await run("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "80", "--resampleWidth", String(OUTPUT_WIDTH), png, "--out", `${out}.part`], { timeout: GIVE_UP_MS });
    await rename(`${out}.part`, out);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

function retake(slug: string) {
  if (waiting.has(slug)) return;
  waiting.add(slug);
  queue = queue
    .then(() => take(slug))
    .catch(() => {})
    .finally(() => waiting.delete(slug));
}

/** The working copy's picture, if there is one yet; one older than REFRESH_MS, or none, is taken again meanwhile. */
export async function localPicture(slug: string) {
  const path = pictureOf(slug);
  const made = await stat(path).catch(() => null);
  if (!made || Date.now() - made.mtimeMs > REFRESH_MS) retake(slug);
  return made ? readFile(path).catch(() => null) : null;
}
