"use strict";
/**
 * What a Mac needs before the studio can run on it, checked every time the app opens and asked for only when something is missing. On a
 * Mac that has it all, nothing is shown. Each step says what it is doing; one that needs the person says what to do, and one that fails
 * says what went wrong, with a way to try again.
 *
 *   Git            Apple's developer tools, which Studio and every prototype use
 *   Claude Code    the Claude panel runs it; it asks for its own sign-in the first time the panel opens
 *   GitHub         first: a sign-in as yourself (GitHub's device flow): the content, the conventions and the website, and pushes in your name.
 *                  It is also who you are in the studio, and what fetches the settings a studio on a Mac shares with the deployed one
 *                  (src/app/skill/app).
 *                  Someone not yet let into the studio's repositories asks from here; whoever owns them allows it from the studio's
 *                  notifications, and the invitations are accepted by themselves.
 *   Workspace      team-conventions and the website, cloned with that sign-in, and the website's packages
 *   Skills         the team's skills linked into ~/.claude/skills, so Update changes them at once
 */
const { clipboard, ipcMain, safeStorage, shell } = require("electron");
const { execFile } = require("node:child_process");
const fs = require("node:fs");
const { homedir } = require("node:os");
const { join } = require("node:path");

/** Studio's GitHub app (an OAuth app with Device Flow on). Public: a device-flow app has no secret. */
const GITHUB_CLIENT_ID = "Ov23li6kjTK3dqgtnBRj";
/** The deployed studio: links made on a Mac point at it, and it hands the shared settings to someone in the studio. */
const LIVE = "every-studio.vercel.app";
/** Where prototypes are kept. The rest of the repositories a person needs are cloned below. */
const CONTENT_REPO = "luke-every/prototype-studio-content";
const CONVENTIONS_REPO = "luke-every/team-conventions";
const WEBSITE_REPO = "Every-Foods/every-website";

/** Which steps run, in order: signing in first, then whatever the Mac still needs, shown as it happens on the one welcome screen. */
const STEPS = [
  { id: "github", label: "GitHub" },
  { id: "git", label: "Git" },
  { id: "claude", label: "Claude Code" },
  { id: "workspace", label: "Conventions and the website" },
  { id: "skills", label: "Skills" },
];

const HOME = homedir();
const pause = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const firstLine = (error) => (error instanceof Error ? error.message : String(error)).trim().split("\n").pop();

function makeSetup({ ROOT, STUDIO, WORKSPACE, SETTINGS, NODE, LOGS }) {
  const TOKEN = join(ROOT, "github-token");
  const BIN = join(ROOT, "bin");
  const NODE_LIB = join(process.resourcesPath, "node-lib");
  const SETUP_PAGE = join(__dirname, "setup.html");

  const repos = () => [
    { folder: "team-conventions", repo: CONVENTIONS_REPO, install: false },
    { folder: "every-website-main", repo: WEBSITE_REPO, install: true },
    { folder: "every-website", repo: WEBSITE_REPO, install: true },
  ];
  const skills = () => ({
    newprototype: join(WORKSPACE, "team-conventions", "skills", "newprototype"),
    "design-qa": join(WORKSPACE, "team-conventions", "skills", "design-qa"),
    "push-figma": join(WORKSPACE, "team-conventions", "skills", "push-figma"),
    push: join(STUDIO, ".claude", "skills", "push"),
    handoff: join(STUDIO, ".claude", "skills", "handoff"),
    handoffpush: join(STUDIO, ".claude", "skills", "handoffpush"),
  });

  // —— settings.env ——

  function readSettings() {
    if (!fs.existsSync(SETTINGS)) return {};
    const out = {};
    for (const line of fs.readFileSync(SETTINGS, "utf8").split("\n")) {
      const found = /^([A-Z0-9_]+)=(.*)$/.exec(line);
      if (found) out[found[1]] = found[2];
    }
    return out;
  }
  /** Sets keys, leaving every other line (and its comments) as it was. */
  function writeSettings(values) {
    const lines = fs.existsSync(SETTINGS) ? fs.readFileSync(SETTINGS, "utf8").split("\n") : [];
    const left = { ...values };
    const next = lines.map((line) => {
      const key = /^([A-Z0-9_]+)=/.exec(line)?.[1];
      if (!key || !(key in left)) return line;
      const value = left[key];
      delete left[key];
      return `${key}=${value}`;
    });
    while (next.length && next[next.length - 1] === "") next.pop();
    for (const [key, value] of Object.entries(left)) next.push(`${key}=${value}`);
    fs.writeFileSync(SETTINGS, `${next.join("\n")}\n`, { mode: 0o600 });
  }

  // —— the GitHub sign-in, kept in the Keychain's key (Electron's safeStorage) ——

  /** A line in setup.log saying why the sign-in was kept or asked for again: never the token. */
  const note = (line) => {
    try {
      fs.appendFileSync(join(LOGS, "setup.log"), `${new Date().toISOString()} sign-in: ${line}\n`);
    } catch {
      // A log that can't be written changes nothing.
    }
  };

  /** The saved sign-in: { access, refresh, expiresAt }. One saved before refresh tokens were kept is just the access token. */
  function readAuth() {
    if (!fs.existsSync(TOKEN)) return null;
    try {
      const text = safeStorage.decryptString(fs.readFileSync(TOKEN));
      return text.startsWith("{") ? JSON.parse(text) : { access: text, refresh: null, expiresAt: null };
    } catch (error) {
      note(`the saved sign-in couldn't be read from the Keychain (${error?.message ?? error})`);
      return null;
    }
  }
  const readToken = () => readAuth()?.access ?? null;
  /** Signs the app out of GitHub: the saved sign-in goes, and the next setup asks for one. */
  const forgetToken = () => fs.rmSync(TOKEN, { force: true });
  /** GitHub's answer to a sign-in or a refresh, kept: GitHub's tokens run out after 8 hours, and the refresh token renews them. */
  const saveAnswer = (answer) =>
    fs.writeFileSync(
      TOKEN,
      safeStorage.encryptString(
        JSON.stringify({
          access: answer.access_token,
          refresh: answer.refresh_token ?? null,
          expiresAt: answer.expires_in ? Date.now() + answer.expires_in * 1000 : null,
        }),
      ),
      { mode: 0o600 },
    );

  const github = (path, token) =>
    fetch(`https://api.github.com${path}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "Studio" },
      signal: AbortSignal.timeout(15_000),
    });
  const githubForm = (path, body) =>
    fetch(`https://github.com${path}`, {
      method: "POST",
      headers: { accept: "application/json", "content-type": "application/x-www-form-urlencoded", "user-agent": "Studio" },
      body: new URLSearchParams(body),
      signal: AbortSignal.timeout(15_000),
    }).then((response) => response.json());

  /**
   * Swaps the saved refresh token for a new sign-in (GitHub rotates the refresh token each time, so only one runs at a time). Returns the
   * access token, null when GitHub says the refresh token is no good (a real sign-in is needed), and the saved one when GitHub can't be
   * reached.
   */
  let refreshing = null;
  function refresh() {
    refreshing ??= (async () => {
      const auth = readAuth();
      if (!auth?.refresh) return null;
      try {
        const answer = await githubForm("/login/oauth/access_token", { client_id: GITHUB_CLIENT_ID, grant_type: "refresh_token", refresh_token: auth.refresh });
        if (answer.access_token) {
          saveAnswer(answer);
          note("refreshed the sign-in");
          return answer.access_token;
        }
        if (answer.error === "bad_refresh_token") {
          note("GitHub says the refresh token is no longer good");
          return null;
        }
        note(`refreshing the sign-in failed (${answer.error ?? "no answer"}); keeping it`);
        return auth.access;
      } catch {
        return auth.access;
      }
    })().finally(() => (refreshing = null));
    return refreshing;
  }
  /** Renews the sign-in if it runs out within the hour. Returns the token now in use, which differs from the old one if it was renewed. */
  async function renewIfNeeded() {
    const auth = readAuth();
    if (!auth?.refresh || !auth.expiresAt || auth.expiresAt - Date.now() > 60 * 60 * 1000) return auth?.access ?? null;
    return (await refresh()) ?? auth.access;
  }

  /**
   * What everything the app starts is given for GitHub: the studio reads and writes prototypes with it, and git (the app's clones and
   * updates, and anything run in the Claude panel) sends it to github.com, so nothing asks for a password.
   */
  function githubEnv(token) {
    if (!token) return {};
    return {
      STUDIO_GITHUB_TOKEN: token,
      GIT_CONFIG_COUNT: "1",
      GIT_CONFIG_KEY_0: "http.https://github.com/.extraheader",
      GIT_CONFIG_VALUE_0: `AUTHORIZATION: basic ${Buffer.from(`x-access-token:${token}`).toString("base64")}`,
      GIT_TERMINAL_PROMPT: "0",
    };
  }

  // —— node, npm and pnpm, for a Mac without them ——

  /**
   * The app's own Node, and the npm and pnpm that come with it (pnpm through corepack), as commands. They are put after the person's own
   * PATH, so a Mac that has its own keeps using them; one that hasn't gets these.
   */
  function tools() {
    fs.mkdirSync(BIN, { recursive: true });
    const script = (name, body) => {
      const file = join(BIN, name);
      const text = `#!/bin/sh\n${body}\n`;
      if (!fs.existsSync(file) || fs.readFileSync(file, "utf8") !== text) fs.writeFileSync(file, text, { mode: 0o755 });
    };
    script("node", `exec "${NODE}" "$@"`);
    if (fs.existsSync(NODE_LIB)) {
      script("npm", `exec "${NODE}" "${join(NODE_LIB, "npm", "bin", "npm-cli.js")}" "$@"`);
      script("npx", `exec "${NODE}" "${join(NODE_LIB, "npm", "bin", "npx-cli.js")}" "$@"`);
      script("corepack", `exec "${NODE}" "${join(NODE_LIB, "corepack", "dist", "corepack.js")}" "$@"`);
      script("pnpm", `exec "${NODE}" "${join(NODE_LIB, "corepack", "dist", "pnpm.js")}" "$@"`);
    }
    return [BIN, join(HOME, ".local", "bin")];
  }

  // —— running things ——

  function run(env, command, args, options = {}) {
    return new Promise((resolve, reject) => {
      execFile(command, args, { env, maxBuffer: 1 << 26, timeout: 20 * 60_000, ...options }, (error, stdout, stderr) => {
        fs.appendFileSync(join(LOGS, "setup.log"), `${new Date().toISOString()} ${command} ${args.join(" ")}\n${stdout}${stderr}\n`);
        if (error) reject(new Error(`${stderr || stdout || error.message}`.trim()));
        else resolve(stdout.trim());
      });
    });
  }
  const works = (env, command, args) => run(env, command, args, { timeout: 30_000 }).then(() => true, () => false);

  // —— the page ——

  /** The setup page in a window: what it shows, and what the person does in it. */
  function page(win) {
    const state = Object.fromEntries(STEPS.map((step) => [step.id, { state: "waiting" }]));
    let shown = false;
    let waiting = null;

    const render = () => {
      if (!shown || win.isDestroyed()) return;
      const steps = STEPS.map((step) => ({ ...step, ...state[step.id] }));
      void win.webContents.executeJavaScript(`render(${JSON.stringify(steps)})`).catch(() => {});
    };
    const listener = (event, action, value) => {
      if (event.sender !== win.webContents || !waiting || !(event.senderFrame?.url ?? "").startsWith("file://")) return;
      if (!waiting.actions.includes(action)) return;
      const { resolve } = waiting;
      waiting = null;
      resolve({ action, value: typeof value === "string" ? value : "" });
    };
    ipcMain.on("studio-setup:act", listener);

    return {
      async show() {
        if (shown) return;
        shown = true;
        // Usually already there: the app opens on it, the star waiting in the middle.
        if (!win.webContents.getURL().endsWith("/setup.html")) await win.webContents.loadFile(SETUP_PAGE);
        render();
      },
      set(id, next) {
        state[id] = next;
        render();
      },
      /** Waits for one of these buttons (or the form) to be used. */
      wait(...actions) {
        return new Promise((resolve) => (waiting = { actions, resolve }));
      },
      /** Waits for a button, or until `check` comes true (it is asked every few seconds). */
      async waitOr(check, every, ...actions) {
        const pressed = this.wait(...actions);
        let done = false;
        const polled = (async () => {
          while (!done) {
            await pause(every);
            if (!done && (await check())) return { action: "checked" };
          }
          return null;
        })();
        const result = await Promise.race([pressed, polled.then((r) => r ?? new Promise(() => {}))]);
        done = true;
        waiting = null;
        return result;
      },
      get shown() {
        return shown;
      },
      close() {
        ipcMain.removeListener("studio-setup:act", listener);
        // Done: the welcome goes, and the star settles back in the middle while the studio starts.
        if (shown && !win.isDestroyed()) void win.webContents.executeJavaScript("render([])").catch(() => {});
      },
    };
  }

  // —— the steps ——

  const steps = {
    async git(ui, env) {
      if (await works(env, "git", ["--version"])) return;
      await ui.show();
      for (;;) {
        ui.set("git", { state: "you", detail: "Studio and every prototype use Git. It comes with Apple's developer tools.", action: { id: "git-install", label: "Install" } });
        const { action } = await ui.waitOr(() => works(env, "git", ["--version"]), 3000, "git-install");
        if (action === "checked") return;
        void run(env, "/usr/bin/xcode-select", ["--install"]).catch(() => {});
        ui.set("git", { state: "doing", detail: "Finish installing in the window Apple opened. Studio carries on by itself." });
        for (;;) {
          await pause(3000);
          if (await works(env, "git", ["--version"])) return;
        }
      }
    },

    async claude(ui, env) {
      const found = () => works(env, "/bin/sh", ["-c", "command -v claude"]);
      if (await found()) return;
      await ui.show();
      for (;;) {
        ui.set("claude", { state: "doing", detail: "Installing Claude Code" });
        try {
          await run(env, "/bin/bash", ["-c", "curl -fsSL https://claude.ai/install.sh | bash"]);
          if (await found()) return;
          throw new Error("It installed, but Studio can't find the claude command.");
        } catch (error) {
          ui.set("claude", { state: "failed", detail: `It didn't install: ${firstLine(error)}`, action: { id: "claude-retry", label: "Try again" } });
          await ui.wait("claude-retry");
        }
      }
    },

    async github(ui, env, done) {
      let token = await renewIfNeeded();
      // Until Studio has its GitHub app, a Mac that already has a token in its settings goes on using it.
      if (!token && !GITHUB_CLIENT_ID && readSettings().STUDIO_GITHUB_TOKEN) token = readSettings().STUDIO_GITHUB_TOKEN;
      let login = null;
      if (token) {
        try {
          const response = await github("/user", token);
          if (response.ok) {
            login = (await response.json()).login;
            // When GitHub says the sign-in runs out, and when: the log tells why it was asked for again later.
            const expires = response.headers.get("github-authentication-token-expiration");
            note(expires ? `the saved sign-in is good until ${expires}` : "the saved sign-in has no expiry");
          } else if (response.status === 401 && (token = await refresh())) {
            // Run out, and renewed: checked again by the next launch.
            done(token);
            return undefined;
          } else if (response.status === 401) {
            // Only GitHub saying the sign-in is no longer good (revoked, or the app's access removed) asks for it again.
            note("GitHub says the saved sign-in is no longer good (401); asking again");
            token = null;
          } else {
            // A hiccup, a rate limit, a network still waking up: the sign-in is kept, and checked next time.
            note(`GitHub answered ${response.status}; keeping the sign-in`);
            done(token);
            return undefined;
          }
        } catch {
          // Offline: the sign-in is kept, and checked next time.
          note("GitHub couldn't be reached; keeping the sign-in");
          done(token);
          return undefined;
        }
      }
      for (;;) {
        if (!token) {
          await ui.show();
          token = await signIn(ui);
          login = (await (await github("/user", token)).json()).login;
        }
        const missing = await cannotOpen(token);
        if (!missing.length) {
          await shared(ui, token);
          done(token);
          return `Signed in as ${login}`;
        }
        await ui.show();
        const ours = missing.filter((repo) => repo !== WEBSITE_REPO);
        let action;
        if (missing.includes(WEBSITE_REPO)) {
          // The website is the company's: nobody in the studio can let them in.
          ui.set("github", {
            state: "you",
            detail: `Signed in as ${login}, who can't open ${WEBSITE_REPO} from Studio. If you can open it on github.com, an Every-Foods owner needs to allow Studio (the org's third-party access); otherwise ask for access to it. Then check again.`,
            action: { id: "github-check", label: "Check again" },
            second: { id: "github-other", label: "Use another account" },
          });
          ({ action } = await ui.wait("github-check", "github-other"));
        } else {
          ui.set("github", { state: "doing", detail: "Asking to join the studio" });
          const asked = await fetch(`https://${LIVE}/skill/app/access`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ token }),
            signal: AbortSignal.timeout(15_000),
          }).then((response) => response.ok, () => false);
          ui.set("github", {
            state: "you",
            detail: asked
              ? `Signed in as ${login}. You've asked to join the studio: once you're let in, Studio carries on by itself.`
              : `Signed in as ${login}, who can't open ${ours.join(" or ")} yet, and the ask to join didn't go through. Check you're online, then try again.`,
            action: asked ? undefined : { id: "github-check", label: "Try again" },
            second: { id: "github-other", label: "Use another account" },
          });
          // Invitations are accepted as they come; GitHub is asked every 10 seconds, well inside what it allows.
          ({ action } = asked ? await ui.waitOr(async () => !(await cannotOpen(token)).length, 10_000, "github-other") : await ui.wait("github-check", "github-other"));
        }
        if (action === "github-other") {
          fs.rmSync(TOKEN, { force: true });
          token = null;
        }
      }
    },

    async workspace(ui, env) {
      for (const folder of ["prototypes", "design-qa", "catalogue"]) fs.mkdirSync(join(WORKSPACE, folder), { recursive: true });
      const missing = repos().filter(({ folder, install }) => !fs.existsSync(join(WORKSPACE, folder, ".git")) || (install && !fs.existsSync(join(WORKSPACE, folder, "node_modules"))));
      if (!missing.length) return;
      await ui.show();
      for (;;) {
        try {
          for (const { folder, repo, install } of missing) {
            const dir = join(WORKSPACE, folder);
            if (!fs.existsSync(join(dir, ".git"))) {
              ui.set("workspace", { state: "doing", detail: `Getting ${folder}` });
              const part = `${dir}.cloning`;
              fs.rmSync(part, { recursive: true, force: true });
              await run(env, "git", ["clone", "--quiet", "--filter=blob:none", `https://github.com/${repo}.git`, part]);
              fs.renameSync(part, dir);
            }
            if (install && !fs.existsSync(join(dir, "node_modules"))) {
              ui.set("workspace", { state: "doing", detail: `Installing ${folder}'s packages` });
              await run({ ...env, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" }, "pnpm", ["install", "--frozen-lockfile"], { cwd: dir });
            }
          }
          return;
        } catch (error) {
          ui.set("workspace", { state: "failed", detail: `That didn't work: ${firstLine(error)}`, action: { id: "workspace-retry", label: "Try again" } });
          await ui.wait("workspace-retry");
        }
      }
    },

    /** Each skill linked to where it is kept. Anything already in its place is moved aside, never deleted. */
    async skills() {
      const folder = join(HOME, ".claude", "skills");
      fs.mkdirSync(folder, { recursive: true });
      for (const [name, target] of Object.entries(skills())) {
        if (!fs.existsSync(target)) continue;
        const link = join(folder, name);
        const current = fs.lstatSync(link, { throwIfNoEntry: false });
        if (current?.isSymbolicLink() && fs.readlinkSync(link) === target) continue;
        if (current) {
          const aside = join(ROOT, "skills-before-link");
          fs.mkdirSync(aside, { recursive: true });
          fs.renameSync(link, join(aside, `${name}-${Date.now()}`));
        }
        fs.symlinkSync(target, link);
      }
    },
  };

  /**
   * The repositories this sign-in can't open yet. Invitations to them waiting for this person are accepted first: an ask that has been
   * allowed arrives as one.
   */
  /** The settings the deployed studio shares with a studio on a Mac (the key links are signed with, Slack's and Storyblok's tokens), asked for once with the GitHub sign-in. */
  async function shared(ui, token) {
    while (!readSettings().STUDIO_LINK_KEY) {
      try {
        const response = await fetch(`https://${LIVE}/skill/app`, { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(15_000) });
        if (!response.ok) throw new Error(`the studio answered ${response.status}`);
        writeSettings(await response.json());
        return;
      } catch (error) {
        await ui.show();
        ui.set("github", { state: "failed", detail: `Couldn't fetch the studio's settings (${firstLine(error)}). Check you're online, then try again.`, action: { id: "github-settings", label: "Try again" } });
        await ui.wait("github-settings");
        ui.set("github", { state: "doing", detail: "Fetching the studio's settings" });
      }
    }
  }

  async function cannotOpen(token) {
    const wanted = [CONTENT_REPO, CONVENTIONS_REPO, WEBSITE_REPO];
    const invitations = await github("/user/repository_invitations", token)
      .then((response) => (response.ok ? response.json() : []))
      .catch(() => []);
    for (const invitation of invitations) {
      if (wanted.includes(invitation.repository?.full_name)) {
        await fetch(`https://api.github.com/user/repository_invitations/${invitation.id}`, {
          method: "PATCH",
          headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "user-agent": "Studio" },
          signal: AbortSignal.timeout(15_000),
        }).catch(() => {});
      }
    }
    const missing = [];
    for (const repo of wanted) {
      const response = await github(`/repos/${repo}`, token).catch(() => null);
      if (!response?.ok) missing.push(repo);
    }
    return missing;
  }

  async function signIn(ui) {
    if (!GITHUB_CLIENT_ID) {
      ui.set("github", { state: "failed", detail: "This copy of Studio can't sign in to GitHub yet: it has no GitHub app." });
      return new Promise(() => {});
    }
    // One button: it gets a code, copies it and opens GitHub, where the code is pasted.
    ui.set("github", { state: "you", action: { id: "github-start", label: "Sign in with GitHub" } });
    await ui.wait("github-start");
    for (;;) {
      ui.set("github", { state: "doing", detail: "Asking GitHub" });
      try {
        const code = await githubForm("/login/device/code", { client_id: GITHUB_CLIENT_ID, scope: "repo" });
        if (!code.device_code) throw new Error(code.error_description || "GitHub didn't give a code.");
        clipboard.writeText(code.user_code);
        void shell.openExternal(code.verification_uri);
        ui.set("github", {
          state: "you",
          detail: "Paste this code on GitHub (it's copied). Studio carries on by itself once you have.",
          code: code.user_code,
          action: { id: "github-open", label: "Open GitHub again" },
        });
        let interval = (code.interval || 5) * 1000;
        const until = Date.now() + (code.expires_in || 900) * 1000;
        // The button works every time it's pressed, until a later step waits for one of its own.
        const listen = () =>
          ui.wait("github-open").then(() => {
            clipboard.writeText(code.user_code);
            void shell.openExternal(code.verification_uri);
            listen();
          });
        listen();
        while (Date.now() < until) {
          await pause(interval);
          const answer = await githubForm("/login/oauth/access_token", {
            client_id: GITHUB_CLIENT_ID,
            device_code: code.device_code,
            grant_type: "urn:ietf:params:oauth:grant-type:device_code",
          }).catch(() => ({ error: "authorization_pending" }));
          if (answer.access_token) {
            note(answer.expires_in ? `GitHub gave a sign-in that runs out in ${answer.expires_in}s${answer.refresh_token ? " (with a refresh token)" : ""}` : "GitHub gave a sign-in with no expiry");
            saveAnswer(answer);
            return answer.access_token;
          }
          if (answer.error === "slow_down") interval += 5000;
          else if (answer.error === "access_denied") throw new Error("The sign-in was cancelled on GitHub.");
          else if (answer.error && answer.error !== "authorization_pending") throw new Error(answer.error_description || answer.error);
        }
        throw new Error("The code ran out before it was used.");
      } catch (error) {
        ui.set("github", { state: "failed", detail: firstLine(error), action: { id: "github-retry", label: "Get a new code" } });
        await ui.wait("github-retry");
      }
    }
  }

  /**
   * Runs every step. Returns what the studio's environment needs from them. The page is only shown if a step needs it; on a Mac that has
   * everything, this is a few quick checks.
   */
  async function setUp(win, env) {
    const ui = page(win);
    let token = null;
    try {
      // The settings that are the same for everyone, and the Mac's network name (for links a phone opens).
      const settings = readSettings();
      const fixed = { STUDIO_CONTENT_REPO: CONTENT_REPO, VERCEL_PROJECT_PRODUCTION_URL: LIVE };
      if (!settings.NEXT_PUBLIC_LOCAL_HOSTNAME) {
        const name = await run(env, "/usr/sbin/scutil", ["--get", "LocalHostName"]).catch(() => "");
        if (name) fixed.NEXT_PUBLIC_LOCAL_HOSTNAME = `${name}.local`;
      }
      writeSettings(Object.fromEntries(Object.entries(fixed).filter(([key]) => !settings[key])));

      // A step's state is kept even before the page is shown, so steps done by then show as done.
      for (const { id } of STEPS) {
        ui.set(id, { state: "doing" });
        const detail = await steps[id](ui, { ...env, ...githubEnv(token) }, (given) => (token = given));
        ui.set(id, { state: "done", detail: typeof detail === "string" ? detail : undefined });
      }
      if (ui.shown) await pause(600);
      return githubEnv(token);
    } finally {
      ui.close();
    }
  }

  /** Settings' Conventions and Website rows: a folder's commit, and Update, which pulls only what changed and never over the person's edits. */
  const commitOf = (env, folder) => run(env, "git", ["rev-parse", "--short", "HEAD"], { cwd: join(WORKSPACE, folder) }).catch(() => null);
  async function updateFolder(env, folder, { install = false } = {}) {
    const cwd = join(WORKSPACE, folder);
    const git = (...args) => run(env, "git", args, { cwd });
    try {
      const changed = (await git("status", "--porcelain", "--untracked-files=no")).split("\n").filter(Boolean).map((line) => line.slice(3));
      if (changed.length) {
        return { status: "failed", message: `You've changed ${changed.slice(0, 3).join(", ")}${changed.length > 3 ? "…" : ""} in ${folder}. Push or undo that first.` };
      }
      await git("fetch", "--quiet", "origin", "main").catch((error) => {
        throw new Error(/authentication|denied|credentials|40[13]/i.test(String(error?.message ?? error)) ? "GitHub didn't accept the sign-in. Quit and reopen the app to sign in again." : "Couldn't reach GitHub. Check you're online, then try again.");
      });
      if (await git("merge-base", "--is-ancestor", "FETCH_HEAD", "HEAD").then(() => true, () => false)) {
        return { status: "current", commit: await git("rev-parse", "--short", "HEAD") };
      }
      const was = await git("rev-parse", "HEAD");
      await git("merge", "--quiet", "--ff-only", "FETCH_HEAD").catch(() => {
        throw new Error(`${folder} here has commits that aren't on GitHub. Push them first.`);
      });
      // The website's packages, when its lockfile moved: prototypes import from it and run on its node_modules.
      if (install && (await git("diff", "--name-only", was, "HEAD")).split("\n").includes("pnpm-lock.yaml")) {
        await run({ ...env, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" }, "pnpm", ["install", "--frozen-lockfile"], { cwd });
      }
      return { status: "updated", commit: await git("rev-parse", "--short", "HEAD") };
    } catch (error) {
      return { status: "failed", message: firstLine(error) };
    }
  }
  const conventions = (env) => commitOf(env, "team-conventions");
  const updateConventions = (env) => updateFolder(env, "team-conventions");
  const website = (env) => commitOf(env, "every-website-main");
  const updateWebsite = (env) => updateFolder(env, "every-website-main", { install: true });

  return { tools, setUp, githubEnv, readToken, renewIfNeeded, forgetToken, conventions, updateConventions, website, updateWebsite, readSettings, writeSettings };
}

module.exports = { makeSetup };
