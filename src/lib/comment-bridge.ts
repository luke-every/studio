import { anchorAt, anchorOf, elementAt, revealAnchor, scrollAt, spotOf, watchTaps, type Spot } from "@/lib/anchor";
import type { Anchor } from "@/lib/comments";
import { describePart, facesFor, hideWords, hoverBox, painter, partIn, reachFrom, captureOf } from "@/lib/edit-part";
import type { Edit } from "@/lib/edits";
import { readInstance } from "@/lib/detach-instance";
import { dragEnd, dragMove, dragNote, dragStart } from "@/lib/drag-move";
import { treeOf } from "@/lib/page-tree";
import { targetOf, type EditHint } from "@/lib/edit-target";
import { findClip, isFind, partBox, setMarks, sourceAt } from "@/lib/handoff-clip";
import { readPage } from "@/lib/export-images";
import { rasterise } from "@/lib/raster";
import { settlePage, snapshotOfDocument } from "@/lib/dom-snapshot";
import { recordPage } from "@/lib/record-page";
import { playSteps, type Step } from "@/lib/state-replay";
import { watchHolds } from "@/lib/long-press";
import { linesInPage } from "@/lib/copy-order";
import { tagsIn } from "@/lib/content-find";

/**
 * Comments on, and edits to, a prototype the studio can't see into: a live version, running on its own dev server at
 * another address. For editing it describes the part picked and draws the list of edits the studio sends, as a preview
 * on this page only: nothing here writes to the prototype's code. Built into `public/studio-comments.js` (see `scripts/build-anchor.ts`) and loaded into the prototype's page
 * by its `src/lib/studio-comments.ts` when the studio asks, it answers the studio's questions from inside the page
 * with the studio's own anchor code, so a comment left here is described exactly as one left on a pushed version.
 * The studio's side is `src/components/prototype/frame-page.ts`.
 *
 * It only ever answers the window it is framed in, at the address it was loaded from, and draws nothing.
 */

/** How often the comments followed are looked at anyway, for what moves without saying so (an animation partway through). */
const ANYWAY_MS = 1000;

(() => {
  const own = window as Window & { __studioComments?: boolean };
  const script = document.currentScript as HTMLScriptElement | null;
  if (window.parent === window || own.__studioComments || !script?.src) return;
  own.__studioComments = true;
  const studio = new URL(script.src).origin;
  const tell = (message: object) => window.parent.postMessage(message, studio);

  // What the page's taps opened, for a comment left on a sheet or a menu the address doesn't remember.
  watchTaps(document);

  // The comments the studio is showing, and where they are: said again whenever one moves, at most once a frame.
  let anchors: Record<string, Anchor> = {};
  let last = "";
  let raf = 0;
  // The edits the studio is previewing here, and the part it has picked: its description is said again whenever it changes.
  // The pictures the studio has swapped in, by the path they would be saved at: sent as data addresses, as the studio's own files can't be opened from here.
  let pictures: Record<string, string> = {};
  const brush = painter((src) => pictures[src]);
  let edits: Edit[] = [];
  let following: string | null = null;
  // The design system's component names, when the studio is editing: what is picked inside one of them is the component.
  let components: string[] | undefined;
  let lastPart = "";
  // The words being typed over by the studio, hidden here: put back if the page drew itself again without them.
  let hiding: { selector: string; show: () => void } | null = null;
  const hide = (selector: string | null) => {
    hiding?.show();
    hiding = selector ? { selector, show: hideWords(document, selector) } : null;
  };
  const report = () => {
    raf = 0;
    if (!document.body) return;
    // The page may have drawn itself again under the edits (a framework, a hot reload): they are put back where they are missing.
    if (edits.length) brush.keep([document], edits);
    if (hiding && !document.querySelector("[data-typing-over]")) hide(hiding.selector);
    if (following) {
      const element = partIn(document, following);
      const part = element ? describePart(element, components) : null;
      const said = JSON.stringify(part);
      if (said !== lastPart) {
        lastPart = said;
        tell({ type: "studio:edits:part", part });
      }
    }
    if (Object.keys(anchors).length) {
      const spots: Record<string, Spot> = {};
      for (const [key, anchor] of Object.entries(anchors)) {
        const spot = spotOf(document, anchor);
        if (spot) spots[key] = spot;
      }
      const said = JSON.stringify(spots);
      if (said !== last) {
        last = said;
        tell({ type: "studio:comments:spots", spots });
      }
    }
    // What this did to the page itself (an edit put back, a part measured) is not the page changing: it isn't looked at again for it.
    changes.takeRecords();
  };
  const later = () => {
    if (!raf) raf = requestAnimationFrame(report);
  };
  const LISTEN = { capture: true, passive: true } as const;
  const changes = new MutationObserver(later);
  changes.observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });
  ["scroll", "transitionend", "animationend", "load"].forEach((name) => document.addEventListener(name, later, LISTEN));
  window.addEventListener("resize", later);
  window.setInterval(() => document.hidden || later(), ANYWAY_MS);

  // The page changed (its code was changed and reloaded in place, or it was edited): said once it has been still a moment, for a copy of it drawn in the studio to be
  // read again. Marks the studio puts on it (`data-…`) aren't a change, and neither is what reading it adds for a moment (the snapshot's own blank frame).
  let settling = 0;
  let readingPage = 0;
  new MutationObserver((records) => {
    if (readingPage) return;
    if (records.every((one) => one.type === "attributes" && one.attributeName?.startsWith("data-"))) return;
    window.clearTimeout(settling);
    settling = window.setTimeout(() => tell({ type: "studio:page:changed" }), 300);
  }).observe(document.documentElement, { subtree: true, childList: true, attributes: true, characterData: true });

  // Whether the page has been scrolled down (and not back up since), said when it changes: for an app's bar that shrinks.
  const lastTop = new WeakMap<EventTarget, number>();
  let scrolledDown = false;
  document.addEventListener(
    "scroll",
    (event) => {
      const target = event.target as Document | Element;
      const element = target.nodeType === Node.DOCUMENT_NODE ? (target as Document).scrollingElement : (target as Element);
      const now = element?.scrollTop ?? 0;
      const before = lastTop.get(target) ?? 0;
      lastTop.set(target, now);
      const down = now <= 0 || now < before - 4 ? false : now > before + 4 ? true : scrolledDown;
      if (down === scrolledDown) return;
      scrolledDown = down;
      tell({ type: "studio:comments:scrolled", down });
    },
    LISTEN,
  );

  let stop = () => {};
  let stopClip = () => {};
  // Watching for a press and hold, for the studio on a phone (it opens its controls): said with where it was.
  let stopHolds: (() => void) | null = null;
  // A flow being recorded in this page: what it reaches is told to the studio as it happens (see `record-page.ts`).
  let recorder: ReturnType<typeof recordPage> | null = null;
  window.addEventListener("message", (event) => {
    const data = event.data;
    if (event.source !== window.parent || event.origin !== studio || typeof data?.type !== "string") return;
    const answer = (value: unknown) => tell({ type: "studio:comments:answer", id: data.id, value });
    const point = typeof data.x === "number" && typeof data.y === "number";
    switch (data.type) {
      // Asked to load when it already has: the studio's page has started over (its code reloaded while this page stayed), so it is told again that this is here.
      case "studio:comments:load":
        tell({ type: "studio:comments:ready" });
        return;
      case "studio:comments:holds":
        stopHolds?.();
        stopHolds = data.on && document.head ? watchHolds(document, (x, y) => tell({ type: "studio:comments:held", x, y })) : null;
        return;
      case "studio:record:start":
        // Said again when the studio hears the bridge again, with the page still the same: the recording going is left as it is, or its first screen would be taken twice.
        recorder ??= recordPage({ doc: () => document, win: () => window, host: document }, (state) => tell({ type: "studio:record:state", state }));
        return;
      case "studio:record:capture":
        void recorder?.capture();
        return;
      case "studio:record:stop":
        recorder?.stop();
        recorder = null;
        return;
      case "studio:comments:watch":
        anchors = data.anchors && typeof data.anchors === "object" ? data.anchors : {};
        last = "";
        later();
        return;
      case "studio:edits:paint":
        edits = Array.isArray(data.edits) ? data.edits : [];
        pictures = data.pictures && typeof data.pictures === "object" ? data.pictures : {};
        if (document.body) brush.paint([document], edits);
        if (document.body) dragNote(document, edits.some((edit) => edit.kind === "move"));
        later();
        return;
      case "studio:edits:hide":
        hide(typeof data.selector === "string" ? data.selector : null);
        return;
      case "studio:edits:follow":
        following = typeof data.selector === "string" ? data.selector : null;
        components = Array.isArray(data.components) ? data.components : undefined;
        lastPart = "";
        later();
        return;
      case "studio:edits:dragmove":
        if (point && document.body) dragMove(document, data.x, data.y);
        return;
      case "studio:comments:scroll":
        if (point && document.body) scrollAt(document, data.x, data.y, Number(data.dx) || 0, Number(data.dy) || 0);
        return;
      case "studio:comments:ask":
        if (data.what === "box") {
          const from = data.from && typeof data.from.selector === "string" ? { selector: data.from.selector } : undefined;
          return answer(point && document.body ? hoverBox(document, data.x, data.y, { deep: data.deep !== false, groups: data.groups === true, from }, Array.isArray(data.components) ? data.components : null) : null);
        }
        if (data.what === "fonts") {
          const css = data.css && typeof data.css === "object" ? (data.css as Record<string, string>) : {};
          return void facesFor(document, css).then(answer, () => answer([]));
        }
        if (data.what === "part") {
          const from = data.from && typeof data.from.selector === "string" ? { selector: data.from.selector, into: !!data.from.into } : undefined;
          const element = point && document.body ? reachFrom(document, elementAt(document, data.x, data.y), from) ?? (from?.into ? null : elementAt(document, data.x, data.y, data.deep !== false)) : null;
          return answer(element ? describePart(element, Array.isArray(data.components) ? data.components : undefined) : null);
        }
        // The copy lines the page shows now, in the order it shows them (Map copy order): read from the page as drawn, after whatever was tapped.
        if (data.what === "copyOrder") return answer(linesInPage(document.documentElement.outerHTML));
        if (data.what === "tree") return answer(treeOf(document, Array.isArray(data.components) ? data.components : components));
        if (data.what === "partOf") {
          const element = typeof data.selector === "string" && document.body ? partIn(document, data.selector) : null;
          return answer(element ? describePart(element, Array.isArray(data.components) ? data.components : undefined) : null);
        }
        if (data.what === "capture") {
          const element = typeof data.selector === "string" && document.body ? partIn(document, data.selector) : null;
          return answer(element ? captureOf(element) : null);
        }
        if (data.what === "anchorOf") {
          const element = typeof data.selector === "string" ? partIn(document, data.selector) : null;
          const owns = new Set<string>(Array.isArray(data.owns) ? data.owns : []);
          return answer(element ? anchorOf(document, element, (key) => owns.has(key)) : null);
        }
        if (data.what === "anchor") {
          const owns = new Set<string>(Array.isArray(data.owns) ? data.owns : []);
          return answer(point && document.body ? anchorAt(document, data.x, data.y, (key) => owns.has(key)) : null);
        }
        // A handoff showing one of this page's elements: where it is, once it is in view.
        if (data.what === "clip") {
          stopClip();
          if (!isFind(data.find)) return answer(null);
          stopClip = findClip(window, data.find, answer);
          return;
        }
        // A handoff's part at a point: which one it is, and its box.
        if (data.what === "sourceAt") {
          const elements = Array.isArray(data.elements) ? data.elements.filter((item: { file?: unknown; find?: unknown }) => typeof item?.file === "string" && isFind(item.find)) : [];
          return answer(point && document.body ? sourceAt(document, data.x, data.y, elements) : null);
        }
        // An export of the prototype's pictures: what this page draws, read from in here as the studio reads a page it can see into.
        if (data.what === "images") {
          const height = Number(data.height) || window.innerHeight;
          return void readPage(window, typeof data.screen === "string" ? data.screen : "", Array.isArray(data.sections) ? data.sections : [], height).then(answer, () => answer(null));
        }
        // A picture of this page as it is drawn, for an export of the layer it sits in (the studio can't draw a frame on another address).
        if (data.what === "raster") {
          const root = document.documentElement;
          return void rasterise(root, { width: window.innerWidth, height: window.innerHeight, pixelRatio: Number(data.ratio) || 1 }).then((canvas) => answer(canvas.toDataURL("image/png")), () => answer(null));
        }
        // The page as a copy, for a canvas that draws screens it can't look into: read once the page has settled, with the address it is on so its fonts can be asked for through the studio.
        if (data.what === "snapshot") {
          const components = Array.isArray(data.components) ? data.components : null;
          // A state of a screen (a modal): its presses are played in this page first, which a studio on another address can't do for it, and it says whether they were all played.
          const steps = Array.isArray(data.steps) ? (data.steps as Step[]) : [];
          const played = steps.length ? playSteps(() => document, steps) : Promise.resolve(undefined);
          // Shown from where a press was made: scrolled there first, so what follows the page (a bar) is where it was.
          const down = typeof data.scroll === "number" ? data.scroll : 0;
          const scrolledDown = down > 0 ? played.then(async (reached) => {
            // Hydrated and laid out first: a bar that follows the page listens for the scroll only once the page is running.
            await settlePage(document, window);
            for (let tries = 0; tries < 6; tries++) {
              document.scrollingElement?.scrollTo({ top: down, behavior: "instant" });
              await new Promise((done) => window.setTimeout(done, 250));
              if (Math.abs((document.scrollingElement?.scrollTop ?? 0) - down) <= 2) break;
            }
            return reached;
          }) : played;
          readingPage++;
          return void scrolledDown
            .then((reached) => settlePage(document, window).then(() => snapshotOfDocument(document, window, document, { components, width: window.innerWidth })).then((snapshot) => answer({ snapshot, origin: window.location.origin, reached })))
            .catch(() => answer(null))
            // What the read did to the page is reported on the next turn: it is let go of after that.
            .finally(() => window.setTimeout(() => readingPage--, 0));
        }
        // The presses of a state played in this page, for a studio that can't play them from outside (see `playAcross`).
        if (data.what === "play") {
          // A screen shown from partway down its page (where the press that leads on from it was made): scrolled there as the page fills in, since it can't go further than it is long yet.
          const down = typeof data.scroll === "number" ? data.scroll : 0;
          const scrollDown = () => {
            for (const ms of [0, 250, 600, 1200, 2500]) window.setTimeout(() => {
              const where = document.scrollingElement;
              if (where && where.scrollTop < down - 2) where.scrollTo(0, down);
            }, ms);
          };
          return void playSteps(() => document, Array.isArray(data.steps) ? (data.steps as Step[]) : []).then(
            (reached) => {
              if (down > 0) scrollDown();
              answer({ reached });
            },
            () => answer(null),
          );
        }
        if (data.what === "detach") {
          const element = typeof data.selector === "string" && document.body ? partIn(document, data.selector) : null;
          return void (element instanceof HTMLElement ? readInstance(element).then(answer, () => answer(null)) : answer(null));
        }
        if (data.what === "drag" && document.body) {
          if (data.phase === "start") return answer({ why: typeof data.selector === "string" && point ? dragStart(document, data.selector, data.x, data.y) : "Nothing was named." });
          return answer({ end: dragEnd(document) });
        }
        // Where each wanted line of the copy file is on this page, read off its tag: what the document's cursor needs to outline a line in a prototype on another address.
        if (data.what === "tagPlaces") {
          const wanted = new Set<number>((Array.isArray(data.lines) ? (data.lines as unknown[]) : []).filter((one): one is number => typeof one === "number"));
          return answer(document.body ? [...tagsIn(document, wanted)] : []);
        }
        // Brings the element a selector names into view, if it isn't.
        if (data.what === "selectorShow") {
          const element = typeof data.selector === "string" && document.body ? partIn(document, data.selector) : null;
          const rect = element?.getBoundingClientRect();
          if (element && rect && (rect.bottom < 0 || rect.top > window.innerHeight)) element.scrollIntoView({ block: "center", behavior: "smooth" });
          return answer(!!element);
        }
        if (data.what === "selectorBox") {
          const element = typeof data.selector === "string" && document.body ? partIn(document, data.selector) : null;
          const rect = element?.getBoundingClientRect();
          return answer(rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null);
        }
        if (data.what === "editTarget") {
          const rect = document.body && data.hint ? targetOf(document, data.hint as EditHint)?.getBoundingClientRect() : null;
          return answer(rect ? { left: rect.left, top: rect.top, width: rect.width, height: rect.height } : null);
        }
        if (data.what === "handoffPartBox") return answer(document.body && isFind(data.part) ? partBox(document, data.part, Number(data.index) || 0) : null);
        // A handoff outlining what it changed.
        if (data.what === "mark") {
          setMarks(document, Array.isArray(data.finds) ? data.finds.filter(isFind) : [], typeof data.colour === "string" ? data.colour : null);
          return answer(true);
        }
        if (data.what === "reveal" && data.anchor) {
          stop();
          stop = revealAnchor(window, () => document, data.anchor, answer);
        }
        return;
    }
  });

  tell({ type: "studio:comments:ready" });
})();
