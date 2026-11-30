"use client";

import { useEffect, useMemo, useRef, useState, type RefObject } from "react";

import { keyOf, ownText, type ContentLine, type Where } from "@/lib/content";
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
  onSelect: (where: Where | null) => void;
  onType: (where: Where, text: string) => void;
};

type Known = WeakMap<Element, Set<string>>;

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
  const found = line.line !== null ? (line.node === undefined ? copyOf(element) : copyIn(piece?.textContent ?? "")) === line.line : unmark(line.node === undefined ? (textOf(element) ?? "") : (piece?.textContent ?? "")).trim() === line.was.trim();
  if (!found) return null;
  known.set(element, (known.get(element) ?? new Set()).add(key));
  return element;
}

/**
 * Content mode over a prototype: the wording suggested for each line is drawn in the page where it goes (it is only drawn, the version's
 * files are never changed), the lines that have suggestions are outlined, and a click on words chooses their line and opens them to type
 * over, as edit mode does. Only a page the studio can read into (a pushed version) works: the words are found by the tag the build keeps.
 */
export function ContentLayer({ frame, scale, picking, show, by, marks, lines, selected, onSelect, onType }: ContentUi & { frame: RefObject<HTMLIFrameElement | null>; scale: number }) {
  const { target, point, glass } = useGlass(frame, scale, picking);
  const known = useRef<Known>(new WeakMap());
  const draw = useRef(painter());
  const [typing, setTyping] = useState<{ part: Part; where: Where } | null>(null);
  const [boxes, setBoxes] = useState<Record<string, Part["box"]>>({});

  // What is drawn: each line's shown words, where the page is showing that line. Put back and drawn again whenever they change, and kept drawn as the page re-renders.
  // A page the studio can read (a pushed version) is drawn here, and checked line by line (see `here`). A page on another address (the working copy, on its
  // own dev server) can't be looked into: it is sent the list and draws it itself, and again whenever it loads again (see `paintFrames`).
  const own = useMemo(() => lines.filter((line) => line.options.some((option) => option.by === by)), [lines, by]);
  const wanted = useMemo(() => (show ? own.flatMap((line) => (ownText(line, by) === null ? [] : [line])) : []), [own, show, by]);
  useEffect(() => {
    const edits = (doc: Document | null): Edit[] => wanted.flatMap((line) => (doc && !here(doc, line, known.current) ? [] : [{ kind: "text" as const, selector: line.selector, text: ownText(line, by)!, node: line.node }]));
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
  }, [frame, wanted, by]);

  // Leaving Content mode puts the page's own words back.
  useEffect(() => {
    const drawn = draw.current;
    const element = frame.current;
    return () => {
      if (element) paintFrames([element], [], drawn);
    };
  }, [frame]);

  // Where the lines with suggestions are, to outline them: looked at twice a second, as the page can scroll or change under them.
  useEffect(() => {
    const element = frame.current;
    if (!element || !own.length) return undefined;
    const look = () => {
      // A page that can't be read is asked for each line's place and told nothing of which screen it is on.
      const doc = element.contentDocument;
      const page = pageOf(element);
      const shown = doc ? own.filter((line) => here(doc, line, known.current)) : own;
      void Promise.all(shown.map((line) => page.boxOf(line.selector))).then((found) => setBoxes(Object.fromEntries(shown.flatMap((line, at) => (found[at] ? [[keyOf(line), found[at]!]] : [])))));
    };
    look();
    const timer = window.setInterval(look, 500);
    return () => window.clearInterval(timer);
  }, [frame, own]);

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
    const stored = lines.find((line) => line.selector === words.selector && line.node === words.node);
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
      {Object.entries(boxes).map(([line, box]) =>
        marks || line === selected ? (
          <span key={line}>
            {marks ? <span aria-hidden style={{ left: box.left * scale, top: box.top * scale, width: box.width * scale, height: box.height * scale }} className="pointer-events-none absolute rounded-[var(--r-xs)] bg-[var(--content-muted)]" /> : null}
            <PinTarget strong={line === selected} left={box.left * scale} top={box.top * scale} width={box.width * scale} height={box.height * scale} />
          </span>
        ) : null,
      )}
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
          onDone={(text) => {
            const done = typing.where;
            setTyping(null);
            if (text !== null) onType(done, text);
          }}
        />
      ) : null}
    </div>
  );
}
