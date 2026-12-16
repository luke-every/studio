/**
 * The studio's local helper. It does the two things a web page can't: run `claude` in a prototype's folder (the terminal
 * panel), and start a new prototype (the New prototype dialog, which runs the /newprototype script).
 *
 * The terminal: one shell per prototype, in its folder, running `claude`.
 * Local only. It listens on 127.0.0.1 and takes a connection only from the studio's own page, so a deployed
 * studio (or any other site) can never reach it. A session outlives the panel: closing it, reloading or moving to
 * another prototype leaves the shell running, and the next connection gets the recent screen back.
 *
 *   node scripts/terminal-server.mjs        (scripts/com.luke.prototype-studio-terminal.plist runs it on login)
 */
import { execFileSync, spawn as run } from "node:child_process";
import { appendFileSync, chmodSync, copyFileSync, cpSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, watch, writeFileSync } from "node:fs";
import { randomUUID } from "node:crypto";
import { createServer } from "node:http";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, join, normalize, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

import { spawn } from "node-pty";
import { WebSocketServer } from "ws";

import { CONVENTIONS, DESIGN_QA, PRODUCTION, PROTOTYPES } from "../src/lib/paths.mjs";
import { STUDIO_PORT as DEFAULT_STUDIO_PORT, TERMINAL_PORT as DEFAULT_TERMINAL_PORT } from "../src/lib/ports.mjs";
import { extractSection, snapshotSection } from "./extract-section.mjs";
import { forkNested } from "./fork-nested.mjs";
import { madeRecord, renderMade } from "./render-fork.mjs";
import { addVariant, exposeText } from "./made-edits.mjs";
import { ensureTagging, ensureNoBrowserZoom } from "./tag-source.mjs";

const PORT = Number(process.env.TERMINAL_PORT ?? DEFAULT_TERMINAL_PORT);
const STUDIO_PORT = Number(process.env.STUDIO_PORT ?? DEFAULT_STUDIO_PORT);
const ALLOWED_ORIGINS = new Set([`http://localhost:${STUDIO_PORT}`, `http://127.0.0.1:${STUDIO_PORT}`]);
const ALLOWED_HOSTS = new Set([`localhost:${PORT}`, `127.0.0.1:${PORT}`]);
const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ROOT = PROTOTYPES;
const QA_ROOT = DESIGN_QA;
const QA_PREFIX = "qa-";
const SCAFFOLD = join(homedir(), ".claude", "skills", "newprototype", "scaffold.sh");
const ADD_PAGE = join(homedir(), ".claude", "skills", "newprototype", "add-page.mjs");
const KITS = join(CONVENTIONS, "starter", "optional-stubs");
/** How much of the screen a reconnecting panel gets back. */
const KEEP = 200_000;

// npm doesn't run node-pty's install script, which is what makes its macOS helper executable. Without that, no shell can start.
const prebuilds = join(dirname(createRequire(import.meta.url).resolve("node-pty/package.json")), "prebuilds");
for (const target of existsSync(prebuilds) ? readdirSync(prebuilds) : []) {
  try {
    chmodSync(join(prebuilds, target, "spawn-helper"), 0o755);
  } catch {}
}

// What a shell or a script started here is given. A Claude Code session that started this helper (a login item has none) leaves
// its own CLAUDE_* variables in it: the session id, a messaging socket and CLAUDE_CODE_CHILD_SESSION, which makes every `claude`
// opened in the panel think it is that session's child (and stops it saving its transcript). What you set in ~/.zshrc is
// exported again by the shell itself.
// What a terminal, a push or a dev server starts with. Not the studio's own `NODE_ENV` and Next variables, which this process inherits when the studio starts it: a prototype's `next build` run
// with `NODE_ENV=development` fails on `/_global-error`. Nor its `PORT` (the studio's): a prototype's server given it fails to start, as that port is taken.
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|NEXT_|__NEXT|NODE_ENV$|PORT$)/i.test(name)));

// What the studio selected in the prototype reaches Claude through two hooks (scripts/studio-hook.mjs), which only the sessions
// started here load, with `claude --settings`: as a prompt is sent, the hook asks this helper what is selected and Claude
// Code adds it to the prompt; as Claude finishes, the hook says so. The token keeps anything but those hooks from calling them.
const HOOK_TOKEN = process.env.STUDIO_HOOK_TOKEN ?? randomUUID();
const hook = (kind, matcher) => ({ ...(matcher ? { matcher } : {}), hooks: [{ type: "command", command: `"${process.execPath}" "${join(dirname(fileURLToPath(import.meta.url)), "studio-hook.mjs")}" ${kind}`, timeout: 5 }] });
// Around each edit Claude makes to a file, the studio is told what it is about to change, so it can point at it on the page.
const EDITS = "Edit|MultiEdit|Write";
const SETTINGS = JSON.stringify({ hooks: { UserPromptSubmit: [hook("prompt")], Stop: [hook("stop")], PreToolUse: [hook("edit", EDITS)], PostToolUse: [hook("edited", EDITS)] } });
/** A Claude that is working keeps its screen moving (a spinner); this long without a change and it is taken to have stopped (an interrupt runs no hook). */
const QUIET = 5000;

/** A session outlives its panel, so a prototype's Claude carries on while someone looks elsewhere; this long with no panel open and it is let go, so a shell and a Claude are not kept for every prototype ever opened. */
const IDLE = 30 * 60_000;

/** slug -> { pty, tail, sockets, selection, delivered, working, quiet, idle }. */
const sessions = new Map();

/** Tells the panels of a session something that isn't the shell's output: sent as `\0` and JSON. */
const tell = (session, message) => {
  for (const socket of session.sockets) socket.send(`\0${JSON.stringify(message)}`);
};
/** Called whenever a panel leaves (and when a session starts): after IDLE with none open and Claude not at work, the session ends. */
function watchIdle(session) {
  clearTimeout(session.idle);
  if (session.sockets.size) return;
  session.idle = setTimeout(() => (session.sockets.size || session.working ? watchIdle(session) : session.pty.kill()), IDLE);
}
function working(session, on) {
  clearTimeout(session.quiet);
  if (on) session.quiet = setTimeout(() => working(session, false), QUIET);
  if (session.working === on) return;
  session.working = on;
  tell(session, { working: on });
}

/**
 * What the studio points at while Claude changes a file. An edit takes a few milliseconds and the studio has to ask the page where the element is, so the
 * pointing is kept for at least this long after it starts (a new edit replaces it), or it would be gone before it could be drawn.
 */
const POINT_HOLD = 1500;
function point(session, editing) {
  clearTimeout(session.unpoint);
  session.pointedAt = Date.now();
  tell(session, { editing });
}
function unpoint(session) {
  clearTimeout(session.unpoint);
  session.unpoint = setTimeout(() => tell(session, { editing: null }), Math.max(0, POINT_HOLD - (Date.now() - (session.pointedAt ?? 0))));
}

const folderOf = (slug) => (slug.startsWith(QA_PREFIX) ? join(QA_ROOT, slug.slice(QA_PREFIX.length)) : join(ROOT, slug));

/** Told to each session once: the studio shows the person where Claude is changing the page, and only the Edit and Write tools say so (see `scripts/studio-hook.mjs`); a file rewritten through Bash is not seen. */
const EDIT_TOOLS = "Change the prototype's code with your Edit or Write tools, not through Bash (sed, python, cat > file): the studio highlights what you are changing on the page as you edit, and can only do it for those tools.";

/**
 * What a session is told about the prototype's Notion brief (`notion` in `.studio/new.json`, or the one linked from the docs menu): with no summary yet, to read the
 * whole page and write the summary; with one, the summary only, and the page only when asked. Null when no page is linked.
 */
function briefFor(slug) {
  const folder = folderOf(slug);
  let link = "";
  try {
    link = String(JSON.parse(readFileSync(join(folder, ".studio", "new.json"), "utf8")).notion ?? "");
  } catch {}
  if (!notionAddress(link)) return null;
  let summary = "";
  try {
    summary = readFileSync(join(folder, ".studio", "summary.md"), "utf8").trim();
  } catch {}
  if (summary) {
    return `This prototype's brief is in Notion (${link}). What is known of it, as written from it on the first run:\n\n${summary.slice(0, 4000)}\n\nWork from this. Read the Notion page again only if the user asks you to check the brief; then rewrite .studio/summary.md from it.`;
  }
  return `This prototype's brief is in Notion: ${link}. Before anything else, read all of it with the Notion tools, so you know the project without being told. Then write a summary of it, two to four sentences on what is being made and for whom, to .studio/summary.md (plain text, no heading). It is also the prototype's description, shown to people it is shared with, so write it for them. Don't ask what the project is.`;
}

function sessionFor(slug, cols, rows) {
  const live = sessions.get(slug);
  if (live) return live;
  // Interactive and login, like a Terminal window, so ~/.zshrc runs: that is where `claude` gets onto the PATH and where nvm
  // is loaded. Quitting claude leaves a shell, not a dead panel.
  // A first prompt left in the folder (a pull that put someone's changes aside) is what this session starts with, once.
  const firstFile = join(folderOf(slug), ".studio", "first-prompt.txt");
  let first = "";
  try {
    first = readFileSync(firstFile, "utf8").trim();
    rmSync(firstFile, { force: true });
  } catch {}
  const pty = spawn(process.env.SHELL || "/bin/zsh", ["-ilc", `claude --settings "$STUDIO_SETTINGS"${first ? ' "$STUDIO_FIRST"' : ""}; exec $SHELL -l`], {
    name: "xterm-256color",
    cols,
    rows,
    cwd: folderOf(slug),
    env: { ...env, TERM: "xterm-256color", COLORTERM: "truecolor", STUDIO_SLUG: slug, STUDIO_HOOK_TOKEN: HOOK_TOKEN, STUDIO_HELPER: `127.0.0.1:${PORT}`, STUDIO_SETTINGS: SETTINGS, STUDIO_FIRST: first },
  });
  const session = { pty, tail: "", sockets: new Set(), selection: null, delivered: false, briefed: false, working: false, quiet: undefined, idle: undefined };
  pty.onData((data) => {
    session.tail = (session.tail + data).slice(-KEEP);
    for (const socket of session.sockets) socket.send(data);
    // Still moving: still working.
    if (session.working) working(session, true);
  });
  pty.onExit(() => {
    clearTimeout(session.quiet);
    clearTimeout(session.idle);
    for (const socket of session.sockets) socket.send("\r\n\x1b[2mThe session ended. Close the panel and open it again to start a new one.\x1b[0m\r\n");
    sessions.delete(slug);
  });
  sessions.set(slug, session);
  watchIdle(session);
  return session;
}

/** What a new prototype can start from: the templates in team-conventions, then the bare starter. */
function templates() {
  const dir = join(CONVENTIONS, "templates");
  const names = existsSync(dir) ? readdirSync(dir, { withFileTypes: true }).filter((entry) => entry.isDirectory() && SLUG.test(entry.name)).map((entry) => entry.name) : [];
  const preferred = existsSync(join(dir, ".default")) ? readFileSync(join(dir, ".default"), "utf8").trim() : "";
  // The first sentence of the README's first paragraph says what it is.
  const about = (name) => {
    try {
      const line = readFileSync(join(dir, name, "README.md"), "utf8").split("\n").find((text) => text.trim() && !text.startsWith("#")) ?? "";
      return line.trim().split(/(?<=\.)\s/)[0];
    } catch {
      return "";
    }
  };
  // Which part of the site it is from (template.json's "area"): the account, or else the public website (acquisition).
  const area = (name) => {
    try {
      return JSON.parse(readFileSync(join(dir, name, "template.json"), "utf8")).area === "account" ? "account" : "acquisition";
    } catch {
      return "acquisition";
    }
  };
  return {
    // Blank suits both.
    templates: [
      ...names.map((name) => ({ name, about: about(name), area: area(name) })),
      { name: "blank", about: "The starter page: a heading, a few tags and a button.", area: "any" },
    ],
    default: names.includes(preferred) ? preferred : "blank",
  };
}

const slugify = (name) =>
  name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 48)
    .replace(/-+$/, "");

/** The request to make a prototype, or null if it isn't a sensible one. Nothing from it ever reaches a shell as text. */
function checkNew(params) {
  const name = (params.get("name") ?? "").trim();
  const template = params.get("template") ?? "";
  const team = params.get("team") ?? "";
  const base = slugify(name);
  // A project is a folder with nothing in it yet but a canvas: no template, no install.
  const project = params.get("kind") === "project";
  // A page added to a prototype that is already running: the template's page becomes a route of its own in it.
  if (params.get("kind") === "page") {
    const slug = params.get("slug") ?? "";
    // Said to the page instead of refused, so it can tell the person what is wrong.
    if (!SLUG.test(slug) || !existsSync(join(ROOT, slug, "package.json"))) return { page: true, problem: `${slug || "That prototype"} isn't a prototype here, so a page can't be added to it.` };
    if (!templates().templates.some((item) => item.name === template && item.name !== "blank")) return { page: true, problem: `There is no template called ${template || "that"}.` };
    return { page: true, slug, template };
  }
  // A template added to a project that has none: the folder is already there, holding only the studio's note.
  if (params.get("kind") === "template") {
    const slug = params.get("slug") ?? "";
    const note = SLUG.test(slug) ? join(ROOT, slug, ".studio", "new.json") : "";
    let made;
    try {
      made = note ? JSON.parse(readFileSync(note, "utf8")) : null;
    } catch {
      made = null;
    }
    if (!made?.blank || !templates().templates.some((item) => item.name === template)) return null;
    return { name: made.name ?? slug, template, team: made.team ?? "", base: slug, existing: slug };
  }
  if (!name || name.length > 80 || /[\u0000-\u001f]/.test(name) || !base || base.startsWith(QA_PREFIX)) return null;
  if ((!project && !templates().templates.some((item) => item.name === template)) || (team && !SLUG.test(team))) return null;
  // The page with the brief, if one was given: a Notion address, checked here again whatever the browser said.
  const notion = (params.get("notion") ?? "").trim();
  if (notion && (project || !notionAddress(notion))) return null;
  return { name, template, team, base, project, notion };
}

/** Whether this is an https address on one of Notion's own hosts. */
function notionAddress(text) {
  try {
    const url = new URL(text);
    return url.protocol === "https:" && ["notion.so", "notion.site", "notion.com"].some((host) => url.hostname === host || url.hostname.endsWith(`.${host}`));
  } catch {
    return false;
  }
}

// The script wants the licensed fonts in the starter. If this machine's copy has lost some, take them from a prototype that has them.
function restoreFonts() {
  const into = join(CONVENTIONS, "starter", "public", "fonts");
  const wanted = [["ABCDiatype-Regular.woff2"], ["ABCDiatype-Medium.woff2"], ["ABCDiatype-Bold.woff2"], ["ABCMarist-Book.woff2"], ["ABCMarist-BookItalic.woff2", "Marist-Book-Italic.woff2"]];
  const homes = existsSync(ROOT) ? readdirSync(ROOT, { withFileTypes: true }).filter((entry) => entry.isDirectory()).map((entry) => join(ROOT, entry.name, "public", "fonts")) : [];
  for (const names of wanted) {
    if (names.some((name) => existsSync(join(into, name)))) continue;
    for (const home of homes) {
      const found = names.find((name) => existsSync(join(home, name)));
      if (!found) continue;
      mkdirSync(into, { recursive: true });
      copyFileSync(join(home, found), join(into, names[0]));
      break;
    }
  }
}

/**
 * Runs the /newprototype script for a new folder in ~/Library/Studio/workspace/prototypes, telling the dialog which step it is on (read off
 * what is on disk, not guessed) and, at the end, the folder's name. The studio's name and team for it are kept in
 * `.studio/new.json`. Closing the dialog doesn't stop it: the prototype just turns up.
 */
/** Stops what is listening on the port its dev log names and starts the project's server again, detached, on the same log. */
function restartDevServer(dir, log) {
  const port = /http:\/\/localhost:(\d+)/.exec(existsSync(log) ? readFileSync(log, "utf8") : "")?.[1];
  if (port) {
    try {
      for (const pid of execFileSync("lsof", ["-ti", `tcp:${port}`, "-sTCP:LISTEN"], { encoding: "utf8" }).split("\n").filter(Boolean)) process.kill(Number(pid));
    } catch {}
  }
  run(process.env.SHELL || "/bin/zsh", ["-ilc", `cd "$TARGET" && if command -v pnpm >/dev/null 2>&1; then exec pnpm dev; else exec npx -y pnpm@10.33.2 dev; fi >"$LOG" 2>&1 </dev/null`], {
    env: { ...env, TARGET: dir, LOG: log },
    detached: true,
    stdio: "ignore",
  }).unref();
}

async function createPrototype(ws, { name, template, team, base, project, existing, notion }) {
  const say = (message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  let slug = base;
  if (!existing) for (let n = 2; existsSync(join(ROOT, slug)); n++) slug = `${base}-${n}`;
  const dir = join(ROOT, slug);
  if (project) {
    // Instant: the folder and the studio's note about it. Dropping a template on its canvas fills it in later.
    try {
      mkdirSync(join(dir, ".studio"), { recursive: true });
      writeFileSync(join(dir, ".studio", "new.json"), JSON.stringify({ name, team: team || undefined, blank: true }, null, 2));
    } catch {
      return say({ error: "Couldn't make the prototype's folder." });
    }
    return say({ done: { slug } });
  }
  const log = join(process.env.TMPDIR || "/tmp", `${slug}-dev.log`);
  try {
    restoreFonts();
  } catch {}

  // The script wants an empty folder: the studio's note is set aside while it runs, and put back whatever happens.
  const aside = existing ? join(process.env.TMPDIR || "/tmp", `${slug}-studio-aside`) : "";
  if (existing) {
    rmSync(aside, { recursive: true, force: true });
    cpSync(join(dir, ".studio"), aside, { recursive: true });
    rmSync(join(dir, ".studio"), { recursive: true, force: true });
  }

  // Interactive and login, like the terminal, so pnpm, gh and nvm are on the PATH.
  const child = run(process.env.SHELL || "/bin/zsh", ["-ilc", 'exec bash "$SCAFFOLD" "$TEMPLATE" --dir "$TARGET"'], {
    env: { ...env, SCAFFOLD, TEMPLATE: template, TARGET: dir, PROTOTYPES_DIR: ROOT },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let output = "";
  // The script says which stage it is at in lines of its own (`STEP: install`), which the dialog ticks off in its list.
  let step = "";
  child.stdout.on("data", (data) => {
    output += data;
    // From everything so far, since a line can arrive in two pieces.
    const next = [...output.matchAll(/^STEP: ([a-z]+)$/gm)].pop()?.[1];
    if (next && next !== step) say({ step: (step = next) });
  });
  child.stderr.on("data", (data) => (output += data));

  child.on("close", (code) => {
    if (existing) {
      mkdirSync(join(dir, ".studio"), { recursive: true });
      cpSync(aside, join(dir, ".studio"), { recursive: true });
      rmSync(aside, { recursive: true, force: true });
    }
    const lines = output.split("\n").map((line) => line.trim());
    const found = (prefix) => lines.find((line) => line.startsWith(prefix))?.slice(prefix.length).trim();
    const fonts = found("FONTS MISSING");
    if (code !== 0 || fonts) {
      const reason = fonts
        ? `Fonts are missing. Add the .woff2 files to ~/Library/Studio/workspace/team-conventions/starter/public/fonts and try again.`
        : (found("ERROR:") ?? "The setup stopped before it finished.");
      return say({ error: reason });
    }
    // The scaffold has already started the project's server, and a server reads its config once: tag the project now and, if that changed it, restart the server,
    // so the canvas never has to ask for it by hand.
    try {
      if (existsSync(join(dir, "next.config.ts")) && ensureTagging(dir) !== "present") restartDevServer(dir, log);
      ensureNoBrowserZoom(dir);
    } catch {}
    try {
      mkdirSync(join(dir, ".studio"), { recursive: true });
      // It is a prototype now: no longer only a canvas.
      writeFileSync(join(dir, ".studio", "new.json"), JSON.stringify({ name, team: team || undefined, notion: notion || undefined, template: template && template !== "blank" ? template : undefined }, null, 2));
    } catch {}
    say({ done: { slug } });
  });
}

/** Adds a template's page to a prototype in ~/Library/Studio/workspace/prototypes as a route of its own (add-page.mjs), and says when it is there: `{ done: { route } }`. */
function addPage(ws, { slug, template }) {
  const say = (message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  const child = run(process.execPath, [ADD_PAGE, template, "--dir", join(ROOT, slug)], { env, stdio: ["ignore", "pipe", "pipe"] });
  let output = "";
  child.stdout.on("data", (data) => (output += data));
  child.stderr.on("data", (data) => (output += data));
  child.on("error", () => say({ error: "Couldn't add the page." }));
  child.on("close", (code) => {
    const lines = output.split("\n").map((line) => line.trim());
    const route = lines.find((line) => line.startsWith("ROUTE:"))?.slice(6).trim();
    if (code !== 0 || !route) return say({ error: lines.find((line) => line.startsWith("ERROR:"))?.slice(6).trim() ?? "The page couldn't be added." });
    say({ done: { slug, route } });
  });
}

/** Where a component's own file is, from what the stage's list says: the website's clone (`production:<path>`) or one of the templates' kits (`kit:<kit>:<path>`). Null outside them. */
function sourceFile(spec) {
  const [where, ...rest] = String(spec).split(":");
  const [root, path] = where === "production" ? [PRODUCTION, rest.join(":")] : where === "kit" ? [join(KITS, rest[0] ?? ""), rest.slice(1).join(":")] : [null, ""];
  if (!root || !path) return null;
  const file = normalize(join(root, path));
  return file.startsWith(root + sep) && existsSync(file) ? file : null;
}

const commitOf = (repo) => {
  try {
    return execFileSync("git", ["-C", repo, "rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  } catch {
    return "";
  }
};

/** The preview a copy is drawn by: `/studio-stage?id=<component>&props=<json>`, the component alone, as wide as the frame it is in. */
const STAGE_PAGE = `"use client";

import { Component as ReactComponent, Fragment, Suspense, createElement, lazy, useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { useSearchParams } from "next/navigation";

import { elementTypes, forks } from "@/lib/studio-forks";
import { own } from "@/lib/studio-own";

// One of the project's own components drawn alone (?own=Name, the component playground): found by name in what the studio wrote to studio-own.ts, and loaded when asked for.
const ownCache = new Map<string, ComponentType<Record<string, unknown>>>();
function ownComponent(name: string) {
  let one = ownCache.get(name);
  const load = Object.prototype.hasOwnProperty.call(own, name) ? own[name] : undefined;
  if (!one && load) {
    one = lazy(() => load().then((mod) => ({ default: (mod[name] ?? mod.default) as ComponentType<Record<string, unknown>> })));
    ownCache.set(name, one);
  }
  return one;
}

// What a copy is drawn with was captured as plain data (the studio's capture-props.ts): a function is {"$fn":true}, a date {"$date"}, and markup (children)
// a description, {"$el", props, children}, which is built again here from the components named in elementTypes.
function revive(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(revive);
  if (value && typeof value === "object") {
    const object = value as Record<string, unknown>;
    if (object.$fn === true) return () => {};
    // What a server component's markup left behind in an older capture (a lazy element's _init and _store): it is not markup, so it draws nothing.
    if ("_init" in object && "_store" in object) return null;
    if (typeof object.$date === "string") return new Date(object.$date);
    if (typeof object.$el === "string") {
      const named = object.$el;
      const type = named === "Fragment" ? Fragment : (elementTypes[named] ?? (/^[a-z]/.test(named) ? named : null));
      if (!type) return null;
      const inside = object.children === undefined ? [] : ([] as unknown[]).concat(revive(object.children));
      return createElement(type as never, revive(object.props) as never, ...(inside as ReactNode[]));
    }
    return Object.fromEntries(Object.entries(object).map(([key, one]) => [key, revive(one)]));
  }
  return value;
}

// A copy that can't be drawn alone (it needs something its parent gave it, such as a context) says so, and does not take the page down with it.
class Boundary extends ReactComponent<{ children: ReactNode; quiet?: boolean }, { problem: string | null }> {
  state = { problem: null as string | null };
  static getDerivedStateFromError(error: unknown) {
    return { problem: error instanceof Error ? error.message : "It stopped." };
  }
  componentDidCatch(error: unknown) {
    if (this.props.quiet) return;
    window.parent.postMessage({ type: "studio:stage-error", message: error instanceof Error ? error.message : "It stopped." }, "*");
  }
  render() {
    if (!this.state.problem) return this.props.children;
    // The page held out of sight, which is only looked in, never shown: its own trouble is not the component's.
    if (this.props.quiet) return null;
    return (
      <p style={{ padding: 24, font: "14px system-ui" }}>
        This component can&apos;t be drawn on its own yet.
        <br />
        <span style={{ opacity: 0.6 }}>{this.state.problem}</span>
      </p>
    );
  }
}

// Written by the studio (Fork on a component): the copies this project has made, drawn alone. It says how big the copy is (the canvas asks, and
// is told again when it changes), so the layer on the canvas is as big as the copy.
function useReportSize(box: React.RefObject<HTMLDivElement | null>) {
  useEffect(() => {
    const node = box.current;
    if (!node) return undefined;
    let last = "";
    const report = () => {
      const rect = node.getBoundingClientRect();
      let right = rect.right;
      let bottom = rect.bottom;
      for (const inner of Array.from(node.querySelectorAll("*"))) {
        // What is in the page held out of sight (see FromPage) is not the component, though it has a size.
        if (inner.closest("[data-stage-hidden]")) continue;
        const inside = inner.getBoundingClientRect();
        if (inside.width && inside.height) {
          right = Math.max(right, inside.right);
          bottom = Math.max(bottom, inside.bottom);
        }
      }
      // Where the component is drawn on the page, wherever it is: inside the box, fixed to the window (a bar, a sheet), or put on the body by a portal (a modal). Its own size above is
      // measured from the box, which a fixed or portalled component is not in; this is the rectangle that holds all of it, for something that shows it (a thumbnail) to crop to.
      const parts: Element[] = [node, ...Array.from(node.querySelectorAll("*"))].filter((one) => !one.closest("[data-stage-hidden]"));
      for (const top of Array.from(document.body.children)) {
        if (top.contains(node) || /^(SCRIPT|STYLE|NEXT-ROUTE-ANNOUNCER|NEXTJS-PORTAL)$/.test(top.tagName)) continue;
        parts.push(top, ...Array.from(top.querySelectorAll("*")));
      }
      let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
      for (const part of parts) {
        const at = part.getBoundingClientRect();
        if (!at.width || !at.height) continue;
        x0 = Math.min(x0, at.left);
        y0 = Math.min(y0, at.top);
        x1 = Math.max(x1, at.right);
        y1 = Math.max(y1, at.bottom);
      }
      const clip = x1 > x0 && y1 > y0 ? { left: Math.floor(x0), top: Math.floor(y0), width: Math.min(Math.ceil(x1 - x0), 4000), height: Math.min(Math.ceil(y1 - y0), 4000) } : undefined;
      const width = Math.min(Math.ceil(right - rect.left), 4000) || clip?.width || 0;
      const height = Math.min(Math.ceil(bottom - rect.top), 4000) || clip?.height || 0;
      const key = width + "x" + height + (clip ? ":" + clip.left + "," + clip.top + "," + clip.width + "," + clip.height : "");
      if (!width || !height || key === last) return;
      last = key;
      window.parent.postMessage({ type: "studio:stage-size", width, height, clip }, "*");
    };
    const ask = (event: MessageEvent) => {
      if ((event.data as { type?: string } | null)?.type !== "studio:stage-size:ask") return;
      last = "";
      report();
    };
    // A size given to the copy from the canvas (its width or height in the properties): put on the copy's own outermost element. The same size twice is one.
    let given = "";
    const fit = (event: MessageEvent) => {
      const data = event.data as { type?: string; width?: unknown; height?: unknown } | null;
      if (data?.type !== "studio:stage-fit") return;
      const wide = Number(data.width) > 0 ? Math.min(Number(data.width), 4000) : 0;
      const tall = Number(data.height) > 0 ? Math.min(Number(data.height), 4000) : 0;
      if (given === wide + "x" + tall) return;
      given = wide + "x" + tall;
      const root = node.firstElementChild as HTMLElement | null;
      if (!root) return;
      root.style.width = wide ? wide + "px" : "";
      root.style.height = tall ? tall + "px" : "";
      root.style.maxWidth = wide ? "none" : "";
      root.style.boxSizing = wide || tall ? "border-box" : "";
      last = "";
      report();
    };
    report();
    window.addEventListener("message", ask);
    window.addEventListener("message", fit);
    const watch = new ResizeObserver(report);
    watch.observe(node);
    // Something put on the body (a modal's portal) or moved into place by the reveal does not change the box, so it is looked for again as the body changes, but only for a while after
    // it first draws, and not for each change of a page that is always moving: a moment after the last.
    let pending = 0;
    const again = () => {
      window.clearTimeout(pending);
      pending = window.setTimeout(report, 200);
    };
    const body = new MutationObserver(again);
    body.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
    const settle = window.setInterval(report, 500);
    const stop = window.setTimeout(() => {
      window.clearInterval(settle);
      window.clearTimeout(pending);
      body.disconnect();
    }, 15000);
    return () => {
      window.removeEventListener("message", ask);
      window.removeEventListener("message", fit);
      watch.disconnect();
      body.disconnect();
      window.clearTimeout(pending);
      window.clearInterval(settle);
      window.clearTimeout(stop);
    };
  }, [box]);
}

// A component that is given data by its page (what it could not be made up for): the page is mounted out of sight, the component is found in it, and what it was given there is what it
// is drawn with, alone. One the page does not draw is drawn with the placeholders the playground sent (the seed). What the studio then changes is sent as a message and laid over it.
type FiberNode = { type?: unknown; memoizedProps?: Record<string, unknown>; child?: FiberNode | null; sibling?: FiberNode | null };
const fiberName = (type: unknown) => {
  const named = type as { displayName?: string; name?: string; render?: { name?: string }; type?: { name?: string } } | null;
  return named?.displayName || named?.name || named?.render?.name || named?.type?.name || "";
};
// Which fiber is the component: the very function or object the studio's list points at (a built site has no names to go by, and one export may go by two), else its name.
type Fiber = FiberNode & { alternate?: Fiber | null; elementType?: unknown; return?: Fiber | null };
function isComponent(at: Fiber, name: string, target: unknown) {
  const type = at.type as { type?: unknown; render?: unknown } | string | null | undefined;
  if (!type || typeof type === "string") return false;
  if (target && (type === target || type.type === target || type.render === target || (type.type as { render?: unknown } | undefined)?.render === target)) return true;
  return fiberName(type) === name;
}
// Where a component is written is the one thing a built site keeps of it: each element in the project's own files is marked with its file and line (a pushed version is built with
// the marks on). So the component is the nearest one above an element written in its file, when neither the function nor the name can be matched.
function findByFile(roots: (Fiber | null | undefined)[], file: string) {
  const stack: Fiber[] = roots.filter((one): one is Fiber => !!one);
  const seen = new Set<Fiber>();
  while (stack.length) {
    const at = stack.pop() as Fiber;
    if (seen.has(at)) continue;
    seen.add(at);
    if (at.sibling) stack.push(at.sibling as Fiber);
    if (at.child) stack.push(at.child as Fiber);
    const mark = typeof at.type === "string" ? (at.memoizedProps?.["data-studio-loc"] as unknown) : undefined;
    if (typeof mark !== "string" || !mark.startsWith(file + ":")) continue;
    for (let up = at.return; up; up = up.return) if (typeof up.type === "function" || (up.type && typeof up.type === "object")) return up.memoizedProps ?? null;
  }
  return null;
}
function findProps(roots: (Fiber | null | undefined)[], name: string, target: unknown) {
  const seen = new Set<Fiber>();
  const stack: Fiber[] = roots.filter((one): one is Fiber => !!one);
  while (stack.length) {
    const at = stack.pop() as Fiber;
    if (seen.has(at)) continue;
    seen.add(at);
    if (at.sibling) stack.push(at.sibling as Fiber);
    if (at.child) stack.push(at.child as Fiber);
    if (isComponent(at, name, target) && at.memoizedProps) return at.memoizedProps;
  }
  return null;
}
const loadPage = () => import("@/app/page");
// How long the page is looked in for the component once its code is here, before it is drawn with placeholders; and how long it is looked in at all, since it may draw the component later.
const GIVE_UP_MS = 6000;
const STOP_LOOKING_MS = 30000;
function FromPage({ name, file, seed, over }: { name: string; file: string; seed: Record<string, unknown>; over: Record<string, unknown> }) {
  const Page = useMemo(() => lazy(loadPage as never) as ComponentType, []);
  const hidden = useRef<HTMLDivElement>(null);
  const target = useRef<unknown>(null);
  const [given, setGiven] = useState<Record<string, unknown> | null>(null);
  const [gaveUp, setGaveUp] = useState(false);
  const [stopped, setStopped] = useState(false);
  // The page's code, and the component's, have arrived: the clock starts then, not while a dev server is still compiling them.
  const [arrived, setArrived] = useState(false);
  useEffect(() => {
    let stale = false;
    const load = Object.prototype.hasOwnProperty.call(own, name) ? own[name] : undefined;
    void Promise.all([loadPage().catch(() => null), load ? load().then((mod) => mod[name] ?? mod.default).catch(() => null) : null]).then(([, found]) => {
      if (stale) return;
      target.current = found;
      setArrived(true);
    });
    return () => {
      stale = true;
    };
  }, [name]);
  useEffect(() => {
    if (given || stopped || !arrived) return undefined;
    const started = Date.now();
    const look = () => {
      const node = hidden.current as unknown as Record<string, Fiber> | null;
      const key = node ? Object.keys(node).find((one) => one.startsWith("__reactFiber$")) : undefined;
      // React keeps two copies of the tree and the element points at whichever it first made: both are looked in.
      const root = node && key ? node[key] : null;
      const roots = [root?.child, root?.alternate?.child];
      const found = findProps(roots, name, target.current) ?? (file ? findByFile(roots, file) : null);
      if (found) setGiven(found);
      else if (Date.now() - started > STOP_LOOKING_MS) setStopped(true);
      else if (Date.now() - started > GIVE_UP_MS) setGaveUp(true);
    };
    const timer = window.setInterval(look, 250);
    return () => window.clearInterval(timer);
  }, [given, stopped, arrived, name, file]);
  useEffect(() => {
    if (!given) return;
    const simple: Record<string, string | number | boolean> = {};
    for (const [key, value] of Object.entries(given)) if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") simple[key] = value;
    window.parent.postMessage({ type: "studio:stage-props", name, props: simple }, "*");
  }, [given, name]);
  // Drawn with placeholders, it says so too: nothing was found to show in the fields, but it is drawn.
  useEffect(() => {
    if (gaveUp && !given) window.parent.postMessage({ type: "studio:stage-props", name, props: {} }, "*");
  }, [gaveUp, given, name]);
  const Own = ownComponent(name);
  if (!Own) return null;
  const shown = Object.fromEntries(Object.entries(given ?? seed).map(([key, value]) => [key, OPENERS.test(key) && typeof value === "boolean" ? true : value]));
  return (
    <>
      {given || gaveUp ? (
        // Own is looked up in ownCache, so it is the same component on every render, not a new one. Keyed, so that real props arriving after placeholders that failed start it afresh.
        <Boundary key={given ? "given" : "placeholders"}>
          {/* eslint-disable-next-line react-hooks/static-components */}
          <Own {...shown} {...over} />
        </Boundary>
      ) : null}
      {given || stopped ? null : (
        <div ref={hidden} data-stage-hidden aria-hidden style={{ position: "absolute", visibility: "hidden", pointerEvents: "none", height: 0, overflow: "hidden" }}>
          <Boundary quiet>
            <Suspense>
              <Page />
            </Suspense>
          </Boundary>
        </div>
      )}
    </>
  );
}

// A component that keeps itself out of sight until something happens (a bar that slides up after a scroll, a modal that fades in when it is opened) is drawn as it looks once shown, so
// it can be looked at: what is moved away by its own size is put back, and what is faded or hidden inside a fixed layer is made visible. A component that is open by a prop is drawn open.
const OPENERS = /^(open|isOpen|opened|isOpened|visible|isVisible|show|shown|showing|expanded|isExpanded)$/;
// Moved away by its own size, or (when it is set to ease between two places, which is what a hidden state does) by a good part of it. Only inside a fixed layer: a bar, a modal, a drawer.
const away = (value: string, size: number, eased: boolean) =>
  value
    .split(" ")
    .filter((part) => part && part !== "none")
    .some((part) => {
      const amount = Math.abs(parseFloat(part));
      if (part.endsWith("%")) return amount >= 99 || (eased && amount >= 25);
      return part.endsWith("px") && size > 0 && (amount >= size - 1 || (eased && amount >= 16));
    });
function revealHidden() {
  const fixedAbove = (from: Element) => {
    for (let at: Element | null = from; at && at !== document.documentElement; at = at.parentElement) if (getComputedStyle(at).position === "fixed") return true;
    return false;
  };
  for (const element of Array.from(document.body.querySelectorAll<HTMLElement>("*"))) {
    // Not what is in the page held out of sight, which is only looked in.
    if (element.closest("[data-stage-hidden]") || !fixedAbove(element)) continue;
    const style = getComputedStyle(element);
    const eased = style.transitionDuration.split(",").some((one) => parseFloat(one) > 0) && /transform|translate|all/.test(style.transitionProperty);
    const wide = element.offsetWidth;
    const tall = element.offsetHeight;
    const [across = "", down = ""] = style.translate && style.translate !== "none" ? style.translate.split(" ") : [];
    let changed = false;
    if ((across && away(across, wide, eased)) || (down && away(down, tall, eased))) {
      element.style.setProperty("translate", "none");
      changed = true;
    }
    if (style.transform !== "none") {
      const matrix = new DOMMatrixReadOnly(style.transform);
      const slide = (move: number, size: number) => Math.abs(move) > 4 && size > 0 && (Math.abs(move) >= size - 1 || (eased && Math.abs(move) >= 16));
      if (slide(matrix.m41, wide) || slide(matrix.m42, tall)) {
        element.style.setProperty("transform", "none");
        changed = true;
      }
    }
    if (style.opacity === "0" || style.visibility === "hidden") {
      element.style.setProperty(style.opacity === "0" ? "opacity" : "visibility", style.opacity === "0" ? "1" : "visible");
      changed = true;
    }
    if (changed) element.style.setProperty("transition", "none");
  }
}
function useReveal(on: boolean) {
  useEffect(() => {
    if (!on) return undefined;
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(revealHidden);
    };
    run();
    const watch = new MutationObserver(run);
    watch.observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "style"] });
    const timer = window.setInterval(run, 1000);
    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(timer);
      watch.disconnect();
    };
  }, [on]);
}

function Stage() {
  const box = useRef<HTMLDivElement>(null);
  useReveal(useSearchParams().get("reveal") === "1");
  useReportSize(box);
  // Words typed over inside an instance of a copy (the texts parameter): put on the elements that hold them once it has drawn.
  const typed = useSearchParams().get("texts") ?? "";
  useEffect(() => {
    if (!typed) return;
    try {
      for (const [selector, words] of Object.entries(JSON.parse(typed) as Record<string, string>)) {
        const element = document.querySelector(selector);
        if (element && typeof words === "string") element.textContent = words;
      }
    } catch {
      // Words that don't parse, or a selector that finds nothing, change nothing.
    }
  }, [typed]);
  const params = useSearchParams();
  const id = params.get("id") ?? "";
  const entry = forks[id];
  let over: Record<string, unknown> = {};
  let seed: Record<string, unknown> = {};
  try {
    over = JSON.parse(params.get("props") ?? "{}") as Record<string, unknown>;
    seed = JSON.parse(params.get("seed") ?? "{}") as Record<string, unknown>;
  } catch {
    // Props that don't parse change nothing.
  }
  // What the playground changes after it has loaded comes as a message, so the page is not drawn again for each change.
  const [sent, setSent] = useState<Record<string, unknown> | null>(null);
  useEffect(() => {
    const take = (event: MessageEvent) => {
      const data = event.data as { type?: string; props?: Record<string, unknown> } | null;
      if (data?.type === "studio:stage-set" && data.props && typeof data.props === "object") setSent(data.props);
    };
    window.addEventListener("message", take);
    return () => window.removeEventListener("message", take);
  }, []);
  if (sent) over = sent;
  const Own = params.get("own") ? ownComponent(params.get("own") ?? "") : undefined;
  const fromPage = params.get("page") === "1";
  if (Own) {
    return (
      <>
        <style>{"html,body{background:transparent!important;margin:0}"}</style>
        <div style={{ display: "flex", minHeight: "100vh", alignItems: "center", justifyContent: "center", boxSizing: "border-box", padding: 24 }}>
          <div data-stage ref={box} style={{ display: "block", maxWidth: "100%" }}>
            <Boundary>
              <Suspense>
                {/* Own is the cached component for its name, the same on every render. */}
                {/* eslint-disable-next-line react-hooks/static-components */}
                {fromPage ? <FromPage name={params.get("own") ?? ""} file={params.get("file") ?? ""} seed={seed} over={over} /> : <Own {...over} />}
              </Suspense>
            </Boundary>
          </div>
        </div>
      </>
    );
  }
  if (!entry) return <p style={{ padding: 24 }}>{id ? \`No copy of \${id} in this project.\` : "Choose a component."}</p>;
  const Component = entry.component;
  return (
    <>
      <style>{"html,body{background:transparent!important;margin:0}"}</style>
      <div data-stage ref={box} style={{ display: "block" }}>
        <Boundary>
          <Component {...(revive(entry.props) as Record<string, unknown>)} {...over} />
        </Boundary>
      </div>
    </>
  );
}

export default function Page() {
  return (
    <Suspense>
      <Stage />
    </Suspense>
  );
}
`;

/** Brings a project's stage page (written by the studio, for copies drawn alone) up to this one when it is older: a copy is then given the size set for it from the canvas. */
function refreshStage(dir) {
  const file = join(dir, "src", "app", "studio-stage", "page.tsx");
  if (!existsSync(file)) return;
  ensureOwn(dir);
  if (readFileSync(file, "utf8") !== STAGE_PAGE) writeFileSync(file, STAGE_PAGE);
}

/** The list of a project's own components the stage can draw alone is written by the studio when a component is opened; until then it is empty, so the stage's import always finds it. */
function ensureOwn(dir) {
  const file = join(dir, "src", "lib", "studio-own.ts");
  if (existsSync(file)) return;
  mkdirSync(join(dir, "src", "lib"), { recursive: true });
  writeFileSync(file, "export const own: Record<string, () => Promise<Record<string, unknown>>> = {};\n");
}

/** The registry and the preview a project draws its copies by, written from `.studio/forks.json`'s records. */
function writeRegistry(dir, records) {
  mkdirSync(join(dir, "src", "lib"), { recursive: true });
  mkdirSync(join(dir, "src", "app", "studio-stage"), { recursive: true });
  const all = Object.entries(records);
  writeFileSync(
    join(dir, "src", "lib", "studio-forks.ts"),
    `// Written by the studio from .studio/forks.json: the copies of components this project has made, and the props each starts with.\nimport type { ComponentType } from "react";\n\n${[...new Set(all.flatMap(([, one]) => one.imports))].join("\n")}\n${all.map(([key, one]) => `import { ${one.exportName} as F_${key.replace(/[^A-Za-z0-9]/g, "_")} } from "@/components/forks/${one.folder}/${one.file}";`).join("\n")}\n\nexport const elementTypes: Record<string, ComponentType<Record<string, unknown>>> = {${[...new Set(all.flatMap(([, one]) => one.elementTypes ?? []))].map((type) => `\n  ${JSON.stringify(type)}: T_${type} as unknown as ComponentType<Record<string, unknown>>,`).join("")}\n};\n\nexport const forks: Record<string, { component: ComponentType<Record<string, unknown>>; props: Record<string, unknown> }> = {\n${all.map(([key, one]) => `  ${JSON.stringify(key)}: { component: F_${key.replace(/[^A-Za-z0-9]/g, "_")} as unknown as ComponentType<Record<string, unknown>>, props: ${one.baseline} },`).join("\n")}\n};\n`,
  );
  ensureOwn(dir);
  writeFileSync(join(dir, "src", "app", "studio-stage", "page.tsx"), STAGE_PAGE);
}

/**
 * Deletes a component made on the canvas (its set was deleted, as Figma's deletes the component): its folder goes to the Trash, where it can be got back, its record
 * goes, and the registry is written without it. One that another component uses is not deleted: that one would break.
 */
function deleteMade(dir, id) {
  const record = madeRecord(dir, id);
  if (!record) return { error: "That isn't a component made on the canvas." };
  const recordFile = join(dir, ".studio", "forks.json");
  const records = JSON.parse(readFileSync(recordFile, "utf8"));
  const forks = join(dir, "src", "components", "forks");
  for (const [other, one] of Object.entries(records)) {
    if (other === id || !one.folder) continue;
    const file = join(forks, one.folder, `${one.file}.tsx`);
    if (existsSync(file) && readFileSync(file, "utf8").includes(`/forks/${record.folder}/`)) return { error: `${one.label} uses it. Detach it there first, then delete this.` };
  }
  const folder = join(forks, record.folder);
  if (Object.entries(records).some(([other, one]) => other !== id && one.folder === record.folder)) return { error: "Its folder holds another component too, so it wasn't deleted." };
  if (existsSync(folder)) {
    try {
      renameSync(folder, join(homedir(), ".Trash", `${record.folder}-${Date.now()}`));
    } catch {
      execFileSync("osascript", ["-e", 'on run argv\ntell application "Finder" to delete POSIX file (item 1 of argv)\nend run', folder]);
    }
  }
  delete records[id];
  writeFileSync(recordFile, JSON.stringify(records, null, 2));
  writeRegistry(dir, records);
  return { deleted: record.label };
}

/**
 * Makes a copy of a component in a project, as Fork on an instance does: its file (and the files it imports from beside itself) into
 * `src/components/forks/<Name>/`, with a line at the top saying what it is a copy of; a record of it in `.studio/forks.json`, which is what
 * says "based on" to whoever reads the work; and the preview the studio draws it by. The original is never touched.
 */
async function forkComponent(ws, { slug, id }) {
  const say = (message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  const dir = join(ROOT, slug);
  if (!existsSync(join(dir, "package.json"))) return say({ error: "Set the project up first: it has no app yet." });
  let entry;
  try {
    entry = JSON.parse(readFileSync(join(ROOT, "stage", "out", "components.json"), "utf8")).find((one) => one.id === id);
  } catch {
    return say({ error: "The components stage isn't built. Run npm run studio in the stage prototype's folder." });
  }
  const from = entry?.fork ? sourceFile(entry.fork.source) : null;
  if (!entry?.fork || !from) return say({ error: "That component can't be copied." });
  try {
    say({ step: "Copying" });
    const folder = entry.label.split(/[^A-Za-z0-9]+/).filter(Boolean).map((word) => word[0].toUpperCase() + word.slice(1)).join("") || "Component";
    const target = join(dir, "src", "components", "forks", folder);
    mkdirSync(target, { recursive: true });
    const source = entry.fork.source;
    const commit = commitOf(source.startsWith("kit:") ? CONVENTIONS : PRODUCTION);
    const done = new Set();
    // The file, and what it imports as `./name` from beside itself, so it still runs where it is put.
    const bring = (file, first) => {
      if (done.has(file)) return;
      done.add(file);
      let text = readFileSync(file, "utf8");
      if (first) text = `// A copy of ${entry.label} (${source}${commit ? `, at ${commit}` : ""}) for this project. The original is not touched: what is changed here is what is proposed.\n${text}`;
      writeFileSync(join(target, basename(file)), text);
      for (const [, name] of text.matchAll(/from\s+["']\.\/([\w.-]+)["']/g)) {
        const beside = [".tsx", ".ts", ""].map((end) => join(dirname(file), name + end)).find((one) => existsSync(one) && !one.endsWith(sep));
        if (beside && /\.(tsx?|css)$/.test(beside)) bring(beside, false);
      }
    };
    bring(from, true);
    // Other files it needs (what its starting props are made from), put where they are asked for, and never over something already there.
    for (const spec of entry.fork.extra ?? []) {
      const [origin, destination] = String(spec).split(">");
      const file = sourceFile(origin);
      const to = normalize(join(dir, destination ?? ""));
      if (file && destination && to.startsWith(dir + sep) && !existsSync(to)) {
        mkdirSync(dirname(to), { recursive: true });
        copyFileSync(file, to);
      }
    }
    // The record: what each copy is, what it is a copy of and when, and the starting props its preview is drawn with.
    const recordFile = join(dir, ".studio", "forks.json");
    mkdirSync(dirname(recordFile), { recursive: true });
    let records = {};
    try {
      records = JSON.parse(readFileSync(recordFile, "utf8"));
    } catch {
      records = {};
    }
    records[id] = { label: entry.label, folder, file: basename(from).replace(/\.tsx?$/, ""), exportName: entry.fork.exportName, baseline: entry.fork.baseline, imports: entry.fork.imports ?? [], from: { source, commit }, at: new Date().toISOString() };
    writeFileSync(recordFile, JSON.stringify(records, null, 2));
    writeRegistry(dir, records);
    // Each element of the copy is tagged with where it is written, so a change on the canvas is written to it. A project's server reads its config once: restart it after this.
    ensureTagging(dir);
    say({ done: { slug, id, label: entry.label } });
  } catch (error) {
    say({ error: `The copy couldn't be made: ${error instanceof Error ? error.message : "it stopped."}` });
  }
}

/**
 * Takes an element of a project's own code out into a component of its own (see `extract-section.mjs`), records it like any copy, and has the project draw it.
 * An element that needs what only the code around it has is not taken: it is said what it needs, which is for Claude.
 */
async function extractElement(ws, { slug, loc, name, exact, top, owners, markup }) {
  const say = (message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  const dir = join(ROOT, slug);
  if (!existsSync(join(dir, "package.json"))) return say({ error: "Set the project up first: it has no app yet." });
  try {
    say({ step: "Taking it out" });
    const recordFile = join(dir, ".studio", "forks.json");
    let records = {};
    try {
      records = JSON.parse(readFileSync(recordFile, "utf8"));
    } catch {
      records = {};
    }
    const commits = { project: commitOf(CONVENTIONS), production: commitOf(PRODUCTION) };
    let made;
    try {
      made = extractSection({ dir, loc, name, records, followed: exact, top, owners, commits });
    } catch (error) {
      made = { error: `It couldn't be taken out: ${error instanceof Error ? error.message : "it stopped."}` };
    }
    // Whatever stops it being taken as code (it uses values only the code around it has, it has no place in this project's code, its file has changed), what the page is drawing is
    // still there: it is taken as that. The reason it couldn't be code is only said if the snapshot can't be made either.
    if (markup && (made.error || made.level === "C")) {
      const snapshot = snapshotSection({ dir, loc, name, markup, records, commits });
      // Drawn on the canvas there is no code to take it from, so why the markup could not be written is the reason that matters.
      if (!snapshot.error || !loc) made = snapshot;
    }
    if (made.error) return say({ error: made.error });
    if (made.level === "C") return say({ error: `${made.reason} Ask Claude to make it stand on its own first.` });
    records[made.id] = made.record;
    mkdirSync(dirname(recordFile), { recursive: true });
    writeFileSync(recordFile, JSON.stringify(records, null, 2));
    writeRegistry(dir, records);
    ensureTagging(dir);
    say({ done: { slug, id: made.id, label: records[made.id].label, ...(made.snapshot ? { snapshot: true } : {}) } });
  } catch (error) {
    say({ error: `It couldn't be taken out: ${error instanceof Error ? error.message : "it stopped."}` });
  }
}

/**
 * Makes a fork the owner of a component it uses (see `fork-nested.mjs`): the copy goes into the fork's folder and the fork is pointed at it, so a change made inside it is
 * the fork's, and not a change to the original that the rest of the prototype uses.
 */
async function forkNestedFor(ws, { slug, id, name }) {
  const say = (message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  const dir = join(ROOT, slug);
  if (!existsSync(join(dir, "package.json"))) return say({ error: "Set the project up first: it has no app yet." });
  try {
    const recordFile = join(dir, ".studio", "forks.json");
    const records = JSON.parse(readFileSync(recordFile, "utf8"));
    if (!records[id]) return say({ error: "That fork isn't in this project's records." });
    const made = forkNested({ dir, record: records[id], name, commits: { project: commitOf(CONVENTIONS), production: commitOf(PRODUCTION) } });
    if (made.error) return say({ error: made.error });
    records[id] = made.record;
    writeFileSync(recordFile, JSON.stringify(records, null, 2));
    writeRegistry(dir, records);
    say({ done: { slug, id, label: name } });
  } catch (error) {
    say({ error: `It couldn't be copied: ${error instanceof Error ? error.message : "it stopped."}` });
  }
}

const PUSH = join(homedir(), ".claude", "skills", "push", "push.mjs");

/**
 * The notes for a push, drafted by Claude from the prototype's own session: a one-shot `claude -p` that continues the
 * folder's latest conversation as a fork (so the open session is never touched) and has no tools, only words. Settles with
 * empty notes when there is no conversation to read or Claude fails: the dialog then just has blank fields.
 */
function draftNotes(folder, abort) {
  const prompt =
    'Write the notes for saving this prototype as a new version in the studio, from what happened in this session. ' +
    'Reply with only a JSON object: {"title": string, "changes": string}. ' +
    'title: a short headline for this version, a handful of words ("Tighter results layout", not "Update"). ' +
    'changes: what is new or different, in two or three sentences or a few short lines, and where it is not obvious what it was trying to fix. ' +
    "Write only from what actually happened here; don't invent a rationale you weren't given, don't pad, never write \"various improvements\". " +
    'If nothing was changed in this session, return empty strings.';
  return new Promise((resolve) => {
    const child = run(process.env.SHELL || "/bin/zsh", ["-ilc", 'exec claude -p "$NOTES_PROMPT" --continue --fork-session --tools ""'], {
      cwd: folder,
      env: { ...env, NOTES_PROMPT: prompt },
      stdio: ["ignore", "pipe", "ignore"],
    });
    let output = "";
    child.stdout.on("data", (data) => output.length < 20000 && (output += data));
    const timer = setTimeout(() => child.kill(), 90_000);
    abort.addEventListener("abort", () => child.kill());
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const found = JSON.parse(output.slice(output.indexOf("{"), output.lastIndexOf("}") + 1));
        resolve({ title: String(found.title ?? "").trim().slice(0, 120), changes: String(found.changes ?? "").trim().slice(0, 2000) });
      } catch {
        resolve({ title: "", changes: "" });
      }
    });
  });
}

/**
 * Runs /push's script for a prototype's folder with the notes the dialog sends as its first message, telling the dialog
 * which step it is on (read off what the script prints) and, at the end, the version it became. Closing the dialog doesn't
 * stop it: the version just turns up.
 */
function pushPrototype(ws, slug) {
  const say = (message) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(message));
  };
  ws.once("message", (data) => {
    let asked;
    try {
      asked = JSON.parse(String(data));
    } catch {
      return ws.close();
    }
    const text = (key, max) => (typeof asked[key] === "string" ? asked[key].trim().slice(0, max) : "");
    const [name, team, version, title, changes] = [text("name", 80), text("team", 60), text("version", 16), text("title", 120), text("changes", 2000)];
    if (!name || (team && !SLUG.test(team)) || !/^v\d+\.\d+(\.\d+)?$/.test(version)) return say({ error: "That version number isn't one the studio can use. They look like v0.8." });
    if (!existsSync(PUSH)) return say({ error: "The /push skill isn't installed on this machine." });

    // Interactive and login, like the terminal, so pnpm and node are on the PATH. The notes are arguments, never shell text.
    const args = ["--dir", folderOf(slug), "--slug", slug, "--name", name, "--version", version, ...(team ? ["--team", team] : []), ...(title ? ["--title", title] : []), ...(changes ? ["--changes", changes] : [])];
    const child = run(process.env.SHELL || "/bin/zsh", ["-ilc", 'exec node "$@"', "push", PUSH, ...args], { env, stdio: ["ignore", "pipe", "pipe"] });
    let output = "";
    let errors = "";
    let step = "";
    const tell = (next) => {
      if (next !== step) say({ step: (step = next) });
    };
    // A Next app is built first (the script says so, and its `out/` folder turns up when the build is done); a folder of files goes straight up.
    const folder = folderOf(slug);
    tell(existsSync(join(folder, "package.json")) && !existsSync(join(folder, "index.html")) ? "Preparing" : "Uploading");
    child.stdout.on("data", (chunk) => {
      output += chunk;
      if (/Installing dependencies/.test(String(chunk))) tell("Getting everything ready");
      else if (/Checking the code/.test(String(chunk))) tell("Checking");
      else if (/Building for/.test(String(chunk))) tell("Building");
    });
    child.stderr.on("data", (chunk) => (errors += chunk));
    const later = setInterval(() => step === "Building" && existsSync(join(folder, "out", "index.html")) && tell("Uploading"), 500);
    child.on("close", (code) => {
      clearInterval(later);
      const pushed = /^Pushed (\S+) (v[\d.]+)/m.exec(output);
      // What lint and the type check left (see push.mjs), told after the push; nothing when clean.
      const left = /^Checks: (.+)$/m.exec(output)?.[1];
      if (code === 0 && pushed) return say({ done: { slug: pushed[1], version: pushed[2], ...(left && left !== "clean" ? { checks: left } : {}) } });
      const reason = errors.split("\n").map((line) => line.trim()).filter(Boolean).slice(-3).join(" ");
      say({ error: reason.slice(0, 400) || "The push stopped before it finished." });
    });
  });
}

// A plain GET is the studio asking whether this prototype can have a terminal: 204 if so, 404 if not. The button is shown on that.
// `/templates` is the same question for the New prototype button, and answers with what it can start from.
const server = createServer(async (request, response) => {
  const origin = request.headers.origin ?? "";
  const url = new URL(request.url ?? "/", "http://terminal");
  const ours = ALLOWED_ORIGINS.has(origin) && ALLOWED_HOSTS.has(request.headers.host ?? "");
  if (ours && url.pathname === "/templates") {
    response.writeHead(200, { "Access-Control-Allow-Origin": origin, "Content-Type": "application/json" }).end(JSON.stringify(templates()));
    return;
  }
  const slug = url.searchParams.get("slug") ?? "";
  // A component made on the canvas, read from its file to be drawn without its dev server (see render-fork.mjs). 404 for one that isn't made on the canvas.
  if (ours && url.pathname === "/made" && SLUG.test(slug) && existsSync(folderOf(slug))) {
    const id = url.searchParams.get("id") ?? "";
    if (!/^[a-z0-9-]+$/.test(id)) return void response.writeHead(400, { "Access-Control-Allow-Origin": origin }).end();
    const fontAt = (file) => `http://127.0.0.1:${PORT}/made/font?slug=${encodeURIComponent(slug)}&path=${encodeURIComponent(file)}`;
    try {
      // What an instance is given (a variant, words of its own): plain values only.
      let props = {};
      try {
        const given = JSON.parse(url.searchParams.get("props") || "{}");
        if (given && typeof given === "object" && !Array.isArray(given)) props = Object.fromEntries(Object.entries(given).filter(([key, value]) => /^\w{1,40}$/.test(key) && ["string", "number", "boolean"].includes(typeof value)));
      } catch {
        // Props that don't parse are none.
      }
      const made = await renderMade(folderOf(slug), id, fontAt, props);
      if (!made) return void response.writeHead(404, { "Access-Control-Allow-Origin": origin }).end();
      response.writeHead(200, { "Access-Control-Allow-Origin": origin, "Content-Type": "application/json", "Cache-Control": "no-store" }).end(JSON.stringify(made));
    } catch (error) {
      response.writeHead(422, { "Access-Control-Allow-Origin": origin, "Content-Type": "application/json" }).end(JSON.stringify({ error: error instanceof Error ? error.message : "It couldn't be read." }));
    }
    return;
  }
  // The prototype's own font files, for what is drawn from /made: only fonts, and only from inside its folder.
  if (ours && url.pathname === "/made/font" && SLUG.test(slug) && existsSync(folderOf(slug))) {
    const root = folderOf(slug);
    const file = normalize(join(root, url.searchParams.get("path") ?? ""));
    const type = { woff2: "font/woff2", woff: "font/woff", ttf: "font/ttf", otf: "font/otf" }[file.split(".").pop() ?? ""];
    if (!file.startsWith(root + sep) || !type || !existsSync(file)) return void response.writeHead(404, { "Access-Control-Allow-Origin": origin }).end();
    response.writeHead(200, { "Access-Control-Allow-Origin": origin, "Content-Type": type, "Cache-Control": "max-age=3600" }).end(readFileSync(file));
    return;
  }
  // Changes the canvas asks of a component made on it, by name (see made-edits.mjs): words of an instance made a prop, a variant added, the component deleted. Plain text, so no preflight.
  if (ours && request.method === "POST" && ["/made/expose", "/made/variant", "/made/delete"].includes(url.pathname) && SLUG.test(slug) && existsSync(folderOf(slug))) {
    let body = "";
    request.on("data", (chunk) => body.length < 8192 && (body += chunk));
    request.on("end", () => {
      let asked = {};
      try {
        asked = JSON.parse(body);
      } catch {
        // Nothing that parses is nothing asked.
      }
      const id = typeof asked.id === "string" && /^[a-z0-9-]+$/.test(asked.id) ? asked.id : "";
      let answer;
      try {
        if (!id) answer = { error: "Which component?" };
        else if (url.pathname === "/made/expose") answer = typeof asked.loc === "string" && typeof asked.words === "string" && asked.words.length < 2000 ? exposeText(folderOf(slug), id, asked.loc, asked.words) : { error: "Which words?" };
        else if (url.pathname === "/made/delete") answer = deleteMade(folderOf(slug), id);
        else answer = typeof asked.name === "string" ? addVariant(folderOf(slug), id, asked.name) : { error: "Name the variant." };
      } catch (error) {
        answer = { error: error instanceof Error ? error.message : "It couldn't be changed." };
      }
      response.writeHead(answer.error ? 422 : 200, { "Access-Control-Allow-Origin": origin, "Content-Type": "application/json" }).end(JSON.stringify(answer));
    });
    return;
  }
  // Which components made on the canvas have changed (their file, or the prototype's stylesheet: then every one), as they change, by whoever changed them.
  if (ours && url.pathname === "/made/watch" && SLUG.test(slug) && existsSync(folderOf(slug))) {
    const root = folderOf(slug);
    response.writeHead(200, { "Access-Control-Allow-Origin": origin, "Content-Type": "text/event-stream", "Cache-Control": "no-store", Connection: "keep-alive" });
    response.write(": open\n\n");
    const changed = new Set();
    let timer = null;
    const tell = (id) => {
      changed.add(id);
      clearTimeout(timer);
      timer = setTimeout(() => {
        response.write(`data: ${JSON.stringify([...changed])}\n\n`);
        changed.clear();
      }, 30);
    };
    const watchers = [];
    const forks = join(root, "src", "components", "forks");
    if (existsSync(forks)) {
      watchers.push(
        watch(forks, { recursive: true }, (_event, name) => {
          const folder = String(name ?? "").split(sep)[0];
          let records = {};
          try {
            records = JSON.parse(readFileSync(join(root, ".studio", "forks.json"), "utf8"));
          } catch {
            return;
          }
          // The component itself, and every one made on the canvas that uses it (it is drawn inside them).
          for (const [id, record] of Object.entries(records)) {
            if (!madeRecord(root, id)) continue;
            if (record.folder === folder) tell(id);
            else {
              try {
                if (readFileSync(join(forks, record.folder, `${record.file}.tsx`), "utf8").includes(`/forks/${folder}/`)) tell(id);
              } catch {
                // A component whose file is gone draws nothing to change.
              }
            }
          }
        }),
      );
    }
    const sheet = join(root, "src", "app", "globals.css");
    if (existsSync(sheet)) watchers.push(watch(sheet, () => tell("*")));
    const ping = setInterval(() => response.write(": ping\n\n"), 25000);
    request.on("close", () => {
      clearInterval(ping);
      clearTimeout(timer);
      for (const one of watchers) one.close();
    });
    return;
  }
  // The notes for a push, drafted by Claude: a few seconds to a minute, and abandoned if the dialog goes away.
  if (ours && url.pathname === "/draft" && SLUG.test(slug) && existsSync(folderOf(slug))) {
    const abort = new AbortController();
    response.on("close", () => abort.abort());
    void draftNotes(folderOf(slug), abort.signal).then((notes) => {
      if (!response.writableEnded) response.writeHead(200, { "Access-Control-Allow-Origin": origin, "Content-Type": "application/json" }).end(JSON.stringify(notes));
    });
    return;
  }
  // The studio says what is selected in the prototype (a line of words, or nothing to let it go). Plain text, so it is no preflighted request.
  if (ours && request.method === "POST" && url.pathname === "/selection" && SLUG.test(slug)) {
    let body = "";
    request.on("data", (chunk) => body.length < 4096 && (body += chunk));
    request.on("end", () => {
      const session = sessions.get(slug);
      const line = body.trim().slice(0, 1000);
      if (session) {
        session.selection = line || null;
        session.delivered = false;
      }
      response.writeHead(204, { "Access-Control-Allow-Origin": origin }).end();
    });
    return;
  }
  // The hooks of a session started here: what to add to a prompt, and that Claude has finished.
  if (request.method === "POST" && url.pathname.startsWith("/hook/") && request.headers["x-studio-hook"] === HOOK_TOKEN && SLUG.test(slug)) {
    const session = sessions.get(slug);
    if (session && url.pathname === "/hook/edit") {
      // What the edit is about (the hint is words and classes, never the code), kept small whatever is sent.
      let sent = "";
      request.on("data", (chunk) => void (sent.length < 16384 && (sent += chunk)));
      request.on("end", () => {
        try {
          const { file, verb, loc } = JSON.parse(sent);
          working(session, true);
          point(session, { file: String(file).split("/").pop(), verb: verb === "Writing" ? "Writing" : "Editing", ...(typeof loc === "string" && /^src\/[^"\s]{1,300}:\d+:\d+$/.test(loc) ? { loc } : {}) });
        } catch {}
        response.writeHead(200, { "Content-Type": "text/plain" }).end();
      });
      return;
    }
    let said = "";
    if (session && url.pathname === "/hook/prompt") {
      working(session, true);
      // Told once: Claude keeps it for the rest of the conversation. Choosing again, even the same element, tells it again.
      if (session.selection && !session.delivered) {
        session.delivered = true;
        said = `The user's current selection in the prototype preview (what "this" and "these" refer to): ${session.selection}`;
      }
      // The brief, once for each session: the whole page on the first run (and the summary written from it), the summary alone after that.
      if (!session.briefed) {
        session.briefed = true;
        const first = [briefFor(slug), EDIT_TOOLS].filter(Boolean).join("\n\n");
        said = said ? `${said}\n\n${first}` : first;
      }
    } else if (session && url.pathname === "/hook/stop") {
      working(session, false);
      unpoint(session);
    } else if (session && url.pathname === "/hook/edited") {
      unpoint(session);
    }
    response.writeHead(200, { "Content-Type": "text/plain" }).end(said);
    return;
  }
  // A GET to /sessions is the studio's Services list asking which prototypes have a Claude running.
  if (ours && request.method === "GET" && url.pathname === "/sessions") {
    response.writeHead(200, { "Content-Type": "application/json", "Access-Control-Allow-Origin": origin }).end(JSON.stringify([...sessions.keys()]));
    return;
  }
  // A POST to /stage has a project able to draw one of its own components alone (the playground asks before its first draw): the stage page and the registry it reads, which a project
  // that only extends components has never been given, since nothing was forked or made on its canvas.
  if (ours && request.method === "POST" && url.pathname === "/stage" && SLUG.test(slug) && existsSync(folderOf(slug))) {
    try {
      const dir = folderOf(slug);
      const recordFile = join(dir, ".studio", "forks.json");
      if (existsSync(join(dir, "src", "app", "studio-stage", "page.tsx")) && existsSync(join(dir, "src", "lib", "studio-forks.ts"))) refreshStage(dir);
      else writeRegistry(dir, existsSync(recordFile) ? JSON.parse(readFileSync(recordFile, "utf8")) : {});
      response.writeHead(204, { "Access-Control-Allow-Origin": origin }).end();
    } catch {
      response.writeHead(500, { "Access-Control-Allow-Origin": origin }).end();
    }
    return;
  }
  // A POST to /end stops a prototype's session: the panel's Stop button, and deleting the prototype.
  if (ours && request.method === "POST" && url.pathname === "/end" && SLUG.test(slug)) {
    sessions.get(slug)?.pty.kill();
    response.writeHead(204, { "Access-Control-Allow-Origin": origin }).end();
    return;
  }
  const ok = ours && SLUG.test(slug) && existsSync(folderOf(slug));
  // 200 where a session is running (a page that was reloaded picks it up again), 204 where the folder is there and none is.
  response.writeHead(ok ? (sessions.has(slug) ? 200 : 204) : 404, ok ? { "Access-Control-Allow-Origin": origin } : {}).end();
});
const wss = new WebSocketServer({ noServer: true });

server.on("upgrade", (request, socket, head) => {
  const refuse = () => socket.destroy();
  // The page that opened it must be the studio's own, and the address must be ours (a DNS-rebinding page would carry its own name).
  if (!ALLOWED_ORIGINS.has(request.headers.origin ?? "") || !ALLOWED_HOSTS.has(request.headers.host ?? "")) return refuse();
  const url = new URL(request.url ?? "/", `http://${request.headers.host}`);
  if (url.pathname === "/tag") {
    const slug = url.searchParams.get("slug") ?? "";
    if (!SLUG.test(slug)) return refuse();
    return wss.handleUpgrade(request, socket, head, (ws) => {
      const dir = join(ROOT, slug);
      let tagged = "skipped";
      try {
        if (existsSync(join(dir, "next.config.ts"))) tagged = ensureTagging(dir);
        // Opening a project's canvas also has its page hold back the browser's zoom (a file save, which its server takes up by itself).
        ensureNoBrowserZoom(dir);
        refreshStage(dir);
      } catch {
        tagged = "skipped";
      }
      ws.send(JSON.stringify({ done: { tagged } }));
      ws.close();
    });
  }
  if (url.pathname === "/forknested") {
    const [slug, id, name] = [url.searchParams.get("slug") ?? "", url.searchParams.get("id") ?? "", url.searchParams.get("name") ?? ""];
    if (!SLUG.test(slug) || !/^[a-z0-9-]+$/.test(id) || !/^[A-Z]\w*$/.test(name)) return refuse();
    return wss.handleUpgrade(request, socket, head, (ws) => void forkNestedFor(ws, { slug, id, name }));
  }
  if (url.pathname === "/extract") {
    const slug = url.searchParams.get("slug") ?? "";
    if (!SLUG.test(slug)) return refuse();
    // What it takes is sent as a message once the connection is open: the props of a component are more than an address holds.
    return wss.handleUpgrade(request, socket, head, (ws) => {
      ws.once("message", (data) => {
        let asked;
        try {
          asked = JSON.parse(String(data));
        } catch {
          return ws.close();
        }
        const loc = typeof asked.loc === "string" ? asked.loc : "";
        const name = typeof asked.name === "string" && /^[\w -]{0,40}$/.test(asked.name) ? asked.name : "";
        const top = asked.top && typeof asked.top.name === "string" && /^[A-Z]\w*$/.test(asked.top.name) ? { name: asked.top.name, props: asked.top.props, usedAt: typeof asked.top.usedAt === "string" ? asked.top.usedAt : undefined } : null;
        const owners = Array.isArray(asked.owners) ? asked.owners.filter((one) => one && typeof one.name === "string").slice(0, 8) : [];
        if (loc && !/^[\w./()[\]@-]+\.tsx:\d+:\d+$/.test(loc)) return ws.close();
        // What the page draws, as JSX: up to what is worth writing to a file.
        const markup = typeof asked.markup === "string" && asked.markup.length > 0 && asked.markup.length < 600_000 ? asked.markup : "";
        void extractElement(ws, { slug, loc, name, exact: asked.exact === true, top, owners, markup });
      });
    });
  }
  if (url.pathname === "/fork") {
    const [slug, id] = [url.searchParams.get("slug") ?? "", url.searchParams.get("id") ?? ""];
    if (!SLUG.test(slug) || !/^[a-z0-9-]+$/.test(id)) return refuse();
    return wss.handleUpgrade(request, socket, head, (ws) => void forkComponent(ws, { slug, id }));
  }
  if (url.pathname === "/push") {
    const slug = url.searchParams.get("slug") ?? "";
    if (!SLUG.test(slug) || !existsSync(folderOf(slug))) return refuse();
    return wss.handleUpgrade(request, socket, head, (ws) => pushPrototype(ws, slug));
  }
  if (url.pathname === "/new") {
    const wanted = checkNew(url.searchParams);
    if (!wanted) return refuse();
    return wss.handleUpgrade(request, socket, head, (ws) => void (wanted.problem ? ws.send(JSON.stringify({ error: wanted.problem })) : wanted.page ? addPage(ws, wanted) : createPrototype(ws, wanted)));
  }
  const slug = url.searchParams.get("slug") ?? "";
  if (!SLUG.test(slug) || !existsSync(folderOf(slug))) return refuse();
  const cols = Math.max(20, Number(url.searchParams.get("cols")) || 80);
  const rows = Math.max(5, Number(url.searchParams.get("rows")) || 24);
  wss.handleUpgrade(request, socket, head, (ws) => {
    const fresh = !sessions.has(slug);
    let session;
    try {
      session = sessionFor(slug, cols, rows);
    } catch (error) {
      ws.send(`\x1b[2mCouldn't start a shell: ${error instanceof Error ? error.message : error}\x1b[0m\r\n`);
      ws.close();
      return;
    }
    if (!fresh) {
      session.pty.resize(cols, rows);
      ws.send(session.tail);
    }
    session.sockets.add(ws);
    clearTimeout(session.idle);
    if (session.working) ws.send(`\0${JSON.stringify({ working: true })}`);
    ws.on("message", (message, binary) => {
      const text = message.toString();
      // A resize is the one thing that isn't typing: `\0{"cols":..,"rows":..}`.
      if (!binary && text.startsWith("\0")) {
        try {
          const size = JSON.parse(text.slice(1));
          if (Number.isInteger(size.cols) && Number.isInteger(size.rows) && size.cols > 0 && size.rows > 0) session.pty.resize(size.cols, size.rows);
        } catch {}
        return;
      }
      session.pty.write(text);
    });
    ws.on("close", () => (session.sockets.delete(ws), watchIdle(session)));
  });
});

server.listen(PORT, "127.0.0.1", () => console.log(`Terminal on 127.0.0.1:${PORT}, for the studio on :${STUDIO_PORT}`));
