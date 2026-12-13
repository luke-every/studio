"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { keyOf, ownText, type ContentLine, type Where } from "@/lib/content";
import { placer, type Place } from "@/lib/content-find";
import { copyIn, copyOf, textOf, unmark } from "@/lib/edit-dom";
import { editable, painter, partIn, type Part } from "@/lib/edit-part";
import type { Edit } from "@/lib/edits";

import { PinTarget } from "./comment-parts";
import { TextInPlace } from "./edit-layer";
import { pageOf, paintFrames } from "./frame-page";
import { useGlass } from "./use-glass";

/** What Content mode needs of the frame: the version's suggestions, which line is open, and what to do when words are chosen or typed. */
export type ContentUi = {
  /** A sheet of glass over the page, so a click chooses words; off, the prototype is used as it is (suggestions are still drawn). */
  picking: boolean;
  /** Whether the prototype shows the writer's version (their changes drawn in) or the original; the changes are kept either way. */
  show: boolean;
  /** Who is looking: only their own changes are drawn, so anyone else sees the original. */
  by: string;
  /** Whether every changed line is marked in the design (tinted and outlined); off, only the line chosen is. */
  marks: boolean;
  lines: ContentLine[];
  selected: string | null;
  /** Chooses what a click does (true: it chooses words to write over; false: it is the prototype's own). Given where the page offers the choice, which is the bar above the prototype. */
  onPicking?: (on: boolean) => void;
  /** Chooses between the words as they were (false) and as the writer has written them (true); offered in the middle of the bar above the prototype when given. */
  onShow?: (on: boolean) => void;
  /** The line of the copy file the document's cursor is in: outlined in the page, which is scrolled to it, whether or not it has a suggestion. */
  focus?: number | null;
  /** A section of the page (the lines in it) to show the writer: scrolled to, outlined and tinted whole, then let go of. A new `nonce` shows it again. */
  section?: { lines: number[]; nonce: number } | null;
  onSelect: (where: Where | null) => void;
  onType: (where: Where, text: string) => void;
  /** Words being typed somewhere else (a cell of the document), drawn in the page as they are typed, before they are kept. */
  live?: { where: Where; text: string } | null;
};

/**
 * Follows the documents a page is drawn in: each one that has a body is watched, and `again` is called for it as soon as it has one (a page arriving, or a screen
 * made new) and soon after its body changes (the page drawing itself, or drawing again), once a frame. Words painted into a page are so put back before they are seen
 * missing, instead of at the next look. What `again` itself changes isn't counted as a change. Returns the way to stop.
 */
export function watchBodies(documents: () => Document[], again: (doc: Document) => void) {
  const watching = new Map<Document, { observer: MutationObserver; queued: number }>();
  const call = (doc: Document) => {
    const one = watching.get(doc);
    if (!one) return;
    one.queued = 0;
    again(doc);
    one.observer.takeRecords();
  };
  let tick = 0;
  const look = () => {
    const now = documents();
    // A page that has gone (navigated away from, a screen taken off) stops being watched, rather than being held on to until Content mode ends.
    for (const [doc, one] of watching) {
      if (now.includes(doc)) continue;
      one.observer.disconnect();
      window.cancelAnimationFrame(one.queued);
      watching.delete(doc);
    }
    for (const doc of now) {
      if (!doc.body || watching.has(doc)) continue;
      const one = { observer: new MutationObserver(() => { if (!one.queued) one.queued = window.requestAnimationFrame(() => call(doc)); }), queued: 0 };
      watching.set(doc, one);
      one.observer.observe(doc.body, { childList: true, subtree: true, characterData: true });
      call(doc);
    }
    tick = window.requestAnimationFrame(look);
  };
  look();
  return () => {
    window.cancelAnimationFrame(tick);
    for (const one of watching.values()) {
      one.observer.disconnect();
      window.cancelAnimationFrame(one.queued);
    }
    watching.clear();
  };
}

export type Known = WeakMap<Element, Set<string>>;

const sameBoxes = (a: Record<string, Part["box"]>, b: Record<string, Part["box"]>) => {
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((key) => a[key] && a[key].left === b[key].left && a[key].top === b[key].top && a[key].width === b[key].width && a[key].height === b[key].height);
};

/**
 * Whether the element a line points at is showing that line now. A pushed build tags each line's words, so the page can say; once a
 * suggestion is drawn over them the tag is gone, so an element that was once found to be the line is remembered as it. This is what stops
 * the same place on another screen of a flow, with other words in it, from being drawn over or outlined.
 */
export function here(doc: Document, line: ContentLine, known: Known) {
  const element = partIn(doc, line.selector);
  if (!element) return null;
  const key = keyOf(line);
  if (known.get(element)?.has(key)) return element;
  // Words that carry a number are that line; others (written in a component) are the place that said the same words.
  const piece = line.node === undefined ? element : element.childNodes[line.node];
  const tagged = line.line !== null ? (line.node === undefined ? copyOf(element) : copyIn(piece?.textContent ?? "")) : null;
  const found = line.line !== null && tagged !== null ? tagged === line.line : unmark(line.node === undefined ? (textOf(element) ?? "") : (piece?.textContent ?? "")).trim() === line.was.trim();
  if (!found) return null;
  known.set(element, (known.get(element) ?? new Set()).add(key));
  return element;
}

/**
 * The outlines and fill of the changed words, drawn in the page itself where the page can be read: the browser then moves them with the words as it scrolls, in the
 * same frame, which an overlay beside the page (measured again after each scroll) never can. Only attributes on the elements, and one style in the head.
 */
/** Whether an element is wholly in view: inside the window and inside every box that clips it. A page already showing a line is left where it is. */
function isShown(target: Element) {
  const view = target.ownerDocument.defaultView;
  if (!view) return false;
  const box = target.getBoundingClientRect();
  let top = 0;
  let bottom = view.innerHeight;
  for (let parent = target.parentElement; parent && parent !== target.ownerDocument.documentElement; parent = parent.parentElement) {
    if (view.getComputedStyle(parent).overflowY === "visible") continue;
    const clip = parent.getBoundingClientRect();
    top = Math.max(top, clip.top);
    bottom = Math.min(bottom, clip.bottom);
  }
  return box.top >= top && box.bottom <= bottom;
}

const MARKS_STYLE = "studio-content-marks";
const marked = new WeakMap<Document, Set<Element>>();

function ensureMarkStyle(doc: Document) {
  if (doc.getElementById(MARKS_STYLE)) return;
  // The page has none of the studio's variables: the colours are carried over as they are here.
  const css = getComputedStyle(document.documentElement);
  const edge = css.getPropertyValue("--content").trim() || "#f59e0b";
  const fill = css.getPropertyValue("--content-muted").trim() || "rgb(245 158 11 / 16%)";
  const style = doc.createElement("style");
  style.id = MARKS_STYLE;
  style.textContent = `[data-studio-fill]{box-shadow:inset 0 0 0 9999px ${fill} !important}[data-studio-edge]{outline:1px solid ${edge} !important;outline-offset:-1px !important}[data-studio-edge="strong"]{outline-width:2px !important;outline-offset:-2px !important}`;
  (doc.head ?? doc.documentElement).appendChild(style);
}

type Mark = { element: Element; key: string; fill: boolean; edge: "thin" | "strong" | null };

/** Makes the elements in `marks` the marked ones in `doc` (and no others). */
function syncMarks(doc: Document, marks: Mark[]) {
  ensureMarkStyle(doc);
  const before = marked.get(doc) ?? new Set<Element>();
  const now = new Set<Element>(marks.map((one) => one.element));
  for (const element of before) {
    if (now.has(element)) continue;
    element.removeAttribute("data-studio-fill");
    element.removeAttribute("data-studio-edge");
    element.removeAttribute("data-studio-key");
  }
  for (const { element, key, fill, edge } of marks) {
    element.setAttribute("data-studio-key", key);
    if (fill) element.setAttribute("data-studio-fill", "");
    else element.removeAttribute("data-studio-fill");
    if (edge) element.setAttribute("data-studio-edge", edge === "strong" ? "strong" : "");
    else element.removeAttribute("data-studio-edge");
  }
  marked.set(doc, now);
}

function clearMarks(doc: Document | null | undefined) {
  if (doc) syncMarks(doc, []);
}

/**
 * Content mode over a prototype: the wording suggested for each line is drawn in the page where it goes (it is only drawn, the version's
 * files are never changed), the lines that have suggestions are outlined, and a click on words chooses their line and opens them to type
 * over, as edit mode does. Only a page the studio can read into (a pushed version) works: the words are found by the tag the build keeps.
 */
export function ContentLayer({ frame, scale, picking, show, by, marks, lines, selected, focus = null, section = null, onSelect, onType, live: outside = null, actions }: ContentUi & { frame: RefObject<HTMLIFrameElement | null>; scale: number; /** What is offered over a line that has been changed while the pointer is on it (the reviewer's approve, comment and suggest). */ actions?: (key: string) => React.ReactNode }) {
  const { target, point, glass } = useGlass(frame, scale, picking);
  const known = useRef<Known>(new WeakMap());
  // Where lines written in the document (which were never pointed at on the page) were last found, by their number in the copy file.
  const found = useRef(new Map<number, Place>());
  const scrolledTo = useRef<number | null>(null);
  const draw = useRef(painter());
  const [typing, setTyping] = useState<{ part: Part; where: Where } | null>(null);
  const [boxes, setBoxes] = useState<Record<string, Part["box"]>>({});
  // The changed line the pointer is on, in the page, and what is offered over it: it stays while the pointer is on the offer too, which sits just under the words.
  const [hovered, setHovered] = useState<{ key: string; box: Part["box"] } | null>(null);
  // Whether the page can be read, so the marks are in it (and drawn by it) rather than over it.
  const [readable, setReadable] = useState(false);
  const tools = useRef<HTMLDivElement>(null);
  const leaving = useRef(0);
  const boxesNow = useRef(boxes);
  const ownNow = useRef<ContentLine[]>([]);
  // The section being shown, as a box in the page (kept up with as the page scrolls to it), and whether it is on its way out.
  const [flash, setFlash] = useState<{ box: Part["box"]; out: boolean } | null>(null);
  const nonce = section?.nonce;
  useEffect(() => {
    const doc = frame.current?.contentDocument;
    if (!section || !doc?.body) return undefined;
    const at = placer(doc, [], found.current, section.lines, true);
    const parts = section.lines.flatMap((line) => {
      const place = at({ line, selector: "" });
      const element = place ? partIn(doc, place.selector) : null;
      return element ? [element] : [];
    });
    if (!parts.length) return undefined;
    const union = () => {
      const rects = parts.map((one) => one.getBoundingClientRect());
      const left = Math.min(...rects.map((r) => r.left));
      const top = Math.min(...rects.map((r) => r.top));
      return { left, top, width: Math.max(...rects.map((r) => r.right)) - left, height: Math.max(...rects.map((r) => r.bottom)) - top };
    };
    const view = doc.defaultView;
    const first = union();
    const room = view?.innerHeight ?? 0;
    // The middle of the section in the middle of the page; a section taller than the page is shown from its top.
    view?.scrollBy({ top: first.height > room ? first.top - 16 : first.top - (room - first.height) / 2, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    let frameId = 0;
    const follow = () => {
      const now = union();
      setFlash((was) => (was && was.box.left === now.left && was.box.top === now.top && was.box.width === now.width && was.box.height === now.height ? was : { box: now, out: was?.out ?? false }));
      frameId = window.requestAnimationFrame(follow);
    };
    follow();
    const fade = window.setTimeout(() => setFlash((was) => (was ? { ...was, out: true } : was)), 1400);
    const gone = window.setTimeout(() => (window.cancelAnimationFrame(frameId), setFlash(null)), 1900);
    return () => {
      window.cancelAnimationFrame(frameId);
      window.clearTimeout(fade);
      window.clearTimeout(gone);
      setFlash(null);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- shown again only when asked again
  }, [nonce, frame]);
  const leaveSoon = () => {
    window.cancelAnimationFrame(leaving.current);
    // Gone at once, bar the one frame it takes the pointer to arrive on the offer when it has just left the page for it.
    leaving.current = window.requestAnimationFrame(() => {
      if (!tools.current?.matches(":hover")) setHovered(null);
    });
  };
  const hoverIn = useRef((now: { key: string; box: Part["box"] } | null) => {
    if (now) {
      window.cancelAnimationFrame(leaving.current);
      setHovered(now);
    } else leaveSoon();
  });
  useEffect(() => {
    boxesNow.current = boxes;
  });
  // The words being typed over a line's, before they are finished: kept here (and not as a suggestion, which is saved) so the page can be drawn with them as they are typed.
  const [typedLive, setLive] = useState<{ where: Where; text: string } | null>(null);
  const live = typedLive ?? outside;

  // What is drawn: each line's shown words, where the page is showing that line. Put back and drawn again whenever they change, and kept drawn as the page re-renders.
  // A page the studio can read (a pushed version) is drawn here, and checked line by line (see `here`). A page on another address (the working copy, on its
  // own dev server) can't be looked into: it is sent the list and draws it itself, and again whenever it loads again (see `paintFrames`).
  // Only words that differ from the page's: an option left empty, or typed back to what it says, is no change and is not marked.
  const own = useMemo(() => lines.filter((line) => line.options.some((option) => option.by === by && option.text.trim() && option.text.trim() !== line.was.trim())), [lines, by]);
  const wanted = useMemo(() => (show ? own.flatMap((line) => (ownText(line, by) === null ? [] : [line])) : []), [own, show, by]);
  // As the words are typed they are in the page, which lays itself out around them as it will once they are kept.
  const drawn = useMemo(() => {
    if (!live?.text.trim()) return wanted;
    const typed: ContentLine = { line: live.where.line, selector: live.where.selector, node: live.where.node, was: live.where.was, options: [{ id: "typing-live", text: live.text, by, at: "" }], notes: [] };
    return [...wanted.filter((line) => keyOf(line) !== keyOf(live.where)), typed];
  }, [wanted, live, by]);
  useEffect(() => {
    const edits = (doc: Document | null): Edit[] => {
      const at = placer(doc, drawn, found.current);
      return drawn.flatMap((line) => {
        const place = at(line);
        if (!place || (doc && !here(doc, { ...line, ...place }, known.current))) return [];
        return [{ kind: "text" as const, selector: place.selector, text: ownText(line, by)!, node: place.node }];
      });
    };
    const run = (restore: boolean) => {
      const element = frame.current;
      if (!element) return;
      const doc = element.contentDocument;
      if (!doc) return restore ? paintFrames([element], edits(null), draw.current) : undefined;
      // Put back first, so each element has its tag again to be recognised by.
      if (restore) draw.current.paint([doc], []);
      if (doc.body) draw.current.keep([doc], edits(doc));
    };
    run(true);
    const timer = window.setInterval(() => document.hidden || run(false), 500);
    // A page that arrives (another language, a link inside it) or draws itself again has its words put back at once, not at the next look.
    const stop = watchBodies(() => (frame.current?.contentDocument ? [frame.current.contentDocument] : []), () => run(false));
    return () => {
      window.clearInterval(timer);
      stop();
    };
  }, [frame, drawn, by]);

  // Leaving Content mode puts the page's own words back.
  useEffect(() => {
    const drawn = draw.current;
    const element = frame.current;
    return () => {
      if (element) paintFrames([element], [], drawn);
    };
  }, [frame]);

  // Where the lines with suggestions are (and the one being typed in), to outline them. The page can change under them, so they are looked at twice a second;
  // and, so they stay with the words as the page scrolls, again in the frame after each scroll the page makes (a page on another address can't be listened to).
  const typingAt = typing && typing.part.node === undefined ? typing.where : null;
  useEffect(() => {
    ownNow.current = own;
  });
  useEffect(() => {
    if (!frame.current || (!own.length && focus === null && !typingAt)) return undefined;
    let heard: Document | null = null;
    let gone = false;
    let queued = 0;
    let latest = 0;
    const onMove = (event: PointerEvent) => {
      const words = (event.target as Element | null)?.closest?.("[data-studio-key]");
      const key = words?.getAttribute("data-studio-key");
      if (!words || !key) return hoverIn.current(null);
      const rect = words.getBoundingClientRect();
      hoverIn.current({ key, box: { left: rect.left, top: rect.top, width: rect.width, height: rect.height } });
    };
    // The pointer out of the page altogether (onto the offer, or away): no more moves arrive to say so.
    const onOut = () => hoverIn.current(null);
    const onScroll = () => {
      // What is offered over words would be left behind by the scroll: it goes, and comes back with the pointer.
      window.cancelAnimationFrame(leaving.current);
      setHovered(null);
      if (!queued) {
        queued = window.requestAnimationFrame(() => {
          queued = 0;
          look(false);
        });
      }
    };
    /** `rescan`: read every tag in the page again; a scroll moves what was found, not what the page says, so it doesn't. */
    function look(rescan: boolean) {
      // A page that can't be read is asked for each line's place and told nothing of which screen it is on.
      // The frame's element is looked at afresh each time: another language takes the place of the page shown with a different element.
      const element = frame.current;
      if (!element) return;
      const doc = element.contentDocument;
      // A frame just made holds a document with nothing in it yet (not even its root): there is nothing to look at until the page starts, at the next look.
      if (doc && !doc.documentElement) return;
      // A screen of a flow is a new document, so whichever one the frame holds now is the one listened to.
      if (doc && doc !== heard) {
        heard?.removeEventListener("scroll", onScroll, true);
        heard?.removeEventListener("pointermove", onMove);
        heard?.documentElement?.removeEventListener("pointerleave", onOut);
        heard = doc;
        doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
        if (actions) {
          doc.addEventListener("pointermove", onMove, { passive: true });
          doc.documentElement.addEventListener("pointerleave", onOut);
        }
      }
      // A page that can be read has its marks in it, which the browser keeps with the words; nothing to measure again after a scroll.
      if (doc && !rescan) return;
      const page = pageOf(element);
      const at = placer(doc, lines, found.current, [focus], rescan);
      // A page on another address can't have its tags read from here: it is asked where the lines are, and looked at again once it has said.
      if (!doc && page.placesOf) {
        const need = [...lines.filter((one) => !one.selector).map((one) => one.line), focus].filter((one): one is number => one !== null && (rescan || !found.current.has(one)));
        if (need.length)
          void page.placesOf(need).then((places) => {
            let fresh = false;
            places.forEach((place, line) => {
              const was = found.current.get(line);
              if (was?.selector !== place.selector || was?.node !== place.node) {
                found.current.set(line, place);
                fresh = true;
              }
            });
            if (fresh && !gone) look(false);
          });
      }
      const shown = own.flatMap((line) => {
        const place = at(line);
        return place && (!doc || here(doc, { ...line, ...place }, known.current)) ? [{ key: keyOf(line), selector: place.selector }] : [];
      });
      // The words being typed in, kept at the size the page now gives them.
      if (typingAt && !shown.some((one) => one.key === keyOf(typingAt))) shown.push({ key: keyOf(typingAt), selector: typingAt.selector });
      // The line the document's cursor is in, outlined even when nobody has suggested anything for it.
      if (focus !== null && !shown.some((one) => one.key === keyOf({ line: focus, selector: "" }))) {
        const stored = lines.find((line) => line.line === focus);
        const place = at({ line: focus, selector: stored?.selector ?? "", node: stored?.node });
        if (place) shown.push({ key: keyOf({ line: focus, selector: "" }), selector: place.selector });
      }
      // The page follows the cursor once, as it arrives at a line, and is then left to be scrolled.
      if (focus === null) scrolledTo.current = null;
      else if (scrolledTo.current !== focus) {
        const place = shown.find((one) => one.key === keyOf({ line: focus, selector: "" }));
        const target = doc && place ? partIn(doc, place.selector) : null;
        if (target) {
          scrolledTo.current = focus;
          if (!isShown(target)) target.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        } else if (!doc && place && page.show) {
          scrolledTo.current = focus;
          void page.show(place.selector);
        }
      }
      if (doc) {
        const edge = (key: string) => (key === selected || (focus !== null && key === keyOf({ line: focus, selector: "" })) ? ("strong" as const) : marks ? ("thin" as const) : null);
        const ownKeys = new Set(own.map((one) => keyOf(one)));
        const marks_: Mark[] = shown.flatMap((one) => {
          const element = partIn(doc, one.selector);
          return element ? [{ element, key: one.key, fill: marks && ownKeys.has(one.key), edge: edge(one.key) }] : [];
        });
        syncMarks(doc, marks_);
        setReadable(true);
        // Where each is, read at once: for typing over a line, and for what is offered over it.
        const next: Record<string, Part["box"]> = Object.fromEntries(marks_.map((one) => { const r = one.element.getBoundingClientRect(); return [one.key, { left: r.left, top: r.top, width: r.width, height: r.height }]; }));
        setBoxes((now) => (sameBoxes(now, next) ? now : next));
        return;
      }
      setReadable(false);
      // An answer that comes after a newer question is out of date, and one that says what is already shown changes nothing.
      const asked = ++latest;
      void Promise.all(shown.map((one) => page.boxOf(one.selector))).then((boxed) => {
        if (asked !== latest) return;
        const next: Record<string, Part["box"]> = Object.fromEntries(shown.flatMap((one, index) => (boxed[index] ? [[one.key, boxed[index]!]] : [])));
        setBoxes((now) => (sameBoxes(now, next) ? now : next));
      });
    }
    look(true);
    const timer = window.setInterval(() => document.hidden || look(true), 500);
    return () => {
      gone = true;
      window.clearInterval(timer);
      window.cancelAnimationFrame(queued);
      heard?.removeEventListener("scroll", onScroll, true);
      heard?.removeEventListener("pointermove", onMove);
      heard?.documentElement?.removeEventListener("pointerleave", onOut);
      clearMarks(heard);
    };
    // `drawn` is here so the box is measured again as each word is typed, after the page has been drawn with it.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `marks` and `selected` only change what is drawn
  }, [frame, own, lines, focus, typingAt, drawn, marks, selected]);

  const pick = async (event: React.MouseEvent<HTMLDivElement>) => {
    const element = frame.current;
    if (!element) return;
    const area = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - area.left) / scale;
    const y = (event.clientY - area.top) / scale;
    const part = await pageOf(element).partAt(x, y);
    const words = editable(part, x, y);
    if (!words) return onSelect(null);
    // A line that already has a suggestion is found by where it is: its words are drawn over, so the tag is gone.
    // (One written in the document is found by where it was last seen.)
    const stored = lines.find((line) => {
      const place = line.selector ? { selector: line.selector, node: line.node } : line.line !== null ? found.current.get(line.line) : undefined;
      return place?.selector === words.selector && place?.node === words.node;
    });
    const where: Where = { line: stored ? stored.line : words.copy, selector: words.selector, node: words.node, was: stored?.was ?? words.text ?? "" };
    onSelect(where);
    setTyping({ part: words, where });
  };

  const open = typing ? (boxes[keyOf(typing.where)] && typing.part.node === undefined ? { ...typing.part, box: boxes[keyOf(typing.where)] } : typing.part) : null;

  return (
    <div
      className="pointer-events-none absolute inset-0"
      // Content has a colour of its own: everything this layer outlines, tints or types in takes it, as Design takes blue and Dev green.
      style={{ zIndex: "var(--z-raised)", "--selection": "var(--content)", "--pin-target-edge": "var(--content)", "--selection-highlight": "var(--content-highlight)" } as React.CSSProperties}
    >
      {picking ? (
        <div
          ref={glass}
          // A click on the glass never reaches the tile around the prototype, which would let go of what was chosen.
          onClick={(event) => (event.stopPropagation(), void pick(event))}
          onPointerMove={(event) => {
            const area = event.currentTarget.getBoundingClientRect();
            point(event.clientX - area.left, event.clientY - area.top);
          }}
          onPointerLeave={() => point(null)}
          className="pointer-events-auto absolute inset-0"
        />
      ) : null}
      {(readable ? [] : Object.entries(boxes)).map(([line, box]) => {
        const strong = line === selected || (focus !== null && line === keyOf({ line: focus, selector: "" }));
        return marks || strong ? (
          <span key={line}>
            {marks && own.some((one) => keyOf(one) === line) ? <span aria-hidden style={{ left: box.left * scale, top: box.top * scale, width: box.width * scale, height: box.height * scale }} className="pointer-events-none absolute rounded-[var(--r-xs)] bg-[var(--content-muted)]" /> : null}
            <PinTarget strong={strong} left={box.left * scale} top={box.top * scale} width={box.width * scale} height={box.height * scale} />
          </span>
        ) : null;
      })}
      {flash ? (
        <div className="transition-opacity duration-[400ms] ease-out" style={{ opacity: flash.out ? 0 : 1 }}>
          <span aria-hidden style={{ left: flash.box.left * scale, top: flash.box.top * scale, width: flash.box.width * scale, height: flash.box.height * scale }} className="pointer-events-none absolute bg-[var(--content-highlight)]" />
          <PinTarget strong left={flash.box.left * scale} top={flash.box.top * scale} width={flash.box.width * scale} height={flash.box.height * scale} />
        </div>
      ) : null}
      {actions && hovered ? (
        <div
          key={hovered.key}
          ref={tools}
          onPointerEnter={() => window.cancelAnimationFrame(leaving.current)}
          onPointerLeave={leaveSoon}
          // Just under the words, touching them, so the pointer can go from one to the other.
          style={{ left: (hovered.box.left + hovered.box.width / 2) * scale, top: (hovered.box.top + hovered.box.height) * scale }}
          className="pointer-events-auto absolute -translate-x-1/2 pt-1"
        >
          {actions(hovered.key)}
        </div>
      ) : null}
      {picking && target ? <PinTarget dashed left={target.left * scale} top={target.top * scale} width={target.width * scale} height={target.height * scale} /> : null}
      {typing && open ? (
        <TextInPlace
          part={typing.part}
          frame={frame.current}
          left={open.box.left * scale}
          top={open.box.top * scale}
          width={open.box.width * scale}
          height={open.box.height * scale}
          scale={scale}
          // Words that stand alone are typed into the page itself, which lays out around them; a piece among other words is covered by the box, as before.
          onLive={typing.part.node === undefined ? (text) => setLive({ where: typing.where, text }) : undefined}
          onDone={(text) => {
            const done = typing.where;
            setTyping(null);
            setLive(null);
            if (text !== null) onType(done, text);
          }}
        />
      ) : null}
    </div>
  );
}
