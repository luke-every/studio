"use client";

import { DEVICES } from "@/lib/phone";
import { deviceIcons } from "../view-menu";
import { IconButton, controlOn } from "@/components/ui/button";
import { StopIcon, ChevronDownIcon, PointerIcon, TextIcon } from "@/components/shell/nav-icons";
import { MotionPopover } from "@/components/motion";
import { ControlsPanel } from "@/components/prototype/controls-panel";
import { FlowViewer } from "../flow-viewer";
import { ToolGroup } from "../tool-group";
import { FRAME_OPTIONS, SHAPE_OPTIONS } from "./tool-options";
import { CanvasShape } from "@/lib/canvas-saved";
import { FlowsButton } from "../flow-routes";
import { CanvasPlayButton } from "../canvas-play-button";
import type { CommentsUi } from "@/components/prototype/comment-parts";
import type { CanvasFrame, Piece } from "@/lib/canvas-saved";
import type { Device } from "@/lib/phone";
import { noteText, type NoteDraft } from "@/lib/flow-notes";
import type { RecordedFlow } from "@/lib/recorded-flows";
import type { ControlValues } from "@/lib/controls";

/** The tools along the bottom, as in Figma. */
export function CanvasToolbar({ slug, adjustable, adjustableOn, bar, base, bringIntoView, comments, deleteFlow, deviceOfFlow, flowOf, framing, framingKind, interact, isolated, keepState, moving, optionsOpen, pickFraming, pickShape, pieces, placeDevice, placeFlow, placing, prototypeControls, recordable, recordedCount, setFraming, setOptionsOpen, setPenned, setShape, setShaping, setSketch, setTexting, setUsing, setViewing, shapeKind, shapes, shaping, stickies, stickyTool, texting, tools, uiHidden, usingId, viewOnly, viewToggle, viewing }: {
  adjustable: { controls: ({ type: "choice"; options: { value: string; label: string; }[]; default: string; id: string; label: string; variants?: boolean | undefined; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "toggle"; value: string; default: boolean; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "range"; min: number; max: number; step: number; default: number; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "multi"; options: { value: string; label: string; }[]; default: string[]; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; })[]; } | null;
  adjustableOn: boolean;
  bar: React.ReactNode;
  base: string;
  bringIntoView: (world: { x: number; y: number; width: number; height: number; }) => void;
  comments: CommentsUi | undefined;
  deleteFlow: (section: CanvasFrame) => void;
  deviceOfFlow: (section: CanvasFrame | null | undefined) => Device;
  flowOf: (section: CanvasFrame) => RecordedFlow;
  framing: boolean;
  framingKind: "frame" | "section";
  interact: { id: string; open: boolean; } | null;
  isolated: { key: string; view: { x: number; y: number; scale: number; }; } | null;
  keepState: (id: string) => void;
  moving: boolean;
  optionsOpen: boolean;
  pickFraming: (kind: "frame" | "section", chosen?: boolean) => void;
  pickShape: (kind: CanvasShape, chosen?: boolean) => void;
  pieces: Piece[];
  placeDevice: (on: Device) => void;
  placeFlow: (made: RecordedFlow, existing?: CanvasFrame | undefined, on?: Device | undefined) => string[];
  /** The prototype's slug, for the notes written when a flow is made. */
  slug?: string;
  placing: boolean;
  prototypeControls: { controls: { controls: ({ type: "choice"; options: { value: string; label: string; }[]; default: string; id: string; label: string; variants?: boolean | undefined; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "toggle"; value: string; default: boolean; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "range"; min: number; max: number; step: number; default: number; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "multi"; options: { value: string; label: string; }[]; default: string[]; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; })[]; }; values: ControlValues; onChange: (id: string, value: string) => void; } | null | undefined;
  recordable: boolean;
  recordedCount: number;
  setFraming: React.Dispatch<React.SetStateAction<boolean>>;
  setOptionsOpen: (on: boolean | ((was: boolean) => boolean)) => void;
  setPenned: React.Dispatch<React.SetStateAction<{ x: number; y: number; }[]>>;
  setShape: React.Dispatch<React.SetStateAction<string | null>>;
  setShaping: React.Dispatch<React.SetStateAction<CanvasShape | null>>;
  setSketch: React.Dispatch<React.SetStateAction<{ x: number; y: number; x2: number; y2: number; } | null>>;
  setTexting: React.Dispatch<React.SetStateAction<boolean>>;
  setUsing: React.Dispatch<React.SetStateAction<string | null>>;
  setViewing: React.Dispatch<React.SetStateAction<{ at: number; section: CanvasFrame | null; } | null>>;
  shapeKind: CanvasShape;
  shapes: CanvasFrame[];
  shaping: CanvasShape | null;
  stickies: boolean;
  stickyTool: React.JSX.Element;
  texting: boolean;
  tools: React.ReactNode;
  uiHidden: boolean;
  usingId: string | null;
  viewOnly: boolean;
  viewToggle: React.ReactNode;
  viewing: { at: number; section: CanvasFrame | null; } | null;
}) {
  // The notes accepted for a flow, kept as notes for the developers on the screens it has just been given: each on the screen it was written for, pinned to the element that was tapped.
  const keepNotes = async (made: RecordedFlow, ids: string[], notes: NoteDraft[]) => {
    for (const note of notes) {
      const at = made.screens.findIndex((one) => one.id === note.screen);
      const screen = made.screens[at];
      const flowScreen = ids[at];
      if (!screen || !flowScreen || !comments) continue;
      const query = new URLSearchParams(screen.params).toString();
      const path = (() => {
        try {
          const address = new URL(screen.url, "http://studio.local");
          // A prototype on its own server is reached as `?go=<its path>`.
          return address.searchParams.get("go") ?? address.pathname;
        } catch {
          return "/";
        }
      })();
      // One after the other: they are all saved to the same file.
      await comments.onAdd(
        noteText(note),
        { screen: path, state: query ? `?${query}` : "", selector: note.selector, flowScreen, steps: screen.steps.slice(-5).map((step) => ({ selector: step.click })), x: 0.5, y: 0.5, fx: 0.5, fy: 0.5 },
        "",
        // On no device in particular: the flow's screens are drawn as pieces of the canvas, which are not any one of them.
        "",
        true,
      );
    }
  };
  return (
    <>
      <div
        inert={!!interact || uiHidden}
        style={{ zIndex: "var(--z-sticky)" }}
        // A press on the bar is not a press on the canvas: letting go of one would count as a tap there, and let go of the selection the bar is about.
        onPointerDown={(event) => event.stopPropagation()}
        onPointerUp={(event) => event.stopPropagation()}
        data-ui=""
        className={`pointer-events-none absolute inset-x-0 bottom-4 flex cursor-default flex-col items-center gap-2 transition-opacity duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${interact || uiHidden ? "opacity-0" : ""}`}
      >
        <div
          inert={!framing || framingKind !== "frame"}
          role="group"
          aria-label="Frame sizes"
          className={`flex origin-bottom items-stretch gap-1 rounded-[var(--r-tile)] border border-border bg-surface-elevated p-1 shadow-floating transition-[opacity,translate,scale] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none ${framing && framingKind === "frame" ? "pointer-events-auto" : "pointer-events-none translate-y-2 scale-95 opacity-0"}`}
        >
          {DEVICES.map((on) => {
            const Icon = deviceIcons[on.id];
            return (
              <button
                key={on.id}
                type="button"
                onClick={() => placeDevice(on)}
                className="flex min-w-32 items-center gap-2.5 rounded-[var(--r-control)] px-3 py-2 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset"
              >
                <Icon className="size-5 shrink-0 text-foreground-muted" />
                <span className="flex flex-col gap-0.5">
                  <span className="text-11 font-medium text-foreground">{on.name}</span>
                  <span className="text-11 text-foreground-subtle">{`${on.width} × ${on.height}`}</span>
                </span>
              </button>
            );
          })}
        </div>
        {usingId ? (
          <div role="toolbar" aria-label="Interacting" className="pointer-events-auto flex items-center gap-1 rounded-[var(--r-tile)] border border-border bg-surface-elevated p-1 shadow-floating">
            <IconButton tooltipSide="above" label="Stop interacting (⌘I)" variant="ghost" className="gap-1.5 px-3" onClick={() => setUsing(null)}>
              <StopIcon className="size-[1.125rem]" />
              <span>Stop</span>
            </IconButton>
            {adjustableOn && adjustable && prototypeControls ? (
              <MotionPopover
                open={optionsOpen}
                onClose={() => setOptionsOpen(false)}
                above
                align="end"
                className="w-72"
                trigger={
                  <IconButton label="Options" tooltip={false} variant="ghost" className="gap-1.5 px-3" aria-haspopup="menu" aria-expanded={optionsOpen} onClick={() => setOptionsOpen((on) => !on)}>
                    <span>Options</span>
                    <ChevronDownIcon className="size-3.5 text-foreground-subtle" />
                  </IconButton>
                }
              >
                <div className="max-h-[60dvh] overflow-y-auto p-3">
                  <ControlsPanel controls={adjustable} values={prototypeControls.values} onChange={prototypeControls.onChange} />
                </div>
              </MotionPopover>
            ) : null}
            {/* What the page is in now can be kept as a screen of its own beside this one. It is the one primary action here, and it is there from the first press. */}
            {!viewOnly && usingId ? (
              <>
                <span aria-hidden className="mx-1 h-5 w-px bg-border" />
                <span aria-live="polite" className="px-2 text-12 tabular-nums text-foreground-muted">
                  {recordedCount === 0 ? "Press something" : `${recordedCount} ${recordedCount === 1 ? "press" : "presses"}`}
                </span>
                <IconButton tooltip={false} label="Keep state" variant="primary" className="gap-1.5 px-3" disabled={recordedCount === 0} onClick={() => keepState(usingId)}>
                  <span>Keep state</span>
                </IconButton>
              </>
            ) : null}
          </div>
        ) : null}
        {viewing ? <FlowViewer key={viewing.at} open flow={viewing.section ? flowOf(viewing.section) : null} prototype={base} device={deviceOfFlow(viewing.section)} devices={DEVICES} onClose={() => setViewing(null)} slug={slug} onSave={(made, on, notes) => { const ids = placeFlow(made, viewing.section ?? undefined, on); setViewing(null); if (notes.length) void keepNotes(made, ids, notes); }} onDelete={viewing.section && !viewOnly ? () => { deleteFlow(viewing.section!); setViewing(null); } : undefined} /> : null}
        <div role="toolbar" aria-label="Canvas tools" inert={!!usingId} style={usingId ? { display: "none" } : undefined} className="pointer-events-auto flex items-center gap-3 rounded-[var(--r-control)] border border-border bg-surface-elevated p-1 shadow-floating [&_button:not([role=radio])]:rounded-[var(--r-xl)] [&_button:not([role=radio],[aria-haspopup])]:min-w-8 [&_button:not([role=radio],[aria-haspopup])]:px-2">
          <div className="flex items-center gap-1">
          <IconButton
            tooltipSide="above"
            label="Move (V)"
            variant="ghost"
            aria-pressed={moving}
            className={moving ? controlOn : ""}
            onClick={() => {
              // Moving is what is left when nothing else is in hand, comments included.
              if (placing) comments?.onLeave();
              setSketch(null);
              setFraming(false);
              setTexting(false);
              setShaping(null);
              setPenned([]);
            }}
          >
            <PointerIcon className="size-[1.125rem]" />
          </IconButton>
          {viewOnly ? null : (
            <ToolGroup
              options={FRAME_OPTIONS}
              current={framingKind}
              active={framing}
              onActivate={() => pickFraming(framingKind)}
              onChoose={(id) => pickFraming(id as "frame" | "section", true)}
            />
          )}
          {viewOnly && stickies ? stickyTool : null}
          {viewOnly ? null : (
            <>
              {tools}
              <IconButton
                tooltipSide="above"
                label="Text (T)"
                variant="ghost"
                aria-pressed={texting}
                className={texting ? controlOn : ""}
                onClick={() => {
                  setShape(null);
                  setSketch(null);
                  setFraming(false);
                  setShaping(null);
                  setPenned([]);
                  setTexting((on) => !on);
                }}
              >
                <TextIcon className="size-[1.125rem]" />
              </IconButton>
              <ToolGroup
                options={SHAPE_OPTIONS}
                current={shapeKind}
                active={!!shaping && shaping !== "path" && shaping !== "sticky"}
                onActivate={() => pickShape(shapeKind)}
                onChoose={(id) => pickShape(id as CanvasShape, true)}
              />
              {stickyTool}
            </>
          )}
          </div>
          {recordable && !isolated ? (
            <>
              <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
              <FlowsButton
                flows={shapes.filter((one) => one.section).flatMap((one) => { const count = pieces.filter((piece) => piece.parent === one.id && piece.kind === "state").length; return count ? [{ id: one.id, name: one.name, count }] : []; })}
                onNew={() => setViewing({ at: Date.now(), section: null })}
                onOpen={(id) => {
                  const one = shapes.find((shape) => shape.id === id);
                  if (!one) return;
                  bringIntoView({ x: one.x, y: one.y, width: one.width, height: one.height });
                  setViewing({ at: Date.now(), section: one });
                }}
              />
              <CanvasPlayButton />
            </>
          ) : (
            // Where flows can't be recorded (a canvas only looked at), Play still has its place in the bar.
            <>
              <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
              <CanvasPlayButton />
            </>
          )}
          {bar ? (
            <>
              <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
              <div className="flex items-center gap-1">{bar}</div>
            </>
          ) : null}
          {viewToggle ? (
            <>
              <span aria-hidden className="h-5 w-px shrink-0 bg-border" />
              <div className="flex items-center [--toggle-radius:var(--r-xl)]">{viewToggle}</div>
            </>
          ) : null}
        </div>
      </div>
    </>
  );
}
