import { tagsIn, wordsIn } from "@/lib/content-find";
import { withParams, type FlowScreen } from "@/lib/flow";
import { keep, kept } from "@/lib/kept";

/** How many screens are loaded out of sight at once. */
const BATCH = 4;
/** A screen's words are read once they stop appearing for this long, and it is given up on after the other. */
const STEADY_MS = 500;
const GIVE_UP_MS = 4000;

/** Which lines each screen shows, by the screen's id, per prototype address: kept in the browser, as a version's pages never change. */
const known = new Map<string, Map<string, number[]>>();
/** Screens that showed none of the lines this time (a loader, a page with no tags): not asked again until the page is loaded again, and not kept. */
const empty = new Set<string>();

const keyOf = (base: string) => `studio.screen-lines:${base}`;

/** A screen being read now, so asking for it again (the scan when the document opens, and a tap) waits for the one read instead of loading it twice. */
const reading = new Map<string, Promise<number[]>>();

function shown(base: string) {
  let lines = known.get(base);
  if (!lines) {
    lines = new Map(Object.entries(kept<Record<string, number[]>>(keyOf(base)) ?? {}));
    known.set(base, lines);
  }
  return lines;
}

/** The lines (of `all`) a screen shows: it is loaded out of sight, and its words are read for their tags once they have settled. */
function readScreen(url: string, all: ReadonlyMap<number, string>): Promise<number[]> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: "390px", height: "844px", border: "0", opacity: "0", pointerEvents: "none" });
    frame.src = url;
    document.body.append(frame);
    const started = Date.now();
    let found: number[] = [];
    let changed = started;
    const finish = () => {
      window.clearInterval(timer);
      frame.remove();
      resolve(found);
    };
    const timer = window.setInterval(() => {
      try {
        const doc = frame.contentDocument;
        if (doc?.body && doc.location.href !== "about:blank") {
          // A page built without tags is read by its words, as the prototype beside the document is.
          const tagged = tagsIn(doc, new Set(all.keys()));
          const now = [...tagged.keys()];
          if (!now.length) wordsIn(doc, new Map([...all].filter(([, words]) => words.trim()).map(([line, words]) => [line, words.trim()]))).forEach((_, line) => now.push(line));
          if (now.length !== found.length) {
            found = now;
            changed = Date.now();
          }
        }
      } catch {
        // Not readable: nothing found.
      }
      if ((found.length && Date.now() - changed >= STEADY_MS) || Date.now() - started >= GIVE_UP_MS) finish();
    }, 200);
  });
}

/**
 * The screen of a prototype that shows a section of its copy, and the first of the section's lines on it. The pages are the only thing that says which screen a line is
 * on, so each screen is loaded out of sight (a few at a time, in the flow's order) until one shows a line of the section; what each showed is remembered, so the next
 * time is at once. `busy` is told when pages start being loaded for it and when that is over. `first`, the screen the prototype is on, is looked at before the others, so a
 * line it shows is found there and the prototype is left where it is. With no lines wanted it only reads the screens, to have them known.
 */
export async function findScreen(base: string, every: readonly FlowScreen[], all: ReadonlyMap<number, string>, wanted: readonly number[], busy?: (on: boolean) => void, first?: FlowScreen | null): Promise<{ screen: FlowScreen; line: number } | null> {
  const screens = first ? [first, ...every.filter((screen) => screen.id !== first.id)] : every;
  const lines = shown(base);
  const hit = () => {
    for (const screen of screens) {
      const line = lines.get(screen.id)?.find((one) => wanted.includes(one));
      if (line !== undefined) return { screen, line };
    }
    return null;
  };
  const already = hit();
  if (already) return already;
  const todo = screens.filter((screen) => !lines.has(screen.id) && !empty.has(`${base}|${screen.id}`));
  if (!todo.length) return null;
  busy?.(true);
  try {
    for (let at = 0; at < todo.length; at += BATCH) {
      const batch = todo.slice(at, at + BATCH);
      const read = await Promise.all(
        batch.map((screen) => {
          const key = `${base}|${screen.id}`;
          let asked = reading.get(key);
          if (!asked) {
            asked = readScreen(withParams(base, screen.params), all).finally(() => reading.delete(key));
            reading.set(key, asked);
          }
          return asked;
        }),
      );
      batch.forEach((screen, index) => (read[index].length ? lines.set(screen.id, read[index]) : empty.add(`${base}|${screen.id}`)));
      keep(keyOf(base), Object.fromEntries(lines));
      const found = hit();
      if (found) return found;
    }
    return null;
  } finally {
    busy?.(false);
  }
}
