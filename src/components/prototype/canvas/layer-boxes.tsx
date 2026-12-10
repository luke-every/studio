import { memo, useCallback, useEffect, useLayoutEffect, useRef, useSyncExternalStore } from "react";
import { CanvasCamera } from "@/lib/canvas-camera";
import { formatFilters, formatShadows } from "@/lib/css-look";
import type { CanvasFrame, Piece } from "@/lib/canvas-saved";
import type { StageEntry } from "@/components/design-system/stage-components";
import type { HoverStore } from "@/lib/hover-store";
import type { FramePage } from "../frame-page";
import { SCREEN_SCALE } from "./constants";
import { drawnAsLines, arrowhead, backgroundOf } from "./helpers";

/** What a frame's handlers are told: the same functions every render, so a frame whose own props did not change is not drawn again (see `FrameBox`). */
export type FrameHandlers = {
  down: (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => void;
  menu: (event: React.MouseEvent, one: CanvasFrame) => void;
  move: (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => void;
  up: () => void;
  enter: (id: string) => void;
  leave: (id: string) => void;
};

/**
 * One frame in the world. Moving the camera re-draws the canvas for every step, and a canvas can hold hundreds of frames; a frame is only drawn again
 * when something about it changed. So everything that comes from the rest of the canvas arrives as a plain value: `clip`, `hidden` and `locked` worked out
 * once per change of the frames (not per step), and `scale`, which only a frame with an outline cares about (its line is a fixed width on screen), is 1 for all others.
 */
/** A layer gliding to where an auto layout puts it, while something is dragged through the layout (see `reflow` in motion.css). */
export const GLIDE = "transition-[left,top,width,height] duration-[var(--reflow-duration)] ease-[var(--reflow-curve)]";

export const FrameBox = memo(function FrameBox({ one, clip, hidden, locked, outline, scale, popping, handlers, hover, camera, glide = false }: { glide?: boolean; one: CanvasFrame; clip: string | undefined; hidden: boolean; locked: boolean; outline: "drop" | "selected" | undefined; scale: number; popping: boolean; handlers: FrameHandlers; hover: HoverStore; camera: CanvasCamera }) {
  // Whether the pointer is over it: this frame hears of that, and no other.
  const hovered = useSyncExternalStore(
    useCallback((listener: () => void) => hover.subscribe(one.id, listener), [hover, one.id]),
    () => hover.get() === one.id,
    () => false,
  );
  return (
    <div
      data-theme={one.theme}
      onPointerDown={(event) => handlers.down(event, one)}
      onContextMenu={(event) => handlers.menu(event, one)}
      onPointerMove={(event) => handlers.move(event, one)}
      onPointerUp={handlers.up}
      onPointerEnter={() => handlers.enter(one.id)}
      onPointerLeave={() => handlers.leave(one.id)}
      style={{
        left: one.x,
        top: one.y,
        width: one.width,
        height: one.height,
        opacity: one.opacity,
        clipPath: clip,
        background: drawnAsLines(one.shape) || one.set ? "transparent" : backgroundOf(one),
        borderRadius: one.shape === "ellipse" ? "50%" : one.extras?.corners ? one.extras.corners.map((corner) => `${corner}px`).join(" ") : one.radius,
        display: hidden ? "none" : undefined,
        pointerEvents: locked ? "none" : undefined,
        boxShadow: one.shape === "sticky" ? "var(--elev-floating)" : [one.stroke ? `inset 0 0 0 ${one.strokeWidth ?? 1}px ${one.stroke}` : "", formatShadows(one.extras?.shadows)].filter(Boolean).join(", ") || undefined,
        filter: formatFilters(one.extras?.filter) || undefined,
        backdropFilter: formatFilters(one.extras?.backdrop) || undefined,
        mixBlendMode: one.extras?.blend as React.CSSProperties["mixBlendMode"],
        transform: [one.extras?.rotation ? `rotate(${one.extras.rotation}deg)` : "", one.extras?.matrix ? `matrix(${one.extras.matrix.join(", ")}, 0, 0)` : ""].filter(Boolean).join(" ") || undefined,
        outline: outline === "drop" ? `${3 / scale}px solid var(--selection)` : outline === "selected" ? `${2 / scale}px solid var(--selection)` : undefined,
        outlineOffset: 0,
        transition: popping ? "width var(--dur-fast) var(--curve-spatial)" : undefined,
      }}
      className={`absolute cursor-default ${glide ? GLIDE : ""}`}
    >
      {drawnAsLines(one.shape) ? (
        <svg aria-hidden viewBox={`0 0 ${Math.max(one.width, 1)} ${Math.max(one.height, 1)}`} preserveAspectRatio="none" className="pointer-events-none absolute inset-0 size-full overflow-visible">
          {one.shape === "line" || one.shape === "arrow" ? (
            <>
              <line x1={0} y1={one.flip ? one.height : 0} x2={one.width} y2={one.flip ? 0 : one.height} stroke={one.stroke ?? "#111111"} strokeWidth={one.strokeWidth ?? 1} strokeLinecap="round" />
              {one.shape === "arrow" ? <polyline points={arrowhead(one)} fill="none" stroke={one.stroke ?? "#111111"} strokeWidth={one.strokeWidth ?? 1} strokeLinecap="round" strokeLinejoin="round" /> : null}
            </>
          ) : one.closed ? (
            <polygon points={(one.points ?? []).map(([x, y]) => `${x * one.width},${y * one.height}`).join(" ")} fill={one.fill ?? "none"} stroke={one.stroke ?? "none"} strokeWidth={one.strokeWidth ?? 1} strokeLinejoin="round" />
          ) : (
            <polyline points={(one.points ?? []).map(([x, y]) => `${x * one.width},${y * one.height}`).join(" ")} fill="none" stroke={one.stroke ?? "#111111"} strokeWidth={one.strokeWidth ?? 1} strokeLinejoin="round" strokeLinecap="round" />
          )}
        </svg>
      ) : null}
      {/* A component's set: its variants inside a dashed violet line, a hair on screen at any zoom, as Figma draws one. */}
      {one.set ? <div aria-hidden className="pointer-events-none absolute inset-0 rounded-[var(--r-sm)] border-dashed border-[var(--component)]" style={{ borderWidth: "calc(1px / var(--k, 1))" }} /> : null}
      {one.extras?.border ? (
        <div aria-hidden className="pointer-events-none absolute inset-0" style={{ borderStyle: one.extras.border.style, borderColor: one.extras.border.color, borderWidth: one.extras.border.widths.map((width) => `${width}px`).join(" "), borderRadius: "inherit" }} />
      ) : null}
      {hovered && !outline ? <HoverRing radius={one.shape === "ellipse" ? "50%" : one.radius} camera={camera} /> : null}
    </div>
  );
});

/** The line round the frame under the pointer: a hair on screen however far in or out, so it follows the zoom while it is there (and only then). */
export function HoverRing({ radius, camera }: { radius: string | number | undefined; camera: CanvasCamera }) {
  const scale = useSyncExternalStore(camera.subscribe, () => camera.target.scale, () => camera.target.scale);
  return <span aria-hidden className="pointer-events-none absolute inset-0" style={{ borderRadius: radius, outline: `${1 / scale}px solid var(--selection)`, outlineOffset: 0 }} />;
}

/** What a text is asked to do with the pointer: the same functions every render, so a text whose own props did not change is not drawn again (see `TextBox`). */
export type TextHandlers = {
  down: (event: React.PointerEvent, id: string) => void;
  menu: (event: React.MouseEvent, id: string) => void;
  move: (event: React.PointerEvent, id: string) => void;
  leave: (id: string) => void;
  up: (event: React.PointerEvent, id: string) => void;
  edit: (event: React.MouseEvent, id: string) => void;
  /** Its words are fitted to the width it was given, once they are there and each time they change. */
  fit: (id: string) => void;
  /** Hands over the element the words are in (null when it goes). */
  element: (id: string, element: HTMLElement | null) => void;
  /** A component drawn directly says how big it came out, in its own pixels (see `ComponentBox`). */
  measure: (id: string, width: number, height: number) => void;
};

/** A page that has nothing in it to point at: what a text answers, since it is not a page but words (see `TextBox`). */
export const NO_PAGE: FramePage = {
  anchorAt: async () => null,
  boxAt: async () => null,
  partAt: async () => null,
  fonts: async () => [],
  anchorOf: async () => null,
  capture: async () => null,
  scrollAt: () => undefined,
  spots: () => ({}),
  reveal: (_anchor, done) => {
    done(false);
    return () => undefined;
  },
  tree: async () => null,
  partOf: async () => null,
  editTarget: async () => null,
  snapshot: async () => null,
  dragStart: async () => "Dragging in place works on a live prototype for now.",
  dragMove: () => {},
  dragEnd: async () => null,
  boxOf: async () => null,
};

/** A token a layer is linked to, as the value it stands for (`--fs-14` is `var(--fs-14)`): only a custom property's name, whatever a saved canvas says. */
/** A typography style a layer is linked to (`body-14`): its size, weight, line height and spacing all come from the style's tokens. Only a name, whatever a saved canvas says. */
export const styleOf = (name: unknown) => (typeof name === "string" && /^[a-z0-9-]+$/.test(name) ? name : undefined);

export const linked = (name: unknown) => (typeof name === "string" && /^--[\w-]+$/.test(name) ? `var(${name})` : undefined);

export const TEXT_FACE = '-apple-system, BlinkMacSystemFont, "Segoe UI", system-ui, sans-serif';

/**
 * A text on the canvas, drawn as words in the canvas itself and not as a page of its own (a frame that loads `/canvas-layer.html`, then a copy of it in a shadow root, which
 * is what this was and what a design system with hundreds of labels could not afford). It looks as that page made it: the same face, line height and width rules. As
 * with `FrameBox`, it is only drawn again when something about it changed; everything from the rest of the canvas arrives as a plain value, and `scale` (which only a text with
 * a line round it cares about) is 1 for all others.
 */
export const TextBox = memo(function TextBox({ glide = false, id, piece, label, index, left, top, width, height, shown, arrived, chosen, outline, underlined, scale, unseen, untouchable, clip, handlers }: { glide?: boolean; id: string; piece: Piece; label: string; index: number; left: number; top: number; width: number; height: number; shown: boolean; arrived: boolean; chosen: boolean; outline: string | undefined; underlined: boolean; scale: number; unseen: boolean; untouchable: boolean; clip: string | undefined; handlers: TextHandlers }) {
  const { props } = piece;
  const [size, weight, lineHeight, tracking, wide] = [Number(props.size) || 24, Number(props.weight) || 400, Number(props.lineHeight), Number(props.letterSpacing), Number(props.w)];
  const style = styleOf(props.typeStyle);
  // Fitted to its width after it is drawn, and again when its words or style change; a width is first put on by the style, so it only has its height to find.
  useEffect(() => {
    const frame = requestAnimationFrame(() => handlers.fit(id));
    return () => cancelAnimationFrame(frame);
  }, [handlers, id, props]);
  return (
    <button
      type="button"
      data-screen=""
      data-screen-label={label}
      aria-label={label}
      aria-pressed={chosen}
      onPointerDown={(event) => handlers.down(event, id)}
      onContextMenu={(event) => handlers.menu(event, id)}
      onPointerMove={(event) => handlers.move(event, id)}
      onPointerLeave={() => handlers.leave(id)}
      onPointerUp={(event) => handlers.up(event, id)}
      onDoubleClick={(event) => handlers.edit(event, id)}
      style={{
        display: shown ? undefined : "none",
        left,
        top,
        width,
        height,
        outline: outline ? `${2 / scale}px solid ${outline}` : undefined,
        outlineOffset: 0,
        "--i": Math.min(index, 8),
        opacity: piece.opacity,
        background: piece.fill,
        borderRadius: piece.radius || undefined,
        overflow: piece.radius ? "hidden" : undefined,
        visibility: unseen ? "hidden" : undefined,
        pointerEvents: untouchable ? "none" : undefined,
        clipPath: clip,
      } as React.CSSProperties}
      className={`absolute block text-left outline-none ${arrived ? "" : "pointer-events-none"} ${glide ? GLIDE : ""}`}
    >
      {/* A flex box, so the words are the first thing in it and take their own height: in a block they would sit in a line of the box's own, and be moved by its baseline. */}
      <div aria-hidden className="pointer-events-none" style={{ display: "flex", alignItems: "flex-start", width: piece.width, height: piece.height, transform: `scale(${SCREEN_SCALE})`, transformOrigin: "top left", overflow: "clip" }}>
        <div
          ref={(element) => handlers.element(id, element)}
          data-theme={props.theme === "dark" || props.theme === "light" ? props.theme : undefined}
          style={{
            display: "inline-block",
            // The face a snapshot was taken in, by its own stack (a copy brings the page's `@font-face` rules, so the studio has it), else the studio's own.
            fontFamily: typeof props.fontFace === "string" && props.fontFace ? props.fontFace : props.family === "marist" ? '"ABC Marist", Georgia, serif' : '"ABC Diatype", -apple-system, BlinkMacSystemFont, system-ui, sans-serif',
            fontStyle: props.italic ? "italic" : undefined,
            textDecoration: typeof props.decoration === "string" ? props.decoration : undefined,
            textShadow: typeof props.textShadow === "string" ? props.textShadow : undefined,
            fontSize: style ? `var(--type-${style}-size)` : (linked(props.sizeVar) ?? size),
            fontWeight: style ? `var(--type-${style}-weight)` : weight,
            lineHeight: style ? `var(--type-${style}-leading)` : (linked(props.leadingVar) ?? (lineHeight ? lineHeight / 100 : 1.3)),
            // No tracking of its own is none, as in the field it is typed in; left unset it would take the studio's own (-1%) from the page.
            letterSpacing: style ? `var(--type-${style}-tracking)` : (linked(props.trackingVar) ?? (tracking ? `${tracking / 100}em` : 0)),
            color: String(props.color ?? "#111111"),
            textAlign: props.align as React.CSSProperties["textAlign"],
            // With a width it wraps there; without, it is as wide as its words (a line break is only where one was typed).
            width: wide || undefined,
            maxWidth: "none",
            whiteSpace: wide ? "pre-wrap" : "pre",
            overflowWrap: "anywhere",
            WebkitFontSmoothing: "auto",
          }}
        >
          {String(props.text ?? "") || "Text"}
        </div>
      </div>
      {piece.stroke ? <div aria-hidden className="pointer-events-none absolute inset-0" style={{ border: `${piece.strokeWidth ?? SCREEN_SCALE}px solid ${piece.stroke}`, borderRadius: piece.radius || undefined }} /> : null}
      {/* A text pointed at (and not selected) is marked by a line under it, at the baseline of its last line, not a box: the box is for when it is selected. */}
      {underlined ? <div aria-hidden className="pointer-events-none absolute inset-x-0 bg-[var(--selection)]" style={{ top: height - size * 0.2 * SCREEN_SCALE, height: 1 / scale }} /> : null}
      {/* A layer of the canvas's own over the words, so a swipe lands on the canvas and never on something inside. */}
      <span aria-hidden className="absolute inset-0" />
    </button>
  );
});

/**
 * A component of the studio's own, drawn on the studio's own canvas as the component itself: the `Button` in `components/ui/button.tsx`, in this page, scaled like everything
 * else. It was a page of its own (a frame loading `/studio-stage`, which is a whole copy of the app, then a copy of that read into a shadow root): a canvas of components
 * waited on dozens of those and ran a React for each. Here there is nothing to load, and it is drawn again only when something about it changed, as `FrameBox` and `TextBox`
 * are.
 *
 *  - Its theme is its own: `data-theme` puts the light or the dark tokens on it (see `theme.css`), so a light and a dark one can sit side by side.
 *  - It is set up as the page it would be on (face, size, spacing, colour), not as whatever the canvas around it has.
 *  - It is as big as it comes out, and says so; a size it was given (`fixedWidth`, `fixedHeight`) is put on it and it fills that.
 *  - It is a picture to the canvas: nothing in it takes the pointer, so a press lands on the layer.
 */
export const ComponentBox = memo(function ComponentBox({ glide = false, id, piece, entry, label, index, left, top, width, height, shown, chosen, outline, unseen, untouchable, clip, handlers }: { glide?: boolean; id: string; piece: Piece; entry: StageEntry; label: string; index: number; left: number; top: number; width: number; height: number; shown: boolean; chosen: boolean; outline: string | undefined; unseen: boolean; untouchable: boolean; clip: string | undefined; handlers: TextHandlers }) {
  const { theme, ...given } = piece.props;
  const measured = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const node = measured.current;
    if (!node) return undefined;
    // Handed over, so what it is made of can be read (Detach instance).
    handlers.element(id, node);
    const report = () => handlers.measure(id, Math.ceil(node.offsetWidth), Math.ceil(node.offsetHeight));
    report();
    const watch = new ResizeObserver(report);
    watch.observe(node);
    return () => {
      watch.disconnect();
      handlers.element(id, null);
    };
  }, [handlers, id]);
  return (
    // Not a button, since what is in it may be one.
    <div
      role="button"
      tabIndex={0}
      data-screen=""
      data-screen-label={label}
      aria-label={label}
      aria-pressed={chosen}
      onPointerDown={(event) => handlers.down(event, id)}
      onContextMenu={(event) => handlers.menu(event, id)}
      onPointerMove={(event) => handlers.move(event, id)}
      onPointerLeave={() => handlers.leave(id)}
      onPointerUp={(event) => handlers.up(event, id)}
      onDoubleClick={(event) => handlers.edit(event, id)}
      style={{
        display: shown ? undefined : "none",
        left,
        top,
        width,
        height,
        outline,
        outlineOffset: 0,
        "--i": Math.min(index, 8),
        opacity: piece.opacity,
        background: piece.fill,
        borderRadius: piece.radius || undefined,
        overflow: piece.radius ? "hidden" : undefined,
        visibility: unseen ? "hidden" : undefined,
        pointerEvents: untouchable ? "none" : undefined,
        clipPath: clip,
      } as React.CSSProperties}
      className={`absolute block text-left outline-none ${glide ? GLIDE : ""}`}
    >
      <div aria-hidden inert className="pointer-events-none" style={{ width: piece.width, height: piece.height, transform: `scale(${SCREEN_SCALE})`, transformOrigin: "top left", overflow: "clip" }}>
        <div
          ref={measured}
          data-theme={theme === "dark" || theme === "light" ? theme : undefined}
          className={`inline-block ${piece.fixedWidth ? "[&>*]:!w-full" : ""} ${piece.fixedHeight ? "[&>*]:!h-full" : ""}`}
          style={{
            width: piece.fixedWidth || undefined,
            height: piece.fixedHeight || undefined,
            color: "var(--foreground)",
            fontFamily: "var(--font-family)",
            fontSize: "var(--fs-16)",
            fontWeight: 400,
            lineHeight: "var(--leading-normal)",
            letterSpacing: "var(--tracking-normal)",
          }}
        >
          {entry.render({ ...entry.props, ...given })}
        </div>
      </div>
      {piece.stroke ? <div aria-hidden className="pointer-events-none absolute inset-0" style={{ border: `${piece.strokeWidth ?? SCREEN_SCALE}px solid ${piece.stroke}`, borderRadius: piece.radius || undefined }} /> : null}
      {/* A layer of the canvas's own over it, so a press lands on the canvas and never on something inside. */}
      <span aria-hidden className="absolute inset-0" />
    </div>
  );
});
