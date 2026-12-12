"use client";

import { PROPERTIES_MIN, PROPERTIES_MAX, PROPERTIES_KEY, SCREEN_SCALE } from "./constants";
import { PagePanel } from "../page-panel";
import { PiecePanel, MultiPanel, BunchPanel, FramePanel } from "../frame-panel";
import { copyKey } from "@/lib/flow";
import { isMaster, directOf, pictureOf } from "./helpers";
import { variantLabel } from "@/lib/use-variants";
import { STUDIO_CANVAS } from "@/lib/design-system/components";
import { typeStylesNow } from "@/lib/design-system/type-styles";
import { PROTOTYPE_TYPE_STYLES } from "@/lib/design-system/prototype-type-styles";
import { TYPE_SIZES } from "@/lib/design-system/type-scale";
import { ExportSetting } from "@/lib/canvas-saved";
import { detectLayout, fitLayout } from "@/lib/canvas-layout";
import type { AlignMode, MultiPatch, MultiTarget, TextStyle } from "@/components/prototype/frame-panel";
import type { Device } from "@/lib/phone";
import type { EditComponent } from "@/components/prototype/use-fork";
import type { Piece, CanvasPage, Offsets, CanvasFrame } from "@/lib/canvas-saved";
import type { Variant } from "@/lib/use-variants";

/** The card at the top right: the zoom, play and share, and under them the properties of whatever is selected. */
export function PropertiesCard({ componentProps, alignSelected, at, bunch, cardWidth, cloud, copyOf, detachInstance, docked, editComponent, exportBox, fillWith, forkPiece, frameSelected, grouped, hasProperties, modePiece, multi, optionsOf, page, pieces, pinLayer, propsShown, realBox, replaceImage, resizeCardRef, roomToFill, selected, selectedPiece, setCardWidth, setOffsets, setPage, setPieces, shape, shapes, showVariant, showsPage, sideFull, sidePanel, sizePiece, styleText, topRight, uiHidden, updateFrame, variants }: {
  /** A component's properties (see `ComponentProperties`), first in the card when it is selected. */
  componentProps?: React.ReactNode;
  alignSelected: (mode: AlignMode) => void;
  at: (id: string) => { x: number; y: number; };
  bunch: { copies: string[]; frames: string[]; };
  cardWidth: number;
  cloud: { slug: string; version: string; } | undefined;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  detachInstance: (key: string) => Promise<void>;
  docked: boolean;
  editComponent: EditComponent | null;
  exportBox: (rect: { x: number; y: number; width: number; height: number; }, name: string, settings: ExportSetting[]) => Promise<void>;
  fillWith: (frameId: string, file: File, at: number) => Promise<void>;
  forkPiece: (piece: Piece) => void;
  frameSelected: boolean;
  grouped: boolean;
  hasProperties: boolean;
  modePiece: (id: string, side: "width" | "height", mode: "fill" | "fixed" | "hug") => void;
  multi: (MultiTarget & { apply: (patch: MultiPatch) => void })[] | null;
  optionsOf: (key: string) => string[] | undefined;
  page: CanvasPage | undefined;
  pieces: Piece[];
  pinLayer: (id: string, axis: "x" | "y", value: "none" | "start" | "end" | "both" | "center") => void;
  propsShown: { id: string; name: string; values: Record<string, string | number | boolean>; } | null;
  realBox: (key: string) => { id: string; x: number; y: number; width: number; height: number; };
  replaceImage: (id: string, file: File) => Promise<void>;
  resizeCardRef: React.RefObject<{ x: number; width: number; } | null>;
  roomToFill: (parentId: string | undefined, side: "width" | "height") => void;
  selected: string | null;
  selectedPiece: Piece | undefined;
  setCardWidth: React.Dispatch<React.SetStateAction<number>>;
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPage: React.Dispatch<React.SetStateAction<CanvasPage | undefined>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  shape: string | null;
  shapes: CanvasFrame[];
  showVariant: (id: string, story: string) => void;
  showsPage: boolean;
  sideFull: boolean;
  sidePanel: React.ReactNode;
  sizePiece: (id: string, width: number, height: number, only?: "width" | "height" | undefined) => void;
  styleText: (id: string, patch: Partial<TextStyle>) => void;
  topRight: React.ReactNode;
  uiHidden: boolean;
  updateFrame: (id: string, patch: Partial<CanvasFrame>) => void;
  variants: Variant[];
}) {
  return (
    <>
      <div data-ui="" className={`pointer-events-none absolute z-[var(--z-raised)] hidden cursor-default flex-col items-end transition-[top,right,bottom] duration-[var(--dur-standard)] ease-[var(--curve-standard)] sm:flex ${docked ? "inset-y-0 right-0" : "bottom-16 right-4 top-4"} ${!topRight && !(sidePanel || hasProperties || showsPage) ? "!hidden" : ""}`}>
        <div
          inert={uiHidden}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onWheel={(event) => event.stopPropagation()}
          data-properties={sidePanel || hasProperties || showsPage ? "" : undefined}
          style={sidePanel || hasProperties || showsPage || docked ? { width: `clamp(var(--properties-min-width), ${cardWidth}px, var(--properties-max-width))` } : undefined}
          className={`pointer-events-auto relative flex max-h-full flex-col border-border bg-surface-elevated transition-[opacity,border-radius] duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${docked ? "h-full rounded-none border-l" : "rounded-[var(--r-tile)] border shadow-floating"} ${sidePanel && sideFull ? "h-full" : ""} ${uiHidden ? "pointer-events-none opacity-0" : ""}`}
        >
          {sidePanel || hasProperties || showsPage || docked ? (
            // Its left edge is the handle: drag it left for a wider card, right for a narrower one.
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize the properties"
              aria-valuemin={PROPERTIES_MIN}
              aria-valuemax={PROPERTIES_MAX}
              aria-valuenow={cardWidth}
              className="absolute inset-y-2 -left-1 z-[var(--z-raised)] w-2 cursor-ew-resize touch-none"
              onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                resizeCardRef.current = { x: event.clientX, width: cardWidth };
              }}
              onPointerMove={(event) => {
                const start = resizeCardRef.current;
                if (start) setCardWidth(Math.min(PROPERTIES_MAX, Math.max(PROPERTIES_MIN, Math.round(start.width + start.x - event.clientX))));
              }}
              onPointerUp={() => {
                resizeCardRef.current = null;
                try {
                  window.localStorage.setItem(PROPERTIES_KEY, String(cardWidth));
                } catch {
                  // Not kept: it is the width for now.
                }
              }}
            />
          ) : null}
          {topRight ? <div className="flex shrink-0 items-center justify-end gap-1 p-1.5">{topRight}</div> : null}
          <div data-scroll="" className={`flex min-h-0 flex-1 flex-col overflow-y-auto overscroll-contain border-t border-divider [scrollbar-width:thin] ${sidePanel || hasProperties || showsPage ? "" : "hidden"}`}>
            {componentProps}
            {sidePanel}
            {showsPage ? <PagePanel page={page} onChange={setPage} /> : null}
            <div className={`w-full ${hasProperties ? "" : "hidden"}`}>
      {/* A selected frame's properties, beside the canvas. */}
      {(() => {
        // A text, image or component that is selected: where it is, from its frame's corner when it is in one.
        const piece = selectedPiece;
        if (!piece || !selected) return null;
        const frame = piece.parent ? shapes.find((one) => one.id === piece.parent) : undefined;
        const spot = at(selected);
        const origin = frame ?? { x: 0, y: 0 };
        return (
          <div>
            <PiecePanel
              label={piece.kind === "text" ? "Text" : piece.kind === "image" ? "Image" : piece.label}
              width={piece.width}
              height={piece.height}
              resize={piece.kind === "text" ? "width" : "both"}
              onSize={(width, height, only) => sizePiece(selected, width, height, only)}
              sizing={(() => {
                const filling = !!frame?.layout && !piece.absolute;
                const fill = (side: "width" | "height") => piece.sizing?.[side] === "fill";
                if (piece.kind === "state") return { width: "fixed", height: "fixed", widthModes: ["fixed"], heightModes: ["fixed"] } as const;
                if (piece.kind === "text") return { width: fill("width") ? "fill" : piece.props.w ? "fixed" : "hug", height: "hug", widthModes: filling ? ["fixed", "hug", "fill"] : ["fixed", "hug"], heightModes: ["hug"] } as const;
                if (piece.kind === "image") return { width: fill("width") ? "fill" : "fixed", height: fill("height") ? "fill" : "fixed", widthModes: filling ? ["fixed", "fill"] : ["fixed"], heightModes: filling ? ["fixed", "fill"] : ["fixed"] } as const;
                // A component is as big as it comes (hug), or given a size of its own, or takes what an auto layout leaves.
                return { width: fill("width") ? "fill" : piece.fixedWidth ? "fixed" : "hug", height: fill("height") ? "fill" : piece.fixedHeight ? "fixed" : "hug", widthModes: filling ? ["fixed", "hug", "fill"] : ["fixed", "hug"], heightModes: filling ? ["fixed", "hug", "fill"] : ["fixed", "hug"] } as const;
              })()}
              onSizing={(side, mode) => modePiece(selected, side, mode)}
              exporting={{
                name: piece.kind === "text" ? "Text" : piece.kind === "image" ? "Image" : piece.label,
                settings: piece.exports,
                onChange: (exports) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, exports } : one))),
                onExport: (settings) => exportBox({ x: spot.x, y: spot.y, width: piece.width * SCREEN_SCALE, height: piece.height * SCREEN_SCALE }, piece.kind === "text" ? "Text" : piece.kind === "image" ? "Image" : piece.label, settings),
              }}
              inLayout={!!frame?.layout}
              absolute={!!piece.absolute}
              onAbsolute={(absolute) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, absolute } : one)))}
              onAlign={frame ? alignSelected : undefined}
              pin={frame && !frame.layout ? { x: piece.pin?.x ?? "none", y: piece.pin?.y ?? "none", onChange: (axis, value) => pinLayer(selected, axis, value) } : undefined}
              look={{ radius: piece.radius, opacity: piece.opacity, fill: piece.fill, stroke: piece.stroke, strokeWidth: piece.strokeWidth, lockRatio: piece.lockRatio }}
              onLook={(patch) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, ...patch } : one)))}
              fork={piece.fork}
              instance={!!piece.instance}
              component={!piece.kind && !isMaster(piece) ? { onFork: editComponent && !piece.fork && !directOf(piece, cloud?.slug) ? () => forkPiece(piece) : undefined, onDetach: directOf(piece, cloud?.slug) || (piece.fork && piece.instance) ? () => void detachInstance(selected) : undefined, forking: editComponent?.busy, props: propsShown?.id === selected ? Object.entries(propsShown.values).map(([key, value]) => ({ key, value, changed: key in piece.props, options: optionsOf(key) })) : [], onProp: (key, value) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, props: { ...one.props, [key]: value } } : one))), variants: variants.map((one) => ({ id: one.id, label: variantLabel(one.name) })), current: piece.story, changed: Object.keys(piece.props).length > 0, onVariant: (story) => showVariant(selected, story), onReset: () => showVariant(selected, piece.story) } : undefined}
              image={piece.kind === "image" ? { fit: piece.props.fit === "fit" || piece.props.fit === "stretch" ? piece.props.fit : "fill", onFit: (fit) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, props: { ...one.props, fit } } : one))), onReplace: (file) => replaceImage(selected, file) } : undefined}
              text={piece.kind === "text" ? { size: Number(piece.props.size) || 24, typeStyle: typeof piece.props.typeStyle === "string" ? piece.props.typeStyle : undefined, sizeVar: typeof piece.props.sizeVar === "string" ? piece.props.sizeVar : undefined, weight: Number(piece.props.weight) || 400, color: String(piece.props.color ?? "#111111"), align: (piece.props.align as TextStyle["align"]) ?? "left", italic: !!piece.props.italic, decoration: typeof piece.props.decoration === "string" && piece.props.decoration ? piece.props.decoration : undefined, textShadow: typeof piece.props.textShadow === "string" && piece.props.textShadow ? piece.props.textShadow : undefined, family: piece.props.family ? String(piece.props.family) : undefined, lineHeight: Number(piece.props.lineHeight) || undefined, letterSpacing: Number(piece.props.letterSpacing) || undefined } : undefined}
              onText={(patch) => styleText(selected, patch)}
              typeStyles={cloud?.slug === STUDIO_CANVAS ? typeStylesNow() : PROTOTYPE_TYPE_STYLES}
              sizeTokens={cloud?.slug === STUDIO_CANVAS ? TYPE_SIZES.map((px) => ({ name: `text-${px}`, value: `--fs-${px}`, px })) : undefined}
              x={spot.x - origin.x}
              y={spot.y - origin.y}
              inFrame={frame?.name}
              unit={1 / SCREEN_SCALE}
              onMove={(x, y) => setOffsets((now) => ({ ...now, [selected]: { x: (now[selected]?.x ?? 0) + origin.x + x - spot.x, y: (now[selected]?.y ?? 0) + origin.y + y - spot.y } }))}
            />
          </div>
        );
      })()}
      {grouped ? (
        <div>
          {multi ? (
            <MultiPanel targets={multi} onAlign={alignSelected} onChange={(patch) => multi.forEach((one) => one.apply(patch))} />
          ) : (
            <BunchPanel count={bunch.copies.length + bunch.frames.length} onAlign={alignSelected} />
          )}
        </div>
      ) : null}
      {frameSelected ? (
        <div>
          <FramePanel origin={(() => { const parent = shapes.find((one) => one.id === shapes.find((item) => item.id === shape)?.parent); return parent ? { x: parent.x, y: parent.y } : undefined; })()} exporting={(() => { const own = shapes.find((one) => one.id === shape)!; return { name: own.name, settings: own.exports, onChange: (exports: ExportSetting[] | undefined) => updateFrame(shape!, { exports }), onExport: (settings: ExportSetting[]) => exportBox({ x: own.x, y: own.y, width: own.width, height: own.height }, own.name, settings) }; })()} frame={shapes.find((one) => one.id === shape)!} onFillImage={(file, at) => fillWith(shape!, file, at)} pictures={pictureOf} onAlign={shapes.find((one) => one.id === shape)?.parent ? alignSelected : undefined} pin={(() => { const own = shapes.find((one) => one.id === shape); const parent = shapes.find((one) => one.id === own?.parent); return own && parent && !parent.layout ? { x: own.pin?.x ?? "none", y: own.pin?.y ?? "none", onChange: (axis: "x" | "y", value: "none" | "start" | "end" | "both" | "center") => pinLayer(`frame:${own.id}`, axis, value) } : undefined; })()} inLayout={!!shapes.find((one) => one.id === shapes.find((item) => item.id === shape)?.parent)?.layout} unit={1 / SCREEN_SCALE} surface="#ffffff" onChange={(patch) => {
                const current = shapes.find((one) => one.id === shape);
                if (patch.sizing?.width === "fill" && current?.sizing?.width !== "fill") roomToFill(current?.parent, "width");
                if (patch.sizing?.height === "fill" && current?.sizing?.height !== "fill") roomToFill(current?.parent, "height");
                updateFrame(shape!, patch);
              }} onAutoLayout={(direction) => { const boxes = [...pieces.filter((piece) => piece.parent === shape && copyOf.has(copyKey("stage", piece.id))).map((piece) => realBox(copyKey("stage", piece.id))), ...shapes.filter((one) => one.parent === shape).map((one) => ({ id: one.id, x: one.x / SCREEN_SCALE, y: one.y / SCREEN_SCALE, width: one.width / SCREEN_SCALE, height: one.height / SCREEN_SCALE }))]; const frame = shapes.find((one) => one.id === shape); const found = detectLayout(boxes, direction === "row" || direction === "column" ? direction : undefined); const fit = frame ? fitLayout(found, boxes, { x: frame.x / SCREEN_SCALE, y: frame.y / SCREEN_SCALE, width: frame.width / SCREEN_SCALE, height: frame.height / SCREEN_SCALE }) : null; for (const out of fit?.absolute ?? []) { if (out.startsWith("stage/")) setPieces((all) => all.map((one) => (copyKey("stage", one.id) === out ? { ...one, absolute: true } : one))); else updateFrame(out, { absolute: true }); } updateFrame(shape!, { layout: { ...(fit?.layout ?? found), ...(direction ? { direction } : {}) }, ...(fit && (fit.fixed.x || fit.fixed.y) ? { sizing: { ...frame?.sizing, ...(fit.fixed.x ? { width: "fixed" as const } : {}), ...(fit.fixed.y ? { height: "fixed" as const } : {}) } } : {}) }); }} />
        </div>
      ) : null}
            </div>
          </div>
        </div>
      </div>
    </>
  );
}
