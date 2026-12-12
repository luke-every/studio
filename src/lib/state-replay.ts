/**
 * A state of a screen is the screen plus the steps that reach it: load the page, press this, then this. A step names its element by the selector
 * `selectorFor` gave it as it was pressed, so replaying it in a fresh copy of the page gives the same state, from the page as it is now.
 */
export type Step = {
  click: string;
  /** The words on what was pressed (see `wordsOf`): the element is found by them only when its place in the page has nothing: words change with the copy and the language, the structure doesn't. */
  words?: string;
  /** How far down the page was when it was pressed: the replay scrolls there first, so the page behind a dialog is where it was and what is seen is what was seen. */
  scroll?: number;
};

const wait = (ms: number) => new Promise<void>((done) => setTimeout(done, ms));

/** What was pressed: the control around whatever was hit (the icon inside a button is not what a page listens to), or the element itself. */
export const pressedOf = (target: Element) => target.closest('button, a[href], summary, label, input, select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"], [tabindex]') ?? target;

const CONTROLS = 'button, a[href], summary, label, [role="button"], [role="tab"], [role="menuitem"], [role="option"], [role="switch"], [role="checkbox"], [role="radio"]';

/** The words on a control, or its label: what a person would call it. */
export const wordsOf = (control: Element) => (control.getAttribute("aria-label") || control.textContent || "").replace(/\s+/g, " ").trim().slice(0, 40);

/**
 * The element a step presses in this page: where it was in the page's structure first, since that doesn't change when the words do (an edit to the copy, another
 * language); the control with the words it had only when nothing is there (the markup moved). Null when it isn't there.
 */
export function findStep(doc: Document, step: Step): Element | null {
  try {
    const byPath = doc.querySelector(step.click);
    if (byPath) return byPath;
  } catch {
    // A path that can't be read is no path: the words are tried.
  }
  if (!step.words) return null;
  return [...doc.querySelectorAll(CONTROLS)].find((one) => wordsOf(one) === step.words) ?? null;
}

/** Waits until the page has stopped changing (a modal's transition is done), but never longer than `most`. Says whether it changed at all while it waited. */
export function settle(doc: Document, quiet = 350, most = 3000) {
  return new Promise<boolean>((done) => {
    let finished = false;
    let changed = false;
    let timer = 0;
    const finish = () => {
      if (finished) return;
      finished = true;
      observer.disconnect();
      clearTimeout(timer);
      clearTimeout(limit);
      done(changed);
    };
    const observer = new MutationObserver(() => {
      changed = true;
      clearTimeout(timer);
      timer = window.setTimeout(finish, quiet);
    });
    const limit = window.setTimeout(finish, most);
    timer = window.setTimeout(finish, quiet);
    observer.observe(doc, { subtree: true, childList: true, attributes: true, characterData: true });
  });
}

/** A press as a person makes it, the whole sequence: a menu opens on the pointer going down, a button on the click, and a page may listen for either. */
function press(element: Element) {
  const win = element.ownerDocument.defaultView;
  if (!win) return;
  const box = element.getBoundingClientRect();
  const init = { bubbles: true, cancelable: true, composed: true, view: win, button: 0, clientX: box.left + box.width / 2, clientY: box.top + box.height / 2 };
  const pointer = (type: string, buttons: number) => new win.PointerEvent(type, { ...init, buttons, pointerId: 1, pointerType: "mouse", isPrimary: true });
  const mouse = (type: string, buttons: number) => new win.MouseEvent(type, { ...init, buttons });
  element.dispatchEvent(pointer("pointerdown", 1));
  element.dispatchEvent(mouse("mousedown", 1));
  (element as HTMLElement).focus?.({ preventScroll: true });
  element.dispatchEvent(pointer("pointerup", 0));
  element.dispatchEvent(mouse("mouseup", 0));
  element.dispatchEvent(mouse("click", 0));
}

/** How many times a press that changed nothing is made again before it is taken to have done what it does. */
const PRESSES = 3;

/**
 * Plays the steps into a loaded page, one after another. The page is let to finish loading first (a press that lands before the framework has hooked up its handlers
 * does nothing), each element is waited for, and a press that changed nothing on the page is made again after a moment, so one that came too early isn't lost.
 * Stops where an element can't be found (the page has changed since), leaving the state as far as it got, and says whether it reached the end.
 */
export async function replaySteps(frame: HTMLIFrameElement, steps: Step[]) {
  // A screen on the canvas is inert, which a press from here doesn't care about; lifted anyway, so nothing depends on that.
  const inert = frame.inert;
  if (inert) frame.inert = false;
  try {
    return await playSteps(() => frame.contentDocument, steps);
  } finally {
    if (inert) frame.inert = true;
  }
}

/** The same, for whatever page `current` gives now: from the studio into a page it can see, or from inside a page on another address (see `comment-bridge.ts`). */
export async function playSteps(current: () => Document | null, steps: Step[]) {
  {
    const found = current();
    if (found) await settle(found, 600, 5000);
    for (const step of steps) {
      let target: Element | null = null;
      for (let tries = 0; tries < 27 && !target; tries++) {
        const doc = current();
        target = doc ? findStep(doc, step) : null;
        if (!target) await wait(150);
      }
      if (!target) {
        console.warn("[studio] A kept state couldn't find what it presses:", step.click);
        return false;
      }
      if (typeof step.scroll === "number" && step.scroll > 0) {
        const where = current()?.scrollingElement;
        if (where && Math.abs(where.scrollTop - step.scroll) > 2) {
          where.scrollTo({ top: step.scroll, behavior: "instant" });
          await wait(120);
        }
      }
      // Pressed again only for the first step, which can land before the page has hooked up its handlers; a later one that did nothing is not made twice (it may toggle).
      for (let press_ = 0; press_ < (step === steps[0] ? PRESSES : 1); press_++) {
        const doc = current();
        const now = doc ? findStep(doc, step) : null;
        if (!doc || !now) break;
        const watching = settle(doc);
        press(now);
        if (await watching) break;
        await wait(600);
      }
    }
    return true;
  }
}

/** Where a screen's page is: its path and its query. */
export type Address = { path: string; query: URLSearchParams };

/** What a page wrote into its query between two readings (null: a key it took out); nothing when either can't be read or it went to another page. */
export function writtenBetween(before: Address | null, now: Address | null) {
  const written: Record<string, string | null> = {};
  if (!before || !now || before.path !== now.path) return written;
  for (const [key, value] of now.query) if (before.query.get(key) !== value) written[key] = value;
  for (const key of before.query.keys()) if (!now.query.has(key)) written[key] = null;
  return written;
}
