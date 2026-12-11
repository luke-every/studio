import "server-only";

import { chromeHere, launch, protocol } from "./shot";

/**
 * Finds where each element of a running prototype is drawn, including the ones nothing draws until something is pressed (a modal, a tab, a menu). A browser of its own
 * opens each page, notes every element the page draws (each carries where its code is written, as `data-studio-loc`), then presses what can be pressed, one control at a
 * time, and notes what each press added; a press that opens something is gone into further, so a modal's own tabs are found too. What it keeps for each element is the way
 * to it: the page, and the presses (as a kept state's steps are, see `state-replay.ts`) that bring it to the screen. Cleanup replays that in the prototype it shows.
 *
 * Presses that only move to another page are left (the pages are all opened); a press is made as a person makes it (the whole sequence of pointer events).
 */
export type Step = { click: string; words?: string };
export type Recipe = { route: string; steps: Step[] };

const MOST_MS = 150_000;
const DEPTH = 3;
const PER_STATE = 40;
const STATES = 30;

/** Put in each page before it is read: what the explorer needs, once. */
const HELP = `(() => {
  if (window.__cx) return;
  const wait = (ms) => new Promise((done) => setTimeout(done, ms));
  const settle = (quiet = 350, most = 2500) => new Promise((done) => {
    let t, over = false;
    const finish = () => { if (over) return; over = true; o.disconnect(); done(); };
    const o = new MutationObserver(() => { clearTimeout(t); t = setTimeout(finish, quiet); });
    o.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    t = setTimeout(finish, quiet); setTimeout(finish, most);
  });
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (!r.width || !r.height) return false;
    const s = getComputedStyle(el);
    return s.visibility !== "hidden" && s.display !== "none" && !el.closest("[inert]");
  };
  const locs = () => [...new Set([...document.querySelectorAll("[data-studio-loc]")].filter(visible).map((e) => e.getAttribute("data-studio-loc")))];
  const path = (el) => {
    const parts = [];
    for (let node = el; node && node !== document.body && node !== document.documentElement; node = node.parentElement) {
      if (node.id && document.querySelectorAll("#" + CSS.escape(node.id)).length === 1) { parts.unshift("#" + CSS.escape(node.id)); return parts.join(" > "); }
      const same = [...(node.parentElement ? node.parentElement.children : [])].filter((s) => s.tagName === node.tagName);
      const tag = node.tagName.toLowerCase();
      parts.unshift(same.length > 1 ? tag + ":nth-of-type(" + (same.indexOf(node) + 1) + ")" : tag);
    }
    return ["body", ...parts].join(" > ");
  };
  const words = (el) => (el.getAttribute("aria-label") || el.textContent || "").replace(/\\s+/g, " ").trim().slice(0, 40);
  const press = (el) => {
    const r = el.getBoundingClientRect();
    const init = { bubbles: true, cancelable: true, composed: true, view: window, button: 0, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
    const P = (type, buttons) => new PointerEvent(type, { ...init, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true });
    const M = (type, buttons) => new MouseEvent(type, { ...init, buttons });
    el.dispatchEvent(P("pointerdown", 1)); el.dispatchEvent(M("mousedown", 1));
    if (el.focus) el.focus({ preventScroll: true });
    el.dispatchEvent(P("pointerup", 0)); el.dispatchEvent(M("mouseup", 0)); el.dispatchEvent(M("click", 0));
  };
  const find = (step) => {
    try { const one = document.querySelector(step.click); if (one) return one; } catch {}
    if (!step.words) return null;
    return [...document.querySelectorAll("button, a[href], summary, label, [role=button], [role=tab], [role=menuitem], [role=option], [role=switch]")].find((e) => words(e) === step.words) || null;
  };
  const replay = async (steps) => {
    await settle(600, 5000);
    for (const step of steps) {
      let el = null;
      for (let i = 0; i < 20 && !el; i++) { el = find(step); if (!el) await wait(150); }
      if (!el) return false;
      const watching = settle();
      press(el);
      await watching;
    }
    return true;
  };
  const CONTROLS = "button, summary, label, [role=button], [role=tab], [role=menuitem], [role=option], [role=switch], [role=checkbox], [role=radio], [aria-haspopup], [aria-expanded], a[href^='#']";
  const controls = () => {
    const seen = new Set();
    const list = [];
    for (const el of document.querySelectorAll(CONTROLS)) {
      if (!visible(el) || el.disabled || (el.type === "submit") || (el.type === "file")) continue;
      const mark = (el.closest("[data-studio-loc]") ? el.closest("[data-studio-loc]").getAttribute("data-studio-loc") : "") + "|" + words(el);
      if (seen.has(mark)) continue;
      seen.add(mark);
      list.push({ click: path(el), words: words(el) });
    }
    return list;
  };
  const tap = async (step) => {
    const el = find(step);
    if (!el) return null;
    const before = location.pathname + location.search;
    const watching = settle(400, 2500);
    press(el);
    await watching;
    return { locs: locs(), moved: location.pathname + location.search !== before };
  };
  window.__cx = { settle, locs, controls, replay, tap };
})()`;

/** Every route's elements, and the presses that bring each one to the screen. Empty when there is no browser here. */
export async function explore(origin: string, routes: string[], width: number): Promise<Record<string, Recipe>> {
  const chrome = chromeHere();
  if (!chrome) throw new Error("No Chrome on this machine to look through the prototype with.");
  const browser = await launch(chrome);
  const began = Date.now();
  const found: Record<string, Recipe> = {};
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
    await to("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: width < 700 });
    const evaluate = async <T>(expression: string) => ((await to<{ result: { value: T } }>("Runtime.evaluate", { expression: `${HELP};${expression}`, awaitPromise: true, returnByValue: true })).result?.value ?? null) as T | null;
    const open = async (route: string) => {
      const loaded = new Promise<void>((resolve) => {
        listen((message) => {
          if (message.sessionId === sessionId && message.method === "Page.loadEventFired") resolve();
        });
        setTimeout(resolve, 30_000);
      });
      await to("Page.navigate", { url: `${origin}${route}` });
      await loaded;
      await evaluate(`window.__cx.settle(700, 6000)`);
    };
    const over = () => Date.now() - began > MOST_MS;
    const note = (locs: string[], recipe: Recipe) => {
      for (const loc of locs) if (!(loc in found) || found[loc].steps.length > recipe.steps.length) found[loc] = recipe;
    };

    for (const route of routes) {
      if (over()) break;
      await open(route);
      const base = (await evaluate<string[]>(`window.__cx.locs()`)) ?? [];
      note(base, { route, steps: [] });
      // Each state: the steps that reach it, and what is drawn in it. Its controls are pressed one by one; what a press adds is noted, and gone into if it adds anything.
      const states: { steps: Step[]; known: Set<string>; depth: number }[] = [{ steps: [], known: new Set(base), depth: 0 }];
      for (let at = 0; at < states.length && at < STATES && !over(); at++) {
        const state = states[at];
        if (at > 0) {
          await open(route);
          if (!(await evaluate<boolean>(`window.__cx.replay(${JSON.stringify(state.steps)})`))) continue;
        }
        const controls = ((await evaluate<Step[]>(`window.__cx.controls()`)) ?? []).slice(0, PER_STATE);
        for (const control of controls) {
          if (over()) break;
          const result = await evaluate<{ locs: string[]; moved: boolean } | null>(`window.__cx.tap(${JSON.stringify(control)})`);
          if (!result) continue;
          const added = result.locs.filter((loc) => !state.known.has(loc));
          if (result.moved || added.length) {
            if (!result.moved) {
              const steps = [...state.steps, control];
              note(added, { route, steps });
              if (state.depth + 1 < DEPTH) states.push({ steps, known: new Set(result.locs), depth: state.depth + 1 });
            }
            // What was pressed changed the page: it is put back as it was before the next press.
            await open(route);
            if (!(await evaluate<boolean>(`window.__cx.replay(${JSON.stringify(state.steps)})`))) break;
          }
        }
      }
    }
    socket.close();
    return found;
  } finally {
    await browser.done();
  }
}
