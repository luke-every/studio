"use client";

import { INTERACT } from "./constants";
import { barsOf } from "@/lib/phone";
import { MotionPopover } from "@/components/motion";
import { IconButton } from "@/components/ui/button";
import { ChevronDownIcon } from "@/components/shell/nav-icons";
import { ControlsPanel } from "@/components/prototype/controls-panel";
import { embedded } from "@/lib/controls";
import { withParams } from "@/lib/flow";
import { watchScrolled } from "../frame-page";
import { InAppChrome } from "../in-app-chrome";
import type { Device, InApp } from "@/lib/phone";
import type { Part } from "@/lib/edit-part";
import type { DragMove } from "@/lib/drag-move";
import type { ControlValues } from "@/lib/controls";
import type { Box } from "./helpers";

/** A screen opened to be used, in the middle of the canvas over a scrim, with Done above it. */
export function InteractOverlay({ base, closeInteract, controls, copyOf, copyToCanvas, fit, inApp, interact, loadedId, picking, previewControls, previewFrame, previewOptions, scrolledDown, setLoadedId, setPreviewOptions, setScrolledDown, shownId, size, standing, stopWatching, viewOnly, zoom }: {
  base: string;
  closeInteract: () => void;
  controls: ((info: { scale: number | null; device?: Device | undefined; }) => React.ReactNode) | undefined;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  copyToCanvas: () => void;
  fit: boolean;
  inApp: InApp | undefined;
  interact: { id: string; open: boolean; } | null;
  loadedId: string | null;
  picking: { target: Part | null; onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null | undefined) => void; onText: (part: Part, text: string) => void; onRemove?: ((part: Part) => void) | undefined; onMove?: ((move: DragMove) => void) | undefined; onRefuse?: ((why: string) => void) | undefined; busy: boolean; onPage: () => void; } | undefined;
  previewControls: { controls: { controls: ({ type: "choice"; options: { value: string; label: string; }[]; default: string; id: string; label: string; variants?: boolean | undefined; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "toggle"; value: string; default: boolean; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "range"; min: number; max: number; step: number; default: number; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; } | { type: "multi"; options: { value: string; label: string; }[]; default: string[]; id: string; label: string; param?: string | undefined; when?: { control: string; is: string; } | undefined; })[]; }; values: ControlValues; onChange: (id: string, value: string) => void; } | null;
  previewFrame: React.RefObject<HTMLIFrameElement | null>;
  previewOptions: boolean;
  scrolledDown: boolean;
  setLoadedId: React.Dispatch<React.SetStateAction<string | null>>;
  setPreviewOptions: React.Dispatch<React.SetStateAction<boolean>>;
  setScrolledDown: React.Dispatch<React.SetStateAction<boolean>>;
  shownId: string | null;
  size: { width: number; height: number; } | null;
  standing: (id: string) => Box;
  stopWatching: React.RefObject<(() => void) | undefined>;
  viewOnly: boolean;
  zoom: number;
}) {
  return (
    <>
      {shownId && size
        ? (() => {
            const copy = copyOf.get(shownId);
            if (!copy) return null;
            // Opened at its own device's size, whichever the main view is on.
            const { screen, device } = copy;
            const open = interact?.open ?? false;
            const ready = loadedId === screen.id;
            // On a phone it fills the view. Elsewhere it is the chosen device at the chosen size, as in the prototype's own view:
            // fitted to the room, or at its zoom and never bigger than the room, in the middle.
            const narrow = size.width < 640;
            const margin = narrow ? 0 : INTERACT.margin;
            const room = { width: size.width - margin * 2, height: size.height - INTERACT.top - margin };
            const most = Math.min(room.width / device.width, room.height / device.height);
            const scale = fit ? most : Math.min(zoom, most);
            // What the page is laid out at, before it is scaled: the device, or on a phone the whole view.
            const page = narrow ? room : { width: device.width, height: device.height };
            const drawn = narrow ? room : { width: device.width * scale, height: device.height * scale };
            const to: Box = { left: (size.width - drawn.width) / 2, top: INTERACT.top + (room.height - drawn.height) / 2, ...drawn };
            const standingNow = standing(shownId);
            // Closed, it is back where it stood on the canvas, wherever the canvas has got to.
            const shell = open ? to : standingNow;
            // Only a phone is opened in an app; its bars, in the page's pixels and in the drawing's.
            const chrome = device.kind === "phone" && inApp && inApp.id !== "none" ? inApp : null;
            const inBars = chrome ? barsOf(chrome, device, scrolledDown) : { top: 0, bottom: 0 };
            const bars = chrome ? { top: inBars.top * (page.width / chrome.width), bottom: inBars.bottom * (page.width / chrome.width) } : { top: 0, bottom: 0 };
            // Only while it is open (or opening, or closing) does it travel: kept ready, it follows the canvas exactly.
            const motion = interact ? { transitionDuration: "var(--dur-deliberate)", transitionTimingFunction: "var(--curve-spatial)" } : { transitionProperty: "none" };
            const fade = { opacity: open ? 1 : 0, transition: "opacity var(--dur-deliberate) var(--curve-standard)" };
            return (
              <div
                // One for a screen, not for each copy of it: the same page, so going from one device's copy to another's resizes it and doesn't load it again.
                key={screen.id}
                data-interacting
                // Nothing here is the canvas's: a press or a double-click on the scrim must not pan it or zoom it to where it landed.
                onPointerDown={(event) => event.stopPropagation()}
                onPointerUp={(event) => event.stopPropagation()}
                onPointerMove={(event) => event.stopPropagation()}
                onDoubleClick={(event) => event.stopPropagation()}
                className={`absolute inset-0 z-[var(--z-sticky)] ${interact ? "" : "pointer-events-none invisible"}`}
              >
                {/* Only while it is open: a blurred layer left over the canvas is one more layer for the browser to composite, which is what makes scaled pages soft in Safari. */}
                {interact ? (
                  <>
                    <div onClick={closeInteract} style={fade} className="absolute inset-0 bg-[var(--scrim)] backdrop-blur-sm" />
                    <div style={{ height: INTERACT.top, ...fade }} // Above the screen beneath it, so a menu opened from here hangs over the screen and not behind it.
                      className="pointer-events-none absolute inset-x-0 top-0 z-[var(--z-raised)] grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center px-4">
                      {/* The prototype's options, and the page as it is with them put on the canvas. */}
                      <div className="pointer-events-auto flex items-center gap-1 [grid-column:1] justify-self-start">
                        {previewControls ? (
                          <MotionPopover
                            open={previewOptions}
                            onClose={() => setPreviewOptions(false)}
                            align="start"
                            className="w-72"
                            trigger={
                              <IconButton label="Options" tooltip={false} className="gap-1.5 px-3" aria-haspopup="menu" aria-expanded={previewOptions} onClick={() => setPreviewOptions((on) => !on)}>
                                <span>Options</span>
                                <ChevronDownIcon className="size-3.5 text-foreground-subtle" />
                              </IconButton>
                            }
                          >
                            <div className="max-h-[60dvh] overflow-y-auto p-3">
                              <ControlsPanel controls={previewControls.controls} values={previewControls.values} onChange={previewControls.onChange} />
                            </div>
                          </MotionPopover>
                        ) : null}
                        {!viewOnly ? (
                          <IconButton tooltip={false} label="Copy to canvas" className="px-3" onClick={copyToCanvas}>
                            <span>Copy to canvas</span>
                          </IconButton>
                        ) : null}
                      </div>
                      {/* Picking a phone makes no sense on a phone. */}
                      <div className="pointer-events-auto hidden flex-nowrap items-center justify-center gap-2 whitespace-nowrap [grid-column:2] sm:flex [&>*]:shrink-0">{controls?.({ scale, device })}</div>
                      <IconButton className="pointer-events-auto [grid-column:3] justify-self-end" onClick={closeInteract}>
                        Done
                      </IconButton>
                    </div>
                  </>
                ) : null}
                <div
                  // Open, it is centred on the canvas as it is at this moment, not as it was last measured (which waits for the room
                  // to settle): with the side panel closing at the same time, it travels to the middle of the room that is opening up, in step with it.
                  style={{ ...shell, ...(open ? { left: `calc(50% - ${to.width / 2}px)` } : {}), ...(interact ? { transitionProperty: "left, top, width, height" } : {}), ...motion }}
                  className={`absolute overflow-hidden rounded-[var(--r-device)] ${ready ? "bg-surface shadow-[var(--elev-overlay)]" : ""}`}
                >
                  {/* The page and the app's bars are laid out together at the page's own size, and scaled as one. */}
                  <div
                    style={{
                      width: page.width,
                      height: page.height,
                      // Drawn as small as the screen on the canvas, and growing to its own size with the box around it.
                      transform: `scale(${open ? to.width / page.width : standingNow.width / page.width})`,
                      transformOrigin: "0 0",
                      ...(interact ? { transitionProperty: "transform, opacity" } : { transitionProperty: "none" }),
                      transitionDuration: interact ? "var(--dur-deliberate)" : undefined,
                      transitionTimingFunction: interact ? "var(--curve-spatial)" : undefined,
                      opacity: ready ? 1 : 0,
                    }}
                    className="absolute left-0 top-0"
                  >
                    <iframe
                      ref={(element) => {
                        previewFrame.current = element;
                      }}
                      src={embedded(withParams(screen.url ?? base, screen.params))}
                      title={screen.name}
                      onLoad={(event) => {
                        setLoadedId(screen.id);
                        picking?.onPage();
                        stopWatching.current?.();
                        setScrolledDown(false);
                        stopWatching.current = watchScrolled(event.currentTarget, setScrolledDown);
                      }}
                      // Laid out in what the bars leave, and following them as Safari's grows and shrinks.
                      style={{ top: bars.top, height: page.height - bars.top - bars.bottom }}
                      className="absolute left-0 block w-full border-0 bg-surface transition-[top,height] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none"
                      sandbox="allow-scripts allow-forms allow-popups allow-modals allow-same-origin"
                    />
                    {chrome ? (
                      <>
                        <InAppChrome app={chrome} minimized={scrolledDown} compact={!!device.homeButton} height={inBars.top} k={page.width / chrome.width} edge="top" />
                        <InAppChrome app={chrome} minimized={scrolledDown} compact={!!device.homeButton} height={inBars.bottom} k={page.width / chrome.width} edge="bottom" />
                      </>
                    ) : null}
                  </div>
                </div>
              </div>
            );
          })()
        : null}
    </>
  );
}
