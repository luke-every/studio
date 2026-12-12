"use client";

import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from "react";

import { deviceIcons } from "@/components/prototype/view-menu";
import type { HoverStore } from "@/lib/hover-store";
import {
  BoxIcon,
  ButtonIcon,
  ChevronDownIcon,
  ComponentIcon,
  EyeIcon,
  ArrowIcon,
  EllipseIcon,
  PolygonIcon,
  StarIcon,
  EyeOffIcon,
  LineIcon,
  PenIcon,
  StickyIcon,
  RectangleIcon,
  FrameIcon,
  HeadingIcon,
  ImageIcon,
  InputIcon,
  LinkIcon,
  ListIcon,
  LockIcon,
  UnlockIcon,
  TextIcon,
  InstanceIcon,
} from "@/components/shell/nav-icons";

export type LayerRow = {
  /** A frame's id, or a screen's or piece's copy key. */
  id: string;
  kind: "frame" | "text" | "image" | "component" | "screen" | "node";
  name: string;
  depth: number;
  /** A frame with something in it can be folded. */
  expandable?: boolean;
  open?: boolean;
  selected: boolean;
  /** Inside a selected layer: shown as part of the selection. */
  within?: boolean;
  /** The pointer is over what it stands for, on the canvas (a frame's row asks the hover store instead, so the canvas isn't drawn again for it). */
  hovered?: boolean;
  /** A component's row that is a fork: the project's own copy, drawn in orange, whose insides are its own layers. */
  fork?: boolean;
  /** Made on the canvas rather than forked from production: violet, as a component is, not orange. */
  made?: boolean;
  /** The fork's own row, the master: its insides are layers like any, not a component's. */
  master?: boolean;
  /** An element of a page that is the root of a component: drawn as one, under the component's name. */
  component?: boolean;
  /** Anywhere under a component's row: the component's, so drawn in its colour. */
  inside?: boolean;
  /** A frame with auto layout: its icon says which way it runs. */
  layout?: "row" | "column" | "grid";
  /** A frame drawn with a shape tool: it has that shape's icon. */
  shape?: "rectangle" | "ellipse" | "line" | "arrow" | "polygon" | "star" | "path" | "sticky";
  /** For a screen: the device it is drawn on, which gives its icon. */
  device?: string;
  hidden?: boolean;
  locked?: boolean;
  /** Can be renamed, hidden, locked and moved: what is on the canvas, not the prototype's own screens or the elements of a page. */
  own?: boolean;
  /** For an element of a screen: which screen's copy it is in, and its number there. */
  copy?: string;
  ix?: number;
};

const byTag: Record<string, typeof BoxIcon> = {
  h1: HeadingIcon,
  h2: HeadingIcon,
  h3: HeadingIcon,
  h4: HeadingIcon,
  h5: HeadingIcon,
  h6: HeadingIcon,
  p: TextIcon,
  span: TextIcon,
  label: TextIcon,
  strong: TextIcon,
  em: TextIcon,
  small: TextIcon,
  blockquote: TextIcon,
  img: ImageIcon,
  svg: ImageIcon,
  picture: ImageIcon,
  video: ImageIcon,
  canvas: ImageIcon,
  button: ButtonIcon,
  summary: ButtonIcon,
  input: InputIcon,
  textarea: InputIcon,
  select: InputIcon,
  ul: ListIcon,
  ol: ListIcon,
  li: ListIcon,
  dl: ListIcon,
  a: LinkIcon,
};

/** An auto layout frame: bars side by side for a row, stacked for a column, four squares for a grid. */
function FlowIcon({ direction, className }: { direction: "row" | "column" | "grid"; className?: string }) {
  return (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden className={className}>
      {direction === "row" ? (
        <>
          <rect x="2.5" y="3" width="4" height="10" rx="1" />
          <rect x="9.5" y="3" width="4" height="6.5" rx="1" />
        </>
      ) : direction === "column" ? (
        <>
          <rect x="3" y="2.5" width="10" height="4" rx="1" />
          <rect x="3" y="9.5" width="6.5" height="4" rx="1" />
        </>
      ) : (
        <>
          <rect x="2.5" y="2.5" width="4.5" height="4.5" rx="1" />
          <rect x="9" y="2.5" width="4.5" height="4.5" rx="1" />
          <rect x="2.5" y="9" width="4.5" height="4.5" rx="1" />
          <rect x="9" y="9" width="4.5" height="4.5" rx="1" />
        </>
      )}
    </svg>
  );
}

/** Each kind of layer has its own icon; an element of a page has the one for its tag, a plain box when it is only a container. */
const iconOf = (row: LayerRow) => {
  // A placed component, or a fork, is a mark (filled, in its colour) the way it is on the canvas; an instance of a fork is the same diamond, only outlined.
  if (row.kind === "component") {
    if (row.fork && !row.master) return <InstanceIcon className={`size-4 shrink-0 ${row.made ? "text-[var(--component)]" : "text-[var(--fork)]"}`} />;
    return (
      <span className={`grid size-4 shrink-0 place-items-center rounded-[var(--r-xs)] text-[var(--mark-foreground)] ${row.fork && !row.made ? "bg-[var(--fork)]" : "bg-[var(--component)]"}`}>
        <ComponentIcon className="size-3" />
      </span>
    );
  }
  // A frame that lays out what is in it has the icon for how.
  if (row.kind === "frame" && !row.shape && row.layout) return <FlowIcon direction={row.layout} className={`size-4 shrink-0 ${row.component || row.inside ? "text-[var(--component)]" : "text-foreground-muted"}`} />;
  const Icon =
    row.kind === "node"
      ? (row.component ? InstanceIcon : (byTag[row.name.split(/\s/)[0]] ?? BoxIcon))
      : row.kind === "frame"
        ? row.shape === "rectangle" ? RectangleIcon : row.shape === "ellipse" ? EllipseIcon : row.shape === "line" ? LineIcon : row.shape === "arrow" ? ArrowIcon : row.shape === "polygon" ? PolygonIcon : row.shape === "star" ? StarIcon : row.shape === "path" ? PenIcon : row.shape === "sticky" ? StickyIcon : FrameIcon
        : row.kind === "text"
          ? TextIcon
          : row.kind === "image"
            ? ImageIcon
            : (row.device && deviceIcons[row.device]) || FrameIcon;
  return <Icon className={`size-4 shrink-0 ${row.component || row.inside ? "text-[var(--component)]" : "text-foreground-muted"}`} />;
};

/** A row is this tall (h-7), and the list has a pixel of padding above and below it (py-1): so which rows are in view is arithmetic, and only those are drawn. */
const ROW_HEIGHT = 28;
const LIST_PADDING = 4;
/** Rows drawn beyond the edges, so a scroll never shows a gap before the next ones arrive. */
const OVERSCAN = 8;

/** What is on the canvas as a tree, as in Figma: frames with what is in them beneath, then what is on its own, then the prototype's screens. */
export function LayersPanel({
  rows,
  onSelect,
  onFold,
  onRename,
  onToggle,
  onMove,
  onHover,
  hover,
  renameAsk = 0,
}: {
  /** Counted up to rename the selected layer (⌘R). */
  renameAsk?: number;
  rows: LayerRow[];
  /** Which frame the pointer is over on the canvas: its row is tinted. */
  hover: HoverStore;
  onRename: (row: LayerRow, name: string) => void;
  /** The pointer is over a row (or has left them all: null): what it stands for is outlined on the canvas. */
  onHover: (row: LayerRow | null) => void;
  onToggle: (row: LayerRow, what: "hidden" | "locked") => void;
  /** Dragged to another place: above or below `target` (in the same frame as it), or into it when it is a frame. */
  onMove: (drag: LayerRow, target: LayerRow, where: "before" | "after" | "into") => void;
  onSelect: (row: LayerRow, shift: boolean) => void;
  onFold: (row: LayerRow, all: boolean) => void;
}) {
  // The canvas takes every wheel for panning and zooming; over this panel the wheel is the list's own, to scroll it as far as it goes either way.
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const element = root.current;
    const keep = (event: WheelEvent) => event.stopPropagation();
    element?.addEventListener("wheel", keep);
    return () => element?.removeEventListener("wheel", keep);
  }, []);
  const [renaming, setRenaming] = useState<string | null>(null);
  const dragging = useRef<LayerRow | null>(null);
  // While a row is being dragged every row is drawn, so the one dragged can't be scrolled out of the list (and so out of the page) half way.
  const [dragKey, setDragKey] = useState<string | null>(null);
  const [over, setOver] = useState<{ key: string; where: "before" | "after" | "into" } | null>(null);
  const keyOf = (row: LayerRow) => `${row.kind}-${row.id}-${row.ix ?? ""}`;
  const hovered = useSyncExternalStore(hover.watch, hover.get, () => null);
  // Only the rows in view are drawn: a canvas can have hundreds of layers, and the list is drawn again at every step of the camera.
  const scroller = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ top: 0, height: 720 });
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return undefined;
    const measure = () => setView((now) => (now.top === element.scrollTop && now.height === element.clientHeight ? now : { top: element.scrollTop, height: element.clientHeight }));
    measure();
    const watching = new ResizeObserver(measure);
    watching.observe(element);
    return () => watching.disconnect();
  }, []);
  const everyRow = dragKey !== null;
  const first = everyRow ? 0 : Math.max(0, Math.floor((view.top - LIST_PADDING) / ROW_HEIGHT) - OVERSCAN);
  const last = everyRow ? rows.length : Math.min(rows.length, Math.ceil((view.top + view.height - LIST_PADDING) / ROW_HEIGHT) + OVERSCAN);
  // As wide as the widest row would be, drawn or not, so the sideways scroll doesn't change as rows come and go.
  const width = rows.reduce((most, row) => Math.max(most, 4 + row.depth * 16 + 24 + row.name.length * 6.5 + 56), 0);
  // Whatever is selected is brought into view, at once: from the canvas it may be deep in the tree, or only just opened. Its row may not be drawn, so it is found by place.
  const shown = rows.filter((row) => row.selected).map((row) => `${row.kind}-${row.id}-${row.ix ?? ""}`).join(" ");
  const latest = useRef(rows);
  useLayoutEffect(() => {
    latest.current = rows;
  });
  useEffect(() => {
    const element = scroller.current;
    const at = latest.current.findIndex((row) => row.selected);
    if (!shown || !element || at < 0) return;
    const [top, bottom] = [LIST_PADDING + at * ROW_HEIGHT, LIST_PADDING + (at + 1) * ROW_HEIGHT];
    if (top < element.scrollTop) element.scrollTop = top - LIST_PADDING;
    else if (bottom > element.scrollTop + element.clientHeight) element.scrollTop = bottom - element.clientHeight + LIST_PADDING;
  }, [shown]);
  // ⌘R on the canvas: the selected layer's name becomes a field, as a double-click on its row makes it (what can be renamed there can be here).
  useEffect(() => {
    if (!renameAsk) return;
    const row = latest.current.find((one) => one.selected && one.own && one.kind !== "text");
    if (row) setRenaming(keyOf(row));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [renameAsk]);
  return (
    <div ref={root} className="flex h-full flex-col">
      <div ref={scroller} onScroll={(event) => setView({ top: event.currentTarget.scrollTop, height: event.currentTarget.clientHeight })} className="min-h-0 flex-1 overflow-auto py-1 [scrollbar-width:thin]">
        <ul role="tree" aria-label="Layers" className="w-max min-w-full" style={{ minWidth: width }}>
          {first > 0 ? <li role="presentation" aria-hidden style={{ height: first * ROW_HEIGHT }} /> : null}
          {rows.slice(first, last).map((row) => (
            <li
              key={`${row.kind}-${row.id}-${row.ix ?? ""}`}
              role="treeitem"
              aria-selected={row.selected}
              aria-expanded={row.expandable ? row.open : undefined}
            >
              <div
                style={{ paddingLeft: 4 + row.depth * 16 }}
                draggable={row.own && renaming !== keyOf(row)}
                onDragStart={(event) => {
                  dragging.current = row;
                  setDragKey(keyOf(row));
                  event.dataTransfer.effectAllowed = "move";
                  event.dataTransfer.setData("text/plain", row.name);
                }}
                onDragEnd={() => {
                  dragging.current = null;
                  setDragKey(null);
                  setOver(null);
                }}
                onDragOver={(event) => {
                  const from = dragging.current;
                  if (!from || !row.own || from === row) return;
                  event.preventDefault();
                  const box = event.currentTarget.getBoundingClientRect();
                  const at = (event.clientY - box.top) / box.height;
                  const where = row.kind === "frame" && at > 0.25 && at < 0.75 ? "into" : at < 0.5 ? "before" : "after";
                  setOver((now) => (now?.key === keyOf(row) && now.where === where ? now : { key: keyOf(row), where }));
                }}
                onMouseEnter={() => onHover(row)}
                onMouseLeave={() => onHover(null)}
                onDragLeave={() => setOver((now) => (now?.key === keyOf(row) ? null : now))}
                onDrop={(event) => {
                  event.preventDefault();
                  const from = dragging.current;
                  if (from && over && over.key === keyOf(row)) onMove(from, row, over.where);
                  dragging.current = null;
                  setDragKey(null);
                  setOver(null);
                }}
                className={`group relative flex h-7 items-center gap-1 pr-2 text-11 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${row.hidden ? "opacity-50" : ""} ${row.selected ? (row.fork && !row.made ? "bg-[var(--fork-muted)]" : row.kind === "component" ? "bg-[var(--component-muted)]" : "bg-[var(--selection-muted)]") + " text-foreground" : row.within ? "bg-[color-mix(in_srgb,var(--selection-muted)_45%,transparent)] text-foreground hover:bg-[color-mix(in_srgb,var(--selection-muted)_75%,transparent)]" : row.hovered || (row.kind === "frame" && hovered === row.id) ? "bg-surface-inset text-foreground" : "text-foreground-muted hover:bg-surface-inset hover:text-foreground"} ${over?.key === keyOf(row) ? (over.where === "into" ? "outline outline-1 -outline-offset-1 outline-[var(--selection)]" : over.where === "before" ? "shadow-[inset_0_1px_0_var(--selection)]" : "shadow-[inset_0_-1px_0_var(--selection)]") : ""}`}
              >
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label={row.open ? "Fold" : "Unfold"}
                  onClick={(event) => row.expandable && onFold(row, event.altKey)}
                  className={`grid size-4 shrink-0 place-items-center ${row.expandable ? "" : "invisible"}`}
                >
                  <ChevronDownIcon className={`size-3 transition-transform duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${row.open ? "" : "-rotate-90"}`} />
                </button>
                {renaming === keyOf(row) ? (
                  <span className="flex flex-1 items-center gap-1.5">
                    {iconOf(row)}
                    <input
                      autoFocus
                      aria-label="Layer name"
                      defaultValue={row.name}
                      onFocus={(event) => event.target.select()}
                      onBlur={(event) => {
                        const name = event.target.value.trim();
                        if (name && name !== row.name) onRename(row, name);
                        setRenaming(null);
                      }}
                      onKeyDown={(event) => {
                        event.stopPropagation();
                        if (event.key === "Enter") event.currentTarget.blur();
                        if (event.key === "Escape") {
                          event.currentTarget.value = row.name;
                          event.currentTarget.blur();
                        }
                      }}
                      className="h-5 min-w-24 flex-1 rounded-[var(--r-xs)] bg-surface px-1 text-11 text-foreground outline-none ring-1 ring-[var(--selection)]"
                    />
                  </span>
                ) : (
                  <button
                    type="button"
                    onClick={(event) => onSelect(row, event.shiftKey)}
                    onDoubleClick={() => row.own && row.kind !== "text" && setRenaming(keyOf(row))}
                    className="flex flex-1 items-center gap-1.5 whitespace-nowrap text-left"
                  >
                    {iconOf(row)}
                    <span className="whitespace-nowrap">{row.name}</span>
                  </button>
                )}
                {row.own ? (
                  <span className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={row.locked ? "Unlock" : "Lock"}
                      onClick={() => onToggle(row, "locked")}
                      className={`grid size-5 place-items-center rounded-[var(--r-xs)] hover:text-foreground ${row.locked ? "" : "invisible group-hover:visible"}`}
                    >
                      {row.locked ? <LockIcon className="size-3.5" /> : <UnlockIcon className="size-3.5" />}
                    </button>
                    <button
                      type="button"
                      tabIndex={-1}
                      aria-label={row.hidden ? "Show" : "Hide"}
                      onClick={() => onToggle(row, "hidden")}
                      className={`grid size-5 place-items-center rounded-[var(--r-xs)] hover:text-foreground ${row.hidden ? "" : "invisible group-hover:visible"}`}
                    >
                      {row.hidden ? <EyeOffIcon className="size-3.5" /> : <EyeIcon className="size-3.5" />}
                    </button>
                  </span>
                ) : null}
              </div>
            </li>
          ))}
          {last < rows.length ? <li role="presentation" aria-hidden style={{ height: (rows.length - last) * ROW_HEIGHT }} /> : null}
        </ul>
      </div>
    </div>
  );
}
