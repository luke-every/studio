"use strict";
/**
 * Studio as a Mac app. The app is a window and a keeper: it runs the studio (`next dev`, exactly as the studio on :4747 runs today) and
 * its terminal helper with a Node of its own, from folders of its own, and stops them when it quits.
 *
 *   ~/Library/Studio/server/<build>   the studio, copied out of the app (it writes its caches beside itself, and the app is replaced on update)
 *   ~/Library/Studio/workspace         the prototypes and the repositories they build on (`STUDIO_HOME`)
 *   ~/Library/Studio/settings.env      the studio's settings, its `.env.local`
 *   ~/Library/Studio/browser           the window's own cookies and storage
 *   ~/Library/Studio/logs              what the studio and the helper print
 *
 * No space in any of it: the build tools the prototypes run trip over one ("Application Support").
 *
 * The first time, the workspace and the settings are copied from where the studio ran before (~/Claude). They are only ever read
 * there: that studio may still be running from them.
 */
const { app, BrowserWindow, shell } = require("electron");
const { execFile, spawn } = require("node:child_process");
const fs = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");

const HOME = homedir();
const ROOT = join(HOME, "Library", "Studio");
const WORKSPACE = join(ROOT, "workspace");
const SERVERS = join(ROOT, "server");
const LOGS = join(ROOT, "logs");
const SETTINGS = join(ROOT, "settings.env");

/** Where the studio ran before the app. Read from once, never written to. */
const BEFORE = join(HOME, "Claude");
const BEFORE_SETTINGS = join(BEFORE, "Studio", ".env.local");
const BEFORE_CATALOGUE = join(HOME, ".prototype-studio");
const FOLDERS = ["prototypes", "team-conventions", "every-website-main", "every-website", "design-qa"];

/** Beside the studio on :4747 and its helper on :4748 while the app is tried out. */
const STUDIO_PORT = 4790;
const TERMINAL_PORT = 4791;

/** What the app carries (see build.mjs): the studio, ready to run, and the Node it runs on. */
const BUNDLE = join(process.resourcesPath, "studio");
const NODE = join(process.resourcesPath, "node");

app.setPath("userData", join(ROOT, "browser"));
app.setName("Studio");

const children = [];
let studioUrl = null;

/** A copy that takes no room until either side changes (APFS clones). Symlinks stay symlinks. A file it can't copy is logged, not fatal. */
function clone(from, to) {
  return new Promise((resolve) => {
    execFile("/bin/cp", ["-cR", from, to], { maxBuffer: 1 << 26 }, (error, _out, stderr) => {
      if (error) fs.appendFileSync(join(LOGS, "copy.log"), `${new Date().toISOString()} ${from}\n${stderr}\n`);
      resolve();
    });
  });
}

/** The PATH a terminal gets (nvm's node, pnpm, claude), which an app opened from the Dock is not given. */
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

/** This build's studio, copied out of the app the first time it runs. Earlier builds' copies go. */
async function setUpServer(say) {
  const build = fs.readFileSync(join(BUNDLE, ".studio-build"), "utf8").trim();
  const dir = join(SERVERS, build);
  if (!fs.existsSync(dir)) {
    say("Setting up the studio", "");
    fs.mkdirSync(SERVERS, { recursive: true });
    const copy = `${dir}.copying`;
    fs.rmSync(copy, { recursive: true, force: true });
    await clone(BUNDLE, copy);
    fs.renameSync(copy, dir);
    for (const old of fs.readdirSync(SERVERS)) if (old !== build) fs.rmSync(join(SERVERS, old), { recursive: true, force: true });
  }
  if (fs.existsSync(SETTINGS)) fs.copyFileSync(SETTINGS, join(dir, ".env.local"));
  return dir;
}

const answers = (port) =>
  fetch(`http://127.0.0.1:${port}/`, { redirect: "manual", signal: AbortSignal.timeout(1500) }).then(
    () => true,
    () => false,
  );
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Runs a script with the app's Node in a process group of its own, so quitting stops all of it. */
function run(name, args, cwd, env) {
  const log = fs.openSync(join(LOGS, `${name}.log`), "a");
  const child = spawn(NODE, args, { cwd, env, detached: true, stdio: ["ignore", log, log] });
  children.push(child);
  return child;
}

function stopAll() {
  for (const child of children.splice(0)) {
    try {
      process.kill(-child.pid, "SIGTERM");
    } catch {}
  }
}

async function startStudio(say) {
  const dir = await setUpServer(say);
  // A studio left running by an app that didn't get to quit (it crashed, or was forced to) is stopped first: it may be an older build's.
  await new Promise((resolve) => execFile("/usr/bin/pkill", ["-f", `${SERVERS}/`], () => resolve()));
  for (let tries = 0; tries < 20 && (await answers(STUDIO_PORT)); tries++) await pause(250);
  if (await answers(STUDIO_PORT)) throw new Error(`Something else is using port ${STUDIO_PORT}. Quit it, then open Studio again.`);

  say("Starting the studio", "");
  const env = {
    ...process.env,
    PATH: await loginPath(),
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
  const studio = run("studio", [join(dir, "node_modules", "next", "dist", "bin", "next"), "dev", "-p", String(STUDIO_PORT)], dir, env);
  run("terminal", [join(dir, "scripts", "terminal-server.mjs")], dir, env);

  let exited = false;
  studio.once("exit", () => (exited = true));
  for (let waited = 0; waited < 120_000; waited += 500) {
    if (exited) break;
    if (await answers(STUDIO_PORT)) return `http://localhost:${STUDIO_PORT}/`;
    await pause(500);
  }
  throw new Error(`The studio didn't start. What it printed is in ${join(LOGS, "studio.log").replace(HOME, "~")}.`);
}

/** The window shown while the studio starts: what it is doing, and how far it has got. */
const LOADING = `<!doctype html><meta charset="utf-8"><title>Studio</title>
<style>
  :root { color-scheme: light dark; font: 13px/20px -apple-system, system-ui, sans-serif; }
  body { margin: 0; height: 100vh; display: grid; place-items: center; background: Canvas; color: CanvasText; -webkit-app-region: drag; user-select: none; }
  main { display: grid; gap: 8px; justify-items: center; max-width: 400px; text-align: center; }
  p { margin: 0; }
  #more { opacity: 0.56; }
  .bar { width: 160px; height: 2px; margin-bottom: 8px; border-radius: 1px; overflow: hidden; background: color-mix(in srgb, CanvasText 12%, transparent); transition: opacity 0.2s; }
  .bar i { display: block; width: 40%; height: 100%; background: CanvasText; opacity: 0.56; animation: go 1.2s ease-in-out infinite; }
  .failed .bar { opacity: 0; }
  @keyframes go { from { transform: translateX(-100%); } to { transform: translateX(250%); } }
  @media (prefers-reduced-motion: reduce) { .bar i { animation: none; width: 100%; opacity: 0.24; } }
</style>
<main><div class="bar"><i></i></div><p id="line">Opening Studio</p><p id="more"></p></main>
<script>
  window.say = (text, more, failed) => {
    document.getElementById("line").textContent = text;
    document.getElementById("more").textContent = more || "";
    document.body.classList.toggle("failed", Boolean(failed));
  };
</script>`;

const isStudio = (url) => {
  try {
    const { hostname } = new URL(url);
    return hostname === "localhost" || hostname === "127.0.0.1";
  } catch {
    return false;
  }
};

function makeWindow() {
  const win = new BrowserWindow({ width: 1440, height: 900, minWidth: 800, minHeight: 560, title: "Studio", webPreferences: { contextIsolation: true, sandbox: true } });
  // The studio and the prototypes it runs stay in the app; anything else (GitHub, Slack, a shared link) opens in the browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isStudio(url)) return { action: "allow" };
    void shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (isStudio(url)) return;
    event.preventDefault();
    void shell.openExternal(url);
  });
  return win;
}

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
  await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(LOADING)}`);
  const say = (text, more, failed) => {
    if (!win.isDestroyed()) void win.webContents.executeJavaScript(`say(${JSON.stringify(text)}, ${JSON.stringify(more ?? "")}, ${Boolean(failed)})`);
  };
  try {
    await setUpWorkspace(say);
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

app.on("will-quit", stopAll);
process.on("exit", stopAll);
