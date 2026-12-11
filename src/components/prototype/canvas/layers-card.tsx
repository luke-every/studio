"use client";

import { LAYERS_MIN, LAYERS_MAX, LAYERS_KEY } from "./constants";
import { LayersPanel } from "../layers-panel";
import { useState } from "react";

import { ComponentsList, type Components } from "./components-list";
import { FlowsList, SectionTitle, type FlowRow } from "./flows-list";
import { childrenIn } from "@/lib/page-tree";
import type { HoverStore } from "@/lib/hover-store";
import type { LayerRow } from "@/components/prototype/layers-panel";
import type { PageTree } from "@/lib/page-tree";

/** The card at the top left: the version, closing the canvas, and the layers when open. */
export function LayersCard({ components, stage, flows, onOpenFlow, renameAsk, docked, hover, hoverRow, layerRows, layersOpen, layersWidth, moveLayer, renameLayer, resizeLayersRef, selectLayer, setFolded, setLayersWidth, setUnfolded, toggleLayer, topLeft, trees, uiHidden, viewOnly }: {
  /** The components the prototype changes, listed between the flows and the layers (Dev view). */
  components?: Components;
  /** The prototype and the address of its dev server, for drawing one of its components alone. */
  stage?: { slug: string; base?: string; built?: boolean };
  /** The flows of the canvas, listed above the layers (Dev view). */
  flows?: FlowRow[];
  onOpenFlow?: (id: string) => void;
  /** Counted up to rename the selected layer (⌘R). */
  renameAsk: number;
  docked: boolean;
  hover: HoverStore;
  hoverRow: (row: LayerRow | null) => void;
  layerRows: () => LayerRow[];
  layersOpen: boolean;
  layersWidth: number;
  moveLayer: (drag: LayerRow, target: LayerRow, where: "before" | "after" | "into") => void;
  renameLayer: (id: string, name: string) => void;
  resizeLayersRef: React.RefObject<{ x: number; width: number; } | null>;
  selectLayer: (row: LayerRow, shift: boolean) => Promise<void>;
  setFolded: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  setLayersWidth: React.Dispatch<React.SetStateAction<number>>;
  setUnfolded: React.Dispatch<React.SetStateAction<ReadonlySet<string>>>;
  toggleLayer: (row: LayerRow, what: "hidden" | "locked") => void;
  topLeft: React.ReactNode | ((docked: boolean) => React.ReactNode);
  trees: Record<string, PageTree>;
  uiHidden: boolean;
  viewOnly: boolean;
}) {
  // With flows above them (Dev view), the layers have a title of their own, start folded, and either section folds away.
  const [flowsOpen, setFlowsOpen] = useState(true);
  const [componentsOpen, setComponentsOpen] = useState(true);
  const [layersFolded, setLayersFolded] = useState(true);
  const titled = (!!flows?.length && !!onOpenFlow) || !!components?.changed.length || !!components?.used.length;
  return (
    <>
      <div data-ui="" className={`pointer-events-none absolute z-[var(--z-raised)] hidden cursor-default flex-col items-start transition-[top,left,bottom] duration-[var(--dur-standard)] ease-[var(--curve-standard)] sm:flex ${docked ? "inset-y-0 left-0" : "bottom-16 left-4 top-4"} ${!topLeft && !layersOpen ? "!hidden" : ""}`}>
        <div
          inert={uiHidden}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
          style={docked ? { width: `clamp(var(--layers-min-width), ${layersWidth}px, var(--layers-max-width))` } : undefined}
          className={`pointer-events-auto relative flex max-h-full flex-col border-border bg-surface-elevated transition-[opacity,border-radius] duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${docked ? "h-full rounded-none border-r" : "rounded-[var(--r-tile)] border shadow-floating"} ${uiHidden ? "pointer-events-none opacity-0" : ""}`}
        >
          {docked ? (
            // Its right edge is the handle: drag it right for a wider panel, left for a narrower one.
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the layers"
              aria-valuemin={LAYERS_MIN}
              aria-valuemax={LAYERS_MAX}
              aria-valuenow={layersWidth}
              className="absolute inset-y-0 -right-1 z-[var(--z-raised)] w-2 cursor-ew-resize touch-none"
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                resizeLayersRef.current = { x: event.clientX, width: layersWidth };
              }}
              onPointerMove={(event) => {
                const start = resizeLayersRef.current;
                if (start) setLayersWidth(Math.min(LAYERS_MAX, Math.max(LAYERS_MIN, Math.round(start.width + event.clientX - start.x))));
              }}
              onPointerUp={() => {
                resizeLayersRef.current = null;
                try {
                  window.localStorage.setItem(LAYERS_KEY, String(layersWidth));
                } catch {
                  // Not kept: it is the width for now.
                }
              }}
            />
          ) : null}
          {topLeft ? (
            <div className="flex shrink-0 items-center gap-1 p-1.5">
              {typeof topLeft === "function" ? topLeft(docked) : topLeft}
            </div>
          ) : null}
          {layersOpen && flows?.length && onOpenFlow ? <FlowsList rows={flows} onOpen={onOpenFlow} open={flowsOpen} onToggle={() => setFlowsOpen((now) => !now)} /> : null}
          {layersOpen && components && stage && (components.changed.length || components.used.length) ? <ComponentsList components={components} stage={stage} open={componentsOpen} onToggle={() => setComponentsOpen((now) => !now)} /> : null}
          {layersOpen && titled ? <SectionTitle title="Layers" open={!layersFolded} onToggle={() => setLayersFolded((now) => !now)} rule /> : null}
          {layersOpen && !(titled && layersFolded) ? (
            <div className={`min-h-0 flex-1 overflow-hidden ${titled ? "" : "border-t border-divider"}`}>
          <LayersPanel
            renameAsk={renameAsk}
            rows={layerRows()}
            onSelect={selectLayer}
            onRename={(row, name) => !viewOnly && renameLayer(row.id, name)}
            onToggle={(...asked) => !viewOnly && toggleLayer(...asked)}
            onMove={(...asked) => !viewOnly && moveLayer(...asked)}
            onHover={hoverRow}
            hover={hover}
            onFold={(row, all) => {
              const toggle = (now: ReadonlySet<string>, key: string) => (now.has(key) ? new Set([...now].filter((id) => id !== key)) : new Set(now).add(key));
              if (row.kind === "frame") return setFolded((now) => toggle(now, row.id));
              const whole = row.kind === "screen" || row.kind === "component";
              const copy = whole ? row.id : row.copy;
              const tree = copy ? trees[copy] : undefined;
              const keyOf = (ix: number) => `node:${copy}:${tree?.selector[ix]}`;
              if (!all || !copy || !tree) return setUnfolded((now) => toggle(now, whole ? `screen:${row.id}` : keyOf(row.ix!)));
              // With alt, everything inside goes the way this one does: all open, or all closed.
              const keys: string[] = whole ? [`screen:${copy}`] : [];
              const gather = (ix: number) => {
                keys.push(keyOf(ix));
                for (const kid of childrenIn(tree, ix)) gather(kid);
              };
              for (const top of whole ? childrenIn(tree, -1) : [row.ix!]) gather(top);
              setUnfolded((now) => {
                const next = new Set(now);
                for (const key of keys) {
                  if (row.open) next.delete(key);
                  else next.add(key);
                }
                return next;
              });
            }}
          />
            </div>
          ) : null}
        </div>
      </div>
    </>
  );
}
