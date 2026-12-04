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
  /** The line of the copy file the document's cursor is in: outlined in the page, which is scrolled to it, whether or not it has a suggestion. */
  focus?: number | null;
  onSelect: (where: Where | null) => void;
  onType: (where: Where, text: string) => void;
  /** Words being typed somewhere else (a cell of the document), drawn in the page as they are typed, before they are kept. */
  live?: { where: Where; text: string } | null;
};

type Known = WeakMap<Element, Set<string>>;

const sameBoxes = (a: Record<string, Part["box"]>, b: Record<string, Part["box"]>) => {
  const keys = Object.keys(b);
  return keys.length === Object.keys(a).length && keys.every((key) => a[key] && a[key].left === b[key].left && a[key].top === b[key].top && a[key].width === b[key].width && a[key].height === b[key].height);
};

/**
 * Whether the element a line points at is showing that line now. A pushed build tags each line's words, so the page can say; once a
 * suggestion is drawn over them the tag is gone, so an element that was once found to be the line is remembered as it. This is what stops
 * the same place on another screen of a flow, with other words in it, from being drawn over or outlined.
 */
function here(doc: Document, line: ContentLine, known: Known) {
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
 * Content mode over a prototype: the wording suggested for each line is drawn in the page where it goes (it is only drawn, the version's
 * files are never changed), the lines that have suggestions are outlined, and a click on words chooses their line and opens them to type
 * over, as edit mode does. Only a page the studio can read into (a pushed version) works: the words are found by the tag the build keeps.
 */
export function ContentLayer({ frame, scale, picking, show, by, marks, lines, selected, focus = null, onSelect, onType, live: outside = null }: ContentUi & { frame: RefObject<HTMLIFrameElement | null>; scale: number }) {
  const { target, point, glass } = useGlass(frame, scale, picking);
  const known = useRef<Known>(new WeakMap());
  // Where lines written in the document (which were never pointed at on the page) were last found, by their number in the copy file.
  const found = useRef(new Map<number, Place>());
  const scrolledTo = useRef<number | null>(null);
  const draw = useRef(painter());
  const [typing, setTyping] = useState<{ part: Part; where: Where } | null>(null);
  const [boxes, setBoxes] = useState<Record<string, Part["box"]>>({});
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
    const timer = window.setInterval(() => run(false), 500);
    return () => window.clearInterval(timer);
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
    const element = frame.current;
    if (!element || (!own.length && focus === null && !typingAt)) return undefined;
    let heard: Document | null = null;
    let queued = 0;
    let latest = 0;
    const onScroll = () => {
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
      const doc = element!.contentDocument;
      // A screen of a flow is a new document, so whichever one the frame holds now is the one listened to.
      if (doc && doc !== heard) {
        heard?.removeEventListener("scroll", onScroll, true);
        heard = doc;
        doc.addEventListener("scroll", onScroll, { capture: true, passive: true });
      }
      const page = pageOf(element!);
      const at = placer(doc, lines, found.current, [focus], rescan);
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
          target.scrollIntoView({ block: "center", behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
        }
      }
      // An answer that comes after a newer question is out of date, and one that says what is already shown changes nothing.
      const asked = ++latest;
      void Promise.all(shown.map((one) => page.boxOf(one.selector))).then((boxed) => {
        if (asked !== latest) return;
        const next: Record<string, Part["box"]> = Object.fromEntries(shown.flatMap((one, index) => (boxed[index] ? [[one.key, boxed[index]!]] : [])));
        setBoxes((now) => (sameBoxes(now, next) ? now : next));
      });
    }
    look(true);
    const timer = window.setInterval(() => look(true), 500);
    return () => {
      window.clearInterval(timer);
      window.cancelAnimationFrame(queued);
      heard?.removeEventListener("scroll", onScroll, true);
    };
    // `drawn` is here so the box is measured again as each word is typed, after the page has been drawn with it.
  }, [frame, own, lines, focus, typingAt, drawn]);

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
      {Object.entries(boxes).map(([line, box]) => {
        const strong = line === selected || (focus !== null && line === keyOf({ line: focus, selector: "" }));
        return marks || strong ? (
          <span key={line}>
            {marks && own.some((one) => keyOf(one) === line) ? <span aria-hidden style={{ left: box.left * scale, top: box.top * scale, width: box.width * scale, height: box.height * scale }} className="pointer-events-none absolute rounded-[var(--r-xs)] bg-[var(--content-muted)]" /> : null}
            <PinTarget strong={strong} left={box.left * scale} top={box.top * scale} width={box.width * scale} height={box.height * scale} />
          </span>
        ) : null;
      })}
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
