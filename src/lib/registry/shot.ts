import "server-only";

import { spawn, type ChildProcess } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import type { Step } from "@/lib/state-replay";

/**
 * A picture of the running prototype, for an engineer's agent to match its own work against (the screenshot Figma hands over with each node): the page, or one element of
 * it found by where its markup is written (`data-studio-loc`), at a width, optionally after a kept state's steps are played. Made by a headless Chrome on this machine,
 * driven over its debugging socket: the page is the real one, in the real browser, so what is photographed is what runs. Only on a machine with a Chrome and the
 * prototype running; one picture at a time.
 */
const CHROMES = ["/Applications/Google Chrome.app/Contents/MacOS/Google Chrome", "/Applications/Chromium.app/Contents/MacOS/Chromium", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"];
export const chromeHere = () => CHROMES.find(existsSync) ?? null;

const pause = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** Plays steps in the page, as `replaySteps` does in the studio's own frames: the whole press, waiting for the element and for the page to settle after. */
const REPLAY = `(async (steps) => {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const settle = (quiet = 350, most = 3000) => new Promise((done) => {
    let changed = false, over = false, t;
    const finish = () => { if (over) return; over = true; o.disconnect(); done(changed); };
    const o = new MutationObserver(() => { changed = true; clearTimeout(t); t = setTimeout(finish, quiet); });
    t = setTimeout(finish, quiet); setTimeout(finish, most);
    o.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  });
  const press = (el) => {
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    const P = (type, buttons) => new PointerEvent(type, { ...init, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true });
    const M = (type, buttons) => new MouseEvent(type, { ...init, buttons });
    el.dispatchEvent(P("pointerdown", 1)); el.dispatchEvent(M("mousedown", 1));
    if (el.focus) el.focus({ preventScroll: true });
    el.dispatchEvent(P("pointerup", 0)); el.dispatchEvent(M("mouseup", 0)); el.dispatchEvent(M("click", 0));
  };
  await settle(600, 5000);
  for (const step of steps) {
    let el = null;
    for (let i = 0; i < 27 && !el; i++) { try { el = document.querySelector(step.click); } catch { return false; } if (!el) await wait(150); }
    if (!el) return false;
    for (let k = 0; k < 3; k++) {
      const now = document.querySelector(step.click);
      if (!now) break;
      const watching = settle();
      press(now);
      if (await watching) break;
      await wait(600);
    }
  }
  return true;
})`;

type Message = { id?: number; result?: unknown; error?: { message: string }; method?: string; sessionId?: string; params?: Record<string, unknown> };

/** A Chrome, started on a socket of its own with a profile of its own that is thrown away after. */
async function launch(chrome: string) {
  const profile = await mkdtemp(join(tmpdir(), "studio-shot-"));
  const child: ChildProcess = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--no-default-browser-check", "--hide-scrollbars", "--disable-gpu", "--mute-audio", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
  const address = await new Promise<string>((resolve, reject) => {
    let seen = "";
    const timer = setTimeout(() => (child.kill(), reject(new Error("Chrome didn't start."))), 15_000);
    child.stderr?.on("data", (chunk) => {
      seen += String(chunk);
      const found = /DevTools listening on (ws:\/\/\S+)/.exec(seen);
      if (found) {
        clearTimeout(timer);
        resolve(found[1]);
      }
    });
    child.on("exit", () => reject(new Error("Chrome stopped.")));
  });
  const done = async () => {
    child.kill();
    await rm(profile, { recursive: true, force: true }).catch(() => {});
  };
  return { address, done };
}

/** The little of the debugging protocol a picture needs. */
function protocol(socket: WebSocket) {
  let next = 0;
  const waiting = new Map<number, { resolve: (value: unknown) => void; reject: (error: Error) => void }>();
  const heard: ((message: Message) => void)[] = [];
  socket.addEventListener("message", (event) => {
    const message = JSON.parse(String(event.data)) as Message;
    const asked = message.id !== undefined ? waiting.get(message.id) : undefined;
    if (asked && message.id !== undefined) {
      waiting.delete(message.id);
      if (message.error) asked.reject(new Error(message.error.message));
      else asked.resolve(message.result);
    } else for (const listen of heard) listen(message);
  });
  // Chrome going away (or being let go of after too long) ends every question still waiting, so nothing waits for ever.
  const gone = () => {
    for (const asked of waiting.values()) asked.reject(new Error("Chrome stopped."));
    waiting.clear();
  };
  socket.addEventListener("close", gone);
  socket.addEventListener("error", gone);
  const send = <T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}, sessionId?: string) =>
    new Promise<T>((resolve, reject) => {
      const id = ++next;
      waiting.set(id, { resolve: resolve as (value: unknown) => void, reject });
      socket.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
    });
  return { send, listen: (fn: (message: Message) => void) => void heard.push(fn) };
}

export type Shot = { url: string; width: number; /** What to photograph: an element, by its `data-studio-loc`. The whole page when absent. */ loc?: string; /** Played before the picture is taken. */ steps?: Step[] };

const held = globalThis as { __shotQueue?: { queue: Promise<unknown> } };
const shots = (held.__shotQueue ??= { queue: Promise.resolve() });

/** One picture at a time: a Chrome each is plenty on a laptop that is also running the prototype. */
export function takeShot(shot: Shot): Promise<Buffer> {
  const run = shots.queue.then(() => photograph(shot));
  shots.queue = run.catch(() => {});
  return run;
}

async function photograph({ url, width, loc, steps }: Shot): Promise<Buffer> {
  const chrome = chromeHere();
  if (!chrome) throw new Error("No Chrome on this machine to take the picture with.");
  const browser = await launch(chrome);
  try {
    const socket = new WebSocket(browser.address);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve());
      socket.addEventListener("error", () => reject(new Error("Couldn't reach Chrome.")));
    });
    const { send, listen } = protocol(socket);
    const { targetId } = await send<{ targetId: string }>("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
    const to = <T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}) => send<T>(method, params, sessionId);

    await to("Page.enable");
    // A phone-sized width is a phone to the page: touch, and the mobile viewport.
    await to("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 2, mobile: width < 700 });
    const loaded = new Promise<void>((resolve) => {
      listen((message) => {
        if (message.sessionId === sessionId && message.method === "Page.loadEventFired") resolve();
      });
      setTimeout(resolve, 30_000);
    });
    await to("Page.navigate", { url });
    await loaded;

    const evaluate = async <T>(expression: string) => ((await to<{ result: { value: T }; exceptionDetails?: unknown }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true })).result?.value ?? null) as T | null;
    if (steps?.length) await evaluate(`${REPLAY}(${JSON.stringify(steps)})`);
    else await evaluate(`new Promise((done) => { let t = setTimeout(done, 900); const o = new MutationObserver(() => { clearTimeout(t); t = setTimeout(() => { o.disconnect(); done(); }, 600); }); o.observe(document, { subtree: true, childList: true, attributes: true }); setTimeout(() => { o.disconnect(); done(); }, 5000); })`);
    await pause(300);

    let clip: { x: number; y: number; width: number; height: number; scale: number };
    if (loc) {
      const box = await evaluate<{ x: number; y: number; width: number; height: number } | null>(
        `(() => { const el = document.querySelector('[data-studio-loc="${loc}"]'); if (!el) return null; const r = el.getBoundingClientRect(); return r.width && r.height ? { x: r.left + scrollX, y: r.top + scrollY, width: r.width, height: r.height } : null; })()`,
      );
      if (!box) throw new Error("That element isn't drawn on the page at this width.");
      clip = { ...box, scale: 1 };
    } else {
      const size = await evaluate<{ width: number; height: number }>(`({ width: document.documentElement.clientWidth, height: Math.max(document.documentElement.scrollHeight, document.body.scrollHeight) })`);
      clip = { x: 0, y: 0, width: size?.width ?? width, height: Math.min(size?.height ?? 900, 16_000), scale: 1 };
    }
    const { data } = await to<{ data: string }>("Page.captureScreenshot", { format: "png", captureBeyondViewport: true, clip });
    socket.close();
    return Buffer.from(data, "base64");
  } finally {
    await browser.done();
  }
}

/** In the framed page: whether anything is drawn yet (words or a picture), for a page that starts empty and fills in. */
const DRAWN = `(() => location.protocol !== "chrome-error:" && !document.querySelector("#__next_error__") && !document.querySelector("nextjs-portal")?.shadowRoot?.querySelector("[data-nextjs-dialog-overlay], [data-nextjs-dialog]") && document.readyState !== "loading" && !!document.body && (document.body.innerText.trim().length > 0 || document.images.length > 0))()`;
/** In the framed page: until nothing has changed for a moment, then until its pictures have loaded, each with a limit. */
const SETTLED = `new Promise((done) => {
  let t; const o = new MutationObserver(() => { clearTimeout(t); t = setTimeout(quiet, 800); });
  const quiet = () => { o.disconnect(); const left = [...document.images].filter((i) => !i.complete); if (!left.length) return done(true); let n = left.length; const one = () => --n <= 0 && done(true); left.forEach((i) => { i.addEventListener("load", one); i.addEventListener("error", one); }); setTimeout(() => done(true), 5000); };
  o.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  t = setTimeout(quiet, 800); setTimeout(quiet, 8000);
})`;

/**
 * A picture of a page as a tile shows it: in a frame (so the page knows it is embedded, and an in-page demo bar stays hidden), at a phone's size. It
 * waits in real time for the page to draw something and settle, not for a fixed time: a dev server compiling a page on its first visit, or a page
 * that goes on to another, takes seconds. Gives up after `most` if nothing is drawn by then: a picture of an empty page (or of one still being
 * compiled) is worse than none, which is asked for again. Once something is drawn, it waits for the page to settle and takes what is there.
 */
export function takeFramedShot(shot: { url: string; width: number; height: number; most?: number }): Promise<Buffer> {
  const run = shots.queue.then(() => photographFramed(shot));
  shots.queue = run.catch(() => {});
  return run;
}

async function photographFramed({ url, width, height, most = 20_000 }: { url: string; width: number; height: number; most?: number }): Promise<Buffer> {
  const chrome = chromeHere();
  if (!chrome) throw new Error("No Chrome on this machine to take the picture with.");
  const browser = await launch(chrome);
  let stopBail = () => {};
  try {
    const socket = new WebSocket(browser.address);
    await new Promise<void>((resolve, reject) => {
      socket.addEventListener("open", () => resolve());
      socket.addEventListener("error", () => reject(new Error("Couldn't reach Chrome.")));
    });
    // However long Chrome takes, the picture is let go of after a while: closing the socket ends what is waiting, and Chrome is ended below.
    const bail = setTimeout(() => socket.close(), most + 30_000);
    stopBail = () => clearTimeout(bail);
    const { send, listen } = protocol(socket);
    const { targetId } = await send<{ targetId: string }>("Target.createTarget", { url: "about:blank" });
    const { sessionId } = await send<{ sessionId: string }>("Target.attachToTarget", { targetId, flatten: true });
    const to = <T = Record<string, unknown>>(method: string, params: Record<string, unknown> = {}) => send<T>(method, params, sessionId);
    // The frame's page runs in a process of its own (another origin): it is reached through its own session, attached as it appears.
    let frame: string | null = null;
    listen((message) => {
      const info = message.params?.targetInfo as { type?: string } | undefined;
      if (message.method === "Target.attachedToTarget" && info?.type === "iframe") {
        frame = (message.params?.sessionId as string) ?? null;
        console.info("[thumbnail] frame attached", (info as { url?: string }).url);
      }
    });
    await to("Target.setAutoAttach", { autoAttach: true, waitForDebuggerOnStart: false, flatten: true });
    await to("Page.enable");
    await to("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 2, mobile: true });
    const host = `<!doctype html><body style="margin:0;background:#fff"><iframe src="${url.replace(/"/g, "&quot;")}" style="display:block;border:0;width:${width}px;height:${height}px"></iframe></body>`;
    await to("Page.navigate", { url: `data:text/html;charset=utf-8,${encodeURIComponent(host)}` });

    const inFrame = async <T>(expression: string) => {
      if (!frame) return null;
      try {
        return ((await send<{ result: { value: T } }>("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true }, frame)).result?.value ?? null) as T | null;
      } catch {
        // The frame's page went on to another while it was asked: ask again.
        return null;
      }
    };
    const until = Date.now() + most;
    let drawn = false;
    while (Date.now() < until && !(drawn = (await inFrame<boolean>(DRAWN)) === true)) await pause(400);
    console.info("[thumbnail] drawn:", drawn, "frame:", !!frame, "at:", await inFrame<string>("location.href"));
    if (!drawn) throw new Error("Nothing was drawn on the page in time.");
    await inFrame(SETTLED);
    await pause(300);

    const { data } = await to<{ data: string }>("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width, height, scale: 1 } });
    socket.close();
    return Buffer.from(data, "base64");
  } finally {
    stopBail();
    await browser.done();
  }
}
