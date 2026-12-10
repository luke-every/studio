"use strict";
/**
 * Studio as a Mac app. The app is a window and a keeper: it runs the studio (`next dev`, exactly as the studio on :4747 runs today) and
 * its terminal helper with a Node of its own, from folders of its own, and stops them when it quits.
 *
 *   ~/Library/Studio/studio        the studio: a git checkout of the repository, which Update moves to the newest main
 *   ~/Library/Studio/workspace     the prototypes and the repositories they build on (`STUDIO_HOME`)
 *   ~/Library/Studio/settings.env  the studio's settings, its `.env.local`
 *   ~/Library/Studio/browser       the window's own cookies and storage
 *   ~/Library/Studio/logs          what the studio and the helper print
 *
 * No space in any of it: the build tools the prototypes run trip over one ("Application Support").
 *
 * The first time, the workspace and the settings are copied from where the studio ran before (~/Claude). They are only ever read
 * there: that studio may still be running from them.
 */
const { app, BrowserWindow, dialog, ipcMain, nativeTheme, shell, WebContentsView } = require("electron");
const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");

const { makeSetup } = require("./setup.cjs");

const HOME = homedir();
const ROOT = join(HOME, "Library", "Studio");
const STUDIO = join(ROOT, "studio");
const WORKSPACE = join(ROOT, "workspace");
const LOGS = join(ROOT, "logs");
const SETTINGS = join(ROOT, "settings.env");
/** Which of the app's own studios was put in place last: a newer app installed over it brings its studio with it. */
const BUNDLED = join(ROOT, "bundled");

/** Where the studio ran before the app. Read from once, never written to. */
const BEFORE = join(HOME, "Claude");
const BEFORE_SETTINGS = join(BEFORE, "Studio", ".env.local");
const BEFORE_CATALOGUE = join(HOME, ".prototype-studio");
const FOLDERS = ["prototypes", "team-conventions", "every-website-main", "every-website", "design-qa"];

/** The studio's own addresses (src/lib/ports.mjs): links to it from a phone, Slack or a review keep working. */
const STUDIO_PORT = 4747;
const TERMINAL_PORT = 4748;
/** What Update follows. */
const BRANCH = "main";

/** What the app carries (see build.mjs): the studio, checked out and installed, and the Node it runs on. */
const BUNDLE = join(process.resourcesPath, "studio");
const NODE = join(process.resourcesPath, "node");

/** What the Mac needs before the studio runs (Git, Claude Code, GitHub, the workspace, the skills): setup.cjs. */
const setup = makeSetup({ ROOT, STUDIO, WORKSPACE, SETTINGS, NODE, LOGS });

app.setPath("userData", join(ROOT, "browser"));
app.setName("Studio");

const children = [];
let env = null;
let studioUrl = null;
let updating = false;

const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** A copy that takes no room until either side changes (APFS clones). Symlinks stay symlinks. A file it can't copy is logged, not fatal. */
function clone(from, to) {
  return new Promise((resolve) => {
    execFile("/bin/cp", ["-cR", from, to], { maxBuffer: 1 << 26 }, (error, _out, stderr) => {
      if (error) fs.appendFileSync(join(LOGS, "copy.log"), `${new Date().toISOString()} ${from}\n${stderr}\n`);
      resolve();
    });
  });
}

/** Runs a command to its end in the studio's folder, with the studio's environment. Rejects with what it printed. */
function exec(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    execFile(command, args, { cwd: STUDIO, env, maxBuffer: 1 << 26, timeout: 10 * 60_000, ...options }, (error, stdout, stderr) => {
      if (error) reject(new Error(`${stderr || stdout || error.message}`.trim()));
      else resolve(stdout.trim());
    });
  });
}
const git = (...args) => exec("git", args);

/** The PATH a terminal gets (nvm's node, pnpm, claude, git's credentials), which an app opened from the Dock is not given. */
function loginPath() {
  return new Promise((resolve) => {
    execFile(process.env.SHELL || "/bin/zsh", ["-ilc", 'printf "__PATH__%s__PATH__" "$PATH"'], { timeout: 15000 }, (_error, stdout) => {
      const found = /__PATH__(.*)__PATH__/.exec(stdout || "");
      resolve(found ? found[1] : "/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin");
    });
  });
}

/** Points the copies at each other: each prototype's loader at its own folder, each design QA's git link at the copied website. */
function relink(copy) {
  const swap = (file, from, to) => {
    if (!fs.existsSync(file)) return;
    const text = fs.readFileSync(file, "utf8");
    if (text.includes(from)) fs.writeFileSync(file, text.split(from).join(to));
  };
  const prototypes = join(copy, "prototypes");
  if (fs.existsSync(prototypes)) {
    for (const slug of fs.readdirSync(prototypes)) swap(join(prototypes, slug, "studio-loc-loader.cjs"), join(BEFORE, "prototypes"), join(WORKSPACE, "prototypes"));
  }

  // A design QA is a git worktree of the website: its `.git` names the website's repository, and the repository names it back.
  const worktrees = join(copy, "every-website", ".git", "worktrees");
  if (!fs.existsSync(worktrees)) return;
  const kept = new Set();
  const qa = join(copy, "design-qa");
  for (const folder of fs.existsSync(qa) ? fs.readdirSync(qa) : []) {
    const link = join(qa, folder, ".git");
    if (!fs.existsSync(link) || !fs.statSync(link).isFile()) continue;
    const found = /^gitdir: (.+)$/m.exec(fs.readFileSync(link, "utf8"));
    const name = found && found[1].startsWith(join(BEFORE, "every-website", ".git", "worktrees") + "/") ? found[1].trim().split("/").pop() : null;
    if (!name || !fs.existsSync(join(worktrees, name))) continue;
    fs.writeFileSync(link, `gitdir: ${join(WORKSPACE, "every-website", ".git", "worktrees", name)}\n`);
    fs.writeFileSync(join(worktrees, name, "gitdir"), `${join(WORKSPACE, "design-qa", folder, ".git")}\n`);
    kept.add(name);
  }
  // The website's other worktrees are folders outside the workspace: the copy forgets them, so nothing done in it reaches them.
  for (const name of fs.readdirSync(worktrees)) if (!kept.has(name)) fs.rmSync(join(worktrees, name), { recursive: true, force: true });
}

/** The first time: the workspace and settings, copied from ~/Claude. A copy cut short is started again, never used. */
async function setUpWorkspace(say) {
  if (!fs.existsSync(SETTINGS) && fs.existsSync(BEFORE_SETTINGS)) fs.copyFileSync(BEFORE_SETTINGS, SETTINGS);
  if (fs.existsSync(WORKSPACE)) return;
  const copy = `${WORKSPACE}.copying`;
  fs.rmSync(copy, { recursive: true, force: true });
  fs.mkdirSync(copy);
  const folders = FOLDERS.filter((folder) => fs.existsSync(join(BEFORE, folder)));
  for (const [index, folder] of folders.entries()) {
    say("Copying your workspace", `${folder} · ${index + 1} of ${folders.length}`);
    await clone(join(BEFORE, folder), join(copy, folder));
  }
  if (fs.existsSync(BEFORE_CATALOGUE)) await clone(BEFORE_CATALOGUE, join(copy, "catalogue"));
  relink(copy);
  fs.renameSync(copy, WORKSPACE);
}

/** The studio's folder: the one the app carries, the first time and whenever a different app has been installed; otherwise the one Update keeps. */
async function setUpStudio(say) {
  const bundled = fs.readFileSync(join(BUNDLE, ".studio-build"), "utf8").trim();
  const placed = fs.existsSync(BUNDLED) ? fs.readFileSync(BUNDLED, "utf8").trim() : null;
  if (!fs.existsSync(STUDIO) || placed !== bundled) {
    say("Setting up the studio", "");
    const copy = `${STUDIO}.copying`;
    fs.rmSync(copy, { recursive: true, force: true });
    await clone(BUNDLE, copy);
    fs.rmSync(STUDIO, { recursive: true, force: true });
    fs.renameSync(copy, STUDIO);
    fs.writeFileSync(BUNDLED, `${bundled}\n`);
    // Where the first builds of the app kept a copy of the studio per build.
    fs.rmSync(join(ROOT, "server"), { recursive: true, force: true });
  }
  if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, join(STUDIO, ".env.local"));
}

const answers = (port) =>
  fetch(`http://127.0.0.1:${port}/`, { redirect: "manual", signal: AbortSignal.timeout(1500) }).then(
    () => true,
    () => false,
  );

/** Runs a script with the app's Node in a process group of its own, so quitting stops all of it. */
function run(name, args) {
  const log = fs.openSync(join(LOGS, `${name}.log`), "a");
  const child = spawn(NODE, args, { cwd: STUDIO, env, detached: true, stdio: ["ignore", log, log] });
  children.push(child);
  return child;
}

async function stopAll() {
  for (const child of children.splice(0)) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
  }
  // Also one left running by an app that didn't get to quit (it crashed, or was forced to).
  await new Promise((resolve) => execFile("/usr/bin/pkill", ["-f", `${STUDIO}/`], () => resolve()));
  for (let tries = 0; tries < 40 && (await answers(STUDIO_PORT)); tries++) await pause(250);
}

/**
 * `next dev` makes each kind of page the first time it is asked for (about a second, and the list of prototypes once): asked by a click,
 * that second is a click that hangs. So the app asks first. Home, a prototype and a team before the studio is shown, while the bar is
 * up; the other pages a click leads to straight after. Only pages that start nothing (not Storybook, design QA or the live servers).
 */
async function warm() {
  const get = (path) =>
    fetch(`http://127.0.0.1:${STUDIO_PORT}${path}`, { signal: AbortSignal.timeout(60_000) }).then(
      (response) => response.text(),
      () => "",
    );
  const home = await get("/");
  const first = (pattern) => pattern.exec(home)?.[1] ?? null;
  const prototype = first(/href="(\/prototypes\/[a-z0-9-]+)"/);
  const team = first(/href="(\/teams\/[a-z0-9-]+)"/);
  const project = first(/href="(\/teams\/[a-z0-9-]+\/projects\/[a-z0-9-]+)"/);
  await Promise.all([prototype, team].filter(Boolean).map(get));
  const later = [prototype && `${prototype}/copy`, prototype && `${prototype}/reviews`, project, "/collaborate", "/notifications", "/me", "/search", "/archive"];
  void (async () => {
    for (const path of later.filter(Boolean)) await get(path);
  })();
}

async function startStudio(say) {
  await stopAll();
  if (await answers(STUDIO_PORT)) throw new Error(`Something else is using port ${STUDIO_PORT}. Quit it, then open Studio again.`);
  say("Starting the studio", "");
  const studio = run("studio", [join(STUDIO, "node_modules", "next", "dist", "bin", "next"), "dev", "-p", String(STUDIO_PORT)]);
  run("terminal", [join(STUDIO, "scripts", "terminal-server.mjs")]);
  let exited = false;
  studio.once("exit", () => (exited = true));
  for (let waited = 0; waited < 120_000 && !exited; waited += 500) {
    if (await answers(STUDIO_PORT)) {
      await warm();
      return `http://localhost:${STUDIO_PORT}/`;
    }
    await pause(500);
  }
  throw new Error(`The studio didn't start. What it printed is in ${join(LOGS, "studio.log").replace(HOME, "~")}.`);
}

/** What `npm run dev` does before it starts, and what npm no longer does by itself. */
async function install(lockChanged, say) {
  if (lockChanged) {
    say("Updating", "Installing packages");
    await exec("npm", ["ci", "--no-audit", "--no-fund"]);
    // npm runs no package's install script unless allowed, and node-pty's is what makes its ready-built helper runnable: without it no terminal starts.
    for (const arch of ["darwin-arm64", "darwin-x64"]) {
      const helper = join(STUDIO, "node_modules", "node-pty", "prebuilds", arch, "spawn-helper");
      if (fs.existsSync(helper)) fs.chmodSync(helper, 0o755);
    }
  }
  say("Updating", "Building the comment scripts");
  await exec(join(STUDIO, "node_modules", ".bin", "tsx"), ["scripts/build-anchor.ts"]);
}

/**
 * Settings' Update. Fetches only what main has that this studio doesn't, and if there is any, rewrites only the files that changed,
 * installs packages only if the lockfile changed, and starts the studio again. If any of it fails, the studio goes back to where it was.
 */
async function update(win) {
  if (updating) return { status: "busy" };
  updating = true;
  const was = await git("rev-parse", "HEAD").catch(() => null);
  try {
    await git("fetch", "--quiet", "origin", BRANCH).catch(() => {
      throw new Error("Couldn't reach GitHub. Check you're online, then try again.");
    });
    const next = await git("rev-parse", "FETCH_HEAD");
    if (next === was) return { status: "current", commit: was.slice(0, 7) };

    const changed = (await git("diff", "--name-only", was, next)).split("\n").filter(Boolean);
    const back = win.webContents.getURL();
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loadingPage())}`);
    const say = sayIn(win);
    say("Updating", `${changed.length} ${changed.length === 1 ? "file" : "files"} changed`);
    await stopAll();
    try {
      await git("reset", "--quiet", "--hard", next);
      await install(changed.includes("package-lock.json"), say);
      await startStudio(say);
    } catch (error) {
      // Back to the studio that worked. The page that asked has gone (the studio restarted), so the app says why.
      await git("reset", "--quiet", "--hard", was);
      await install(changed.includes("package-lock.json"), say).catch(() => {});
      await startStudio(say);
      await win.loadURL(back);
      const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
      void dialog.showMessageBox(win.window, { type: "warning", message: "The update didn't work", detail: `${message}\n\nStudio is still on ${was.slice(0, 7)}.` });
      return { status: "failed", message };
    }
    await win.loadURL(back);
    return { status: "updated", commit: next.slice(0, 7) };
  } catch (error) {
    const message = error instanceof Error ? error.message.split("\n")[0] : String(error);
    // Only says anything if the studio couldn't be started again either, and the window is still on the loading page.
    sayIn(win)("The update didn't work", message, true);
    return { status: "failed", message };
  } finally {
    updating = false;
  }
}

/** The page shown while the studio starts or updates: a bar, and words only when something went wrong (what, and what to do). */
/** The studio's star (src/lib/star/star.mjs), to put inline in the loading page: once the studio is on disk, which it isn't on the very first start. */
function starScript() {
  try {
    return fs.readFileSync(join(STUDIO, "src", "lib", "star", "star.mjs"), "utf8").replace(/^export function/m, "function");
  } catch {
    return "";
  }
}

const loadingPage = () => `<!doctype html><meta charset="utf-8"><title>Studio</title>
<style>
  :root { color-scheme: light dark; font: 13px/20px -apple-system, system-ui, sans-serif; }
  body { margin: 0; height: 100vh; display: grid; place-items: center; background: Canvas; color: CanvasText; user-select: none; }
  main { display: grid; gap: 8px; justify-items: center; max-width: 400px; text-align: center; }
  p { margin: 0; }
  #more { opacity: 0.56; }
  .bar { width: 160px; height: 2px; border-radius: 1px; overflow: hidden; background: color-mix(in srgb, CanvasText 12%, transparent); }
  p { display: none; }
  .failed p { display: block; }
  .bar i { display: block; width: 40%; height: 100%; background: CanvasText; opacity: 0.56; animation: go 1.2s ease-in-out infinite; }
  .failed .bar { display: none; }
  #star { width: 96px; height: 96px; }
  .starred .bar, .failed #star { display: none; }
  @keyframes go { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
  @media (prefers-reduced-motion: reduce) { .bar i { animation: none; width: 100%; opacity: 0.24; } }
</style>
<main><canvas id="star" hidden></canvas><div class="bar"><i></i></div><p id="line">Opening Studio</p><p id="more"></p></main>
<script>
  // The star turns in place of the bar, when the studio is there to lend it; a failure shows the words alone.
  ${starScript()}
  if (typeof mountStar === "function") {
    const star = document.getElementById("star");
    star.hidden = false;
    if (mountStar(star)) document.body.classList.add("starred");
    else star.hidden = true;
  }
  window.say = (text, more, failed) => {
    document.getElementById("line").textContent = text;
    document.getElementById("more").textContent = more || "";
    document.body.classList.toggle("failed", Boolean(failed));
  };
</script>`;

const sayIn = (win) => (text, more, failed) => {
  if (!win.isDestroyed() && win.webContents.getURL().startsWith("data:")) {
    void win.webContents.executeJavaScript(`say(${JSON.stringify(text)}, ${JSON.stringify(more ?? "")}, ${Boolean(failed)})`).catch(() => {});
  }
};

const isStudio = (url) => {
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
};
/** Only the studio's own page may ask the app for anything: not a prototype in it, not anything else. */
const fromStudio = (event) => {
  try {
    return new URL(event.senderFrame?.url ?? "").origin === `http://localhost:${STUDIO_PORT}`;
  } catch {
    return false;
  }
};

/**
 * The window has no title bar: the traffic lights sit in a strip above the page, the colour of the page (see preload.cjs), so the window
 * reads as one surface. The strip is the window's own page, all of it a drag region, so it moves and zooms the window as a title bar does;
 * the studio is a view below it, which gets its own clicks and keys. The strip goes in full screen, where there are no traffic lights.
 */
const STRIP = 32;
/** Until the page says its colour: what the loading page shows (Chromium's own canvas colours). */
const startColour = () => (nativeTheme.shouldUseDarkColors ? "#121212" : "#ffffff");

/** The strip: nothing but a drag region, in the page's colour. */
const STRIP_PAGE = `<!doctype html><style>html { height: 100%; } body { margin: 0; height: ${STRIP}px; -webkit-app-region: drag; user-select: none; }</style>`;
const paintStrip = (window, colour) => {
  window.setBackgroundColor(colour);
  void window.webContents.executeJavaScript(`document.documentElement.style.background = ${JSON.stringify(colour)}`).catch(() => {});
};

/** page -> what is shown in it, by its web contents' id. */
const pages = new Map();

/** A window, and the page in it: what the rest of this file loads, asks and reloads. */
function makeWindow() {
  const window = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 800,
    minHeight: 560,
    title: "Studio",
    titleBarStyle: "hidden",
    trafficLightPosition: { x: 16, y: 10 },
    backgroundColor: startColour(),
    webPreferences: { contextIsolation: true, sandbox: true },
  });
  void window.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(STRIP_PAGE)}`).then(() => paintStrip(window, startColour()));
  const view = new WebContentsView({ webPreferences: { contextIsolation: true, sandbox: true, preload: join(__dirname, "preload.cjs") } });
  window.contentView.addChildView(view);
  const layout = () => {
    const strip = window.isFullScreen() ? 0 : STRIP;
    const { width, height } = window.getContentBounds();
    view.setBounds({ x: 0, y: strip, width, height: height - strip });
  };
  layout();
  for (const change of ["resize", "enter-full-screen", "leave-full-screen"]) window.on(change, layout);
  // Keys go to the studio, not the strip.
  window.on("focus", () => view.webContents.focus());

  const { webContents } = view;
  const page = { window, webContents, loadURL: (url) => webContents.loadURL(url), isDestroyed: () => window.isDestroyed() || webContents.isDestroyed() };
  pages.set(webContents.id, page);
  window.on("closed", () => {
    pages.delete(webContents.id);
    webContents.close();
  });

  // The studio and the prototypes it runs stay in the app, a new window for a new one; anything else (GitHub, Slack, a shared link)
  // opens in the browser.
  webContents.setWindowOpenHandler(({ url }) => {
    if (isStudio(url)) void makeWindow().loadURL(url);
    else void shell.openExternal(url);
    return { action: "deny" };
  });
  webContents.on("will-navigate", (event, url) => {
    if (isStudio(url)) return;
    event.preventDefault();
    void shell.openExternal(url);
  });
  return page;
}

ipcMain.handle("studio-app:version", async (event) => (fromStudio(event) ? (await git("rev-parse", "--short", "HEAD").catch(() => null)) : null));
ipcMain.handle("studio-app:update", async (event) => {
  if (!fromStudio(event)) return { status: "failed", message: "Not from the studio." };
  const page = pages.get(event.sender.id);
  return page ? update(page) : { status: "failed", message: "No window." };
});
// Who the app is signed in to GitHub as, for Settings: the account's name and picture, never the token.
ipcMain.handle("studio-app:github", async (event) => {
  if (!fromStudio(event)) return null;
  const token = setup.readToken();
  if (!token) return null;
  try {
    const response = await fetch("https://api.github.com/user", {
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "Studio" },
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return null;
    const { login, avatar_url: avatar } = await response.json();
    return typeof login === "string" ? { login, avatar: typeof avatar === "string" ? avatar : null } : null;
  } catch {
    return null;
  }
});
ipcMain.handle("studio-app:conventions", async (event) => (fromStudio(event) ? setup.conventions(env) : null));
ipcMain.handle("studio-app:update-conventions", async (event) =>
  fromStudio(event) ? setup.updateConventions(env) : { status: "failed", message: "Not from the studio." },
);
// The page's background, so the strip above it is the same colour. Only a colour is taken.
ipcMain.on("studio-app:background", (event, colour) => {
  const page = pages.get(event.sender.id);
  if (page && !page.window.isDestroyed() && typeof colour === "string" && /^rgba?\([\d.,\s%]+\)$/.test(colour)) paintStrip(page.window, colour);
});

if (!app.requestSingleInstanceLock()) app.quit();

app.on("second-instance", () => {
  const [win] = BrowserWindow.getAllWindows();
  if (win) {
    if (win.isMinimized()) win.restore();
    win.focus();
  }
});

app.whenReady().then(async () => {
  fs.mkdirSync(LOGS, { recursive: true });
  const win = makeWindow();
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loadingPage())}`);
  const say = sayIn(win);
  try {
    env = {
      ...process.env,
      // The person's own tools first; the app's Node, npm and pnpm (and where Claude Code installs) for a Mac without them.
      PATH: [await loginPath(), ...setup.tools()].join(":"),
      STUDIO_LOCAL: "1",
      STUDIO_HOME: WORKSPACE,
      STUDIO_DATA: join(WORKSPACE, "catalogue"),
      STUDIO_PORT: String(STUDIO_PORT),
      TERMINAL_PORT: String(TERMINAL_PORT),
      NEXT_PUBLIC_STUDIO_PORT: String(STUDIO_PORT),
      NEXT_PUBLIC_TERMINAL_PORT: String(TERMINAL_PORT),
    };
    // Electron's own switch: anything given it that runs the app's binary would get a Node and not the app.
    delete env.ELECTRON_RUN_AS_NODE;
    await setUpWorkspace(say);
    await setUpStudio(say);
    Object.assign(env, await setup.setUp(win, env));
    if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, join(STUDIO, ".env.local"));
    if (!win.webContents.getURL().startsWith("data:")) await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(loadingPage())}`);
    studioUrl = await startStudio(say);
    if (!win.isDestroyed()) await win.loadURL(studioUrl);
  } catch (error) {
    say("Studio couldn't open", error instanceof Error ? error.message : String(error), true);
  }
});

// Closing the window leaves the studio running, as a Mac app does; the Dock icon opens it again.
app.on("window-all-closed", () => {});
app.on("activate", () => {
  if (studioUrl && BrowserWindow.getAllWindows().length === 0) void makeWindow().loadURL(studioUrl);
});

let quitting = false;
app.on("before-quit", (event) => {
  if (quitting) return;
  event.preventDefault();
  quitting = true;
  void stopAll().finally(() => app.quit());
});
