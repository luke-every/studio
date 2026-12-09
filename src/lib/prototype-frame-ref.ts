/**
 * The frame the prototype is shown in, and a question put to it: which lines of its copy file is the page showing now. A prototype on its own address (a running
 * dev server) can't be read from the studio, so it is asked with a message and answers with the numbers of the lines it puts out (see `studio-copy.ts` in the
 * starter). A page that doesn't answer (an older prototype, or a built version, whose copy carries no tags) gives null.
 */
let frame: HTMLIFrameElement | null = null;

export const setPrototypeFrame = (element: HTMLIFrameElement | null) => {
  frame = element;
};

/** The address the prototype is shown at, to draw a part of it somewhere else; null when no frame is showing. */
export const prototypeFrameSrc = () => frame?.src || null;

export function readSeenLines(): Promise<number[] | null> {
  const page = frame?.contentWindow;
  if (!page) return Promise.resolve(null);
  return new Promise((resolve) => {
    const id = crypto.randomUUID();
    const done = (lines: number[] | null) => {
      window.removeEventListener("message", on);
      window.clearTimeout(timer);
      resolve(lines);
    };
    const on = (event: MessageEvent) => {
      const data = event.data as { type?: string; id?: string; lines?: unknown } | null;
      if (event.source !== page || data?.type !== "studio:copy-seen:answer" || data.id !== id || !Array.isArray(data.lines)) return;
      done(data.lines.filter((line): line is number => Number.isInteger(line)));
    };
    const timer = window.setTimeout(() => done(null), 1500);
    window.addEventListener("message", on);
    page.postMessage({ type: "studio:copy-seen", id }, "*");
  });
}

/** The setup (its query, sorted) of the page the frame shows now, to start a choice of variations on the one being looked at; null when no frame is showing. */
export const prototypeFrameSetup = () => {
  const src = prototypeFrameSrc();
  if (!src) return null;
  const params = new URL(src, window.location.href).searchParams;
  params.sort();
  return params.toString();
};

/** The numbers of the lines a page's markup shows, read off the invisible tags `studio-copy.ts` puts round each line. */
const linesIn = (html: string) => {
  const seen = new Set<number>();
  for (const found of html.matchAll(/⁠([‌‍]{16})⁠/g)) seen.add(parseInt([...found[1]].map((bit) => (bit === "‍" ? "1" : "0")).join(""), 2));
  return seen;
};

/**
 * Which lines a pushed page shows (one variation of it, by its query): it is opened out of sight, at phone size, and read once its words have settled.
 * A pushed version is served from the studio's own address and keeps its tags, so it can be read directly, without asking it. Null when it shows no
 * tagged line (pushed before the tags were kept) or doesn't load in time.
 */
export function readLinesAt(src: string, size: { width: number; height: number }): Promise<number[] | null> {
  return new Promise((resolve) => {
    const frame = document.createElement("iframe");
    frame.setAttribute("aria-hidden", "true");
    frame.tabIndex = -1;
    Object.assign(frame.style, { position: "fixed", left: "-10000px", top: "0", width: `${size.width}px`, height: `${size.height}px`, visibility: "hidden", pointerEvents: "none" });
    let last = new Set<number>();
    let steady = 0;
    const done = (lines: Set<number> | null) => {
      window.clearInterval(poll);
      window.clearTimeout(timer);
      frame.remove();
      resolve(lines?.size ? [...lines] : null);
    };
    // Read until two readings agree: a page that picks its variation from the query only draws it once it has started.
    const poll = window.setInterval(() => {
      const doc = frame.contentDocument;
      if (!doc || doc.readyState !== "complete") return;
      const now = linesIn(doc.documentElement.outerHTML);
      steady = now.size && now.size === last.size ? steady + 1 : 0;
      last = now;
      if (steady >= 2) done(now);
    }, 250);
    const timer = window.setTimeout(() => done(last), 8000);
    frame.src = src;
    document.body.appendChild(frame);
  });
}
