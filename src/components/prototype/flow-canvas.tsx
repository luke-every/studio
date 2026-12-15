"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { CodeIcon, ComponentIcon, ExpandIcon, IsolateIcon, PlayIcon, StopIcon } from "@/components/shell/nav-icons";
import { zoomAbout } from "@/lib/canvas-camera";
import { dataUrlOf, encodeImage } from "@/lib/image";
import { copiedFill } from "@/lib/canvas-clipboard";
import { fillsOf, readCanvas, STICKY_COLORS, writeCanvas, type CanvasFrame, type CanvasPage, type CanvasShape, type ExportSetting, type Offsets, type Piece } from "@/lib/canvas-saved";
import { frameMarkup } from "@/lib/frame-code";
import { designColours, tokenVariables } from "@/components/prototype/colour-picker";
import { typeVariables } from "@/lib/design-system/prototype-type-styles";
import { installTypeStyles } from "@/lib/registry/actions";
import { STUDIO_CANVAS } from "@/lib/design-system/components";

/** The prototypes' type styles as custom properties on the canvas, for a layer linked to one. */
const TYPE_VARS = typeVariables();
import { COMPONENT_DRAG_TYPE } from "./components-panel";
import { seenScreens, expectCopy, giveUpCopy, hasStyledCopy, readThroughBridge, seedCopy } from "@/lib/screen-copies";
import type { Snapshot } from "@/lib/dom-snapshot";
import type { RecordedFlow } from "@/lib/recorded-flows";
import type { Mark } from "@/lib/handoff";
import type { SourceEl } from "@/lib/handoff-clip";
import { targetOf, type Selection } from "@/lib/handoff-selection";
import { IconButton } from "@/components/ui/button";
import type { Spot } from "@/lib/anchor";
import { setupOf, type Anchor, type Comment } from "@/lib/comments";
import { copyKey, fitView, followShift, layoutFlow, screenOfCopy, spreadCopies, withParams, type Flow, type FlowScreen } from "@/lib/flow";
import { type Device, type InApp } from "@/lib/phone";
import { designSystemReady, handoffPartBox, handoffSourceAt, pageOf, selectorBox, type FramePage } from "./frame-page";
import { CanvasPerfHud } from "./canvas-perf-hud";
import { perfOn, stressed } from "@/lib/canvas-perf";
import { controlParams, PREVIEW_QUERY, variantControl, type ControlValues, type Controls } from "@/lib/controls";
import { ComponentsFrame } from "./components-frame";
import { DraftPin, NOTE_GAP, NOTE_WIDTH, NoteMark, noteHeight, noteScale, Pin, PinTarget, type CommentsUi } from "./comment-parts";
import type { DragMove } from "@/lib/drag-move";
import { editable, type Part } from "@/lib/edit-part";
import { TextInPlace } from "./edit-layer";
import { useContentOnScreens } from "./content-canvas";
import type { ContentUi } from "./content-layer";
import type { Where } from "@/lib/content";
import type { EditComponent } from "./use-fork";
import { keepOriginal, originalSwaps } from "@/lib/canvas-originals";
import { drawLayer, exportLayer } from "@/lib/export-layer";
import { type AlignMode, type MultiPatch, type MultiTarget, type TextStyle } from "./frame-panel";
import { stageOf } from "@/lib/design-system/components";
import { createHoverStore } from "@/lib/hover-store";
import { StickyTool } from "./sticky-tool";
import { publishZoom } from "@/lib/canvas-zoom";
import { boxOfTexts } from "@/lib/section-box";
import { childrenIn } from "@/lib/page-tree";
import { useVariants } from "@/lib/use-variants";
import { usePinWatch } from "./use-pin-watch";
import { useStudioActions } from "@/lib/data/studio-store";
import { snapResize, type Guide, type Rect } from "@/lib/canvas-geometry";
import { addVariant, deleteMade, exposeWords } from "@/lib/made-components";
import type { Layout } from "@/lib/canvas-layout";
import { trace, traceStart, traceState, traceStop, tracing } from "@/lib/canvas-trace";
import { DialogForm } from "@/components/ui/dialog-form";
import { ComponentProperties } from "./canvas/component-properties";
import { AgentLink } from "@/components/prototype/dev-properties";
import { COMMENT_CURSOR, NOTE_CURSOR, RESIZE_SNAP_PX, SCREEN_SCALE,EDGE_GRIP, PROPERTIES_MIN, PROPERTIES_MAX, PROPERTIES_KEY, LAYERS_MIN, LAYERS_MAX, LAYERS_KEY, whole, STICKY_SIZE, GAP, LABEL_HEIGHT, DEVICE_GAP, FLOW_NOTE_GAP, NOTE_ROOM, NOTE_TEXT, flowSectionHeight, ISOLATE_WIDTHS, MIN_ZOOM, MAX_ZOOM, INSET, DOUBLE_CLICK_ZOOM, SETTLE_MS, INTERACT_MS, DOUBLE_TAP_MS, THUMB_ASPECT, THUMB_PIXELS } from "./canvas/constants";
import { isMaster, isPiece, pieceDevice, directOf, onVersion, pieceScreen, pictures, componentRoots, Box, GroupBase, Move, View, byIdOf, groupByParent, stateThrough, clipThrough, type Snap, type Area, type Chosen, type MenuItem, type CanvasDrag } from "./canvas/helpers";
import { FrameHandlers, FrameBox, GLIDE, TextHandlers, NO_PAGE, TextBox, ComponentBox } from "./canvas/layer-boxes";
import { CameraLayer } from "./canvas/camera-layer";
import { ScreenSurface } from "./canvas/screen-frame";
import { StickiesLayer } from "./canvas/stickies-layer";
import { CanvasLoader } from "./canvas/canvas-loader";
import { CommentsLayer } from "./canvas/comments-layer";
import { InteractOverlay } from "./canvas/interact-overlay";
import { DrawingPreviews } from "./canvas/drawing-previews";
import { useComponents } from "./canvas/components-list";
import { LayersCard } from "./canvas/layers-card";
import { ZoomMarquee } from "./canvas/zoom-marquee";
import { useCanvasLoading } from "./canvas/use-canvas-loading";
import { useCanvasCamera } from "./canvas/use-canvas-camera";
import { useCopyCulling } from "./canvas/use-copy-culling";
import { useCanvasSaving } from "./canvas/use-canvas-saving";
import { useSnapGuides } from "./canvas/use-snap-guides";
import { useLayerActions } from "./canvas/use-layer-actions";
import { useZoomBox } from "./canvas/use-zoom-box";
import { useFrameResize } from "./canvas/use-frame-resize";
import { useFrameLayout } from "./canvas/use-frame-layout";
import { useFlows } from "./canvas/use-flows";
import { useDevPicking } from "./canvas/use-dev-picking";
import { useCanvasMenu } from "./canvas/use-canvas-menu";
import { useArrange } from "./canvas/use-arrange";
import { useLayerRows } from "./canvas/use-layer-rows";
import { useComponentProps } from "./canvas/use-component-props";
import { usePullOut } from "./canvas/use-pull-out";
import { useClipboard } from "./canvas/use-clipboard";
import { useDrawingTools } from "./canvas/use-drawing-tools";
import { useToolKeys } from "./canvas/use-tool-keys";
import { useFramePointer } from "./canvas/use-frame-pointer";
import { useAltMeasure } from "./canvas/use-alt-measure";
import { PropertiesCard } from "./canvas/properties-card";
import { CanvasToolbar } from "./canvas/canvas-toolbar";

/**
 * The flow of a prototype as a canvas: every screen, live, with an arrow for
 * each tap that leads to another. Every screen is a whole page, as tall as it
 * turns out to be rather than a phone's worth, so nothing is cut off; the flow
 * runs on past the edge rather than being squeezed to fit, and the rest is a
 * pan away. Drag to pan, pinch or ⌘-scroll to zoom,
 * click a screen to select it (the button above it then opens it to be used);
 * double-click the canvas itself to zoom in there.
 *
 * Nothing is laid out until the room has stopped changing — it opens while the
 * page's side column is still closing — so what is fitted is centred in the
 * room it ends up with. The screens then show as skeletons for a moment while
 * they load and play their own entrance animations out of sight, and fade in
 * together.
 *
 * Comments show on the screens they were left on, and can be left on any
 * screen: a click on one is turned into a place inside that screen's own page.
 *
 * Where a version can be edited (`picking`), the element under the pointer is
 * outlined as a comment's target is, and a click on a screen selects that
 * element as well as the screen, which opens the page's edit panel for it. A
 * double-click on words types over them where they are. The canvas's own
 * gestures are the same with or without: nothing is a mode here. A screen is
 * opened to be used from the button above it, once it is selected.
 *
 * Several devices can be looked at together (`devices`): each screen is then
 * shown once for each, side by side where the screen stands, so the same
 * screen is seen at every size at a glance. A screen on a device is a copy,
 * with a page, a place and a key of its own (`copyKey`), and everything said
 * here of a screen is true of each copy. An arrow runs from one screen's
 * copies to the next's, not between each pair.
 *
 * Everything that has to stay the same size however far you zoom — the
 * names, the arrows and their labels — is drawn in screen space over the
 * canvas; only the screens themselves live in the zoomed world.
 */
export function FlowCanvas({
  flow: givenFlow,
  base,
  recordable = false,
  cloud,
  device,
  devices = [device],
  comments,
  setups,
  frameVariants,
  controls,
  prototypeControls,
  zoom = 1,
  fit = false,
  inApp,
  fold = false,
  ready,
  inspect,
  sheet,
  picking,
  bar,
  tools,
  loadingFrame = false,
  editComponent = null,
  forkBase,
  layersOpen = false,
  onLayersOpen,
  topLeft,
  topRight,
  focusFind,
  focusId,
  sidePanel,
  sideFull = false,
  deviceChoice,
  onDeviceChoice,
  uiHidden = false,
  onToggleUi,
  commentsShown = true,
  onToggleComments,
  agentLink,
  developerNotes,
  onNotesNear,
  viewOnly = false,
  dev = false,
  viewToggle,
  onDeletePage,
  content = null,
}: {
  flow: Flow;
  /** Content mode (see `ContentLayer`): with `picking` on, a tap on words on any screen chooses their line and types over it, and suggested wording is drawn in the screens. Nothing else of a view-only canvas changes. */
  content?: ContentUi | null;
  /** A page of the prototype (a route of its own) is selected and Delete is pressed: asked to confirm and remove it. Not offered to a share link. */
  onDeletePage?: (screen: { id: string; name: string }) => void;
  /** Looked at, not worked in (a share link): nothing about how the screens are drawn is shown. */
  viewOnly?: boolean;
  /** Dev: the canvas to look at the code of, as `viewOnly` is, with the layers still there to look through (they can't be changed). */
  dev?: boolean;
  /** Design and Dev, at the far right of the bar at the foot. */
  viewToggle?: React.ReactNode;
  /** More for the bar at the foot of the canvas, after its tools: the zoom and the comments. */
  bar?: React.ReactNode;
  /** More tools for the bar at the foot, after text and image (the components button). */
  tools?: React.ReactNode;
  /** A template is being put into the project: a frame stands in the middle of the view, pulsing, until the real screen is there. */
  loadingFrame?: boolean;
  /** Edit on a component instance: makes the project's own copy of it and opens it. */
  editComponent?: EditComponent | null;
  /** Where the project runs on this machine: a fork is drawn from its own copy there. */
  forkBase?: string;
  /** Whether the layers panel is shown on the left. */
  layersOpen?: boolean;
  onLayersOpen?: (open: boolean) => void;
  /** The controls at the top left, over the layers, and at the top right, over the properties: one card each. */
  /** A function when the card is laid out differently docked (its header cannot fit one row in the panel). */
  topLeft?: React.ReactNode | ((docked: boolean) => React.ReactNode);
  topRight?: React.ReactNode;
  /** Lines of one section of the copy: once the screens are in, the view goes to where they are. */
  focusFind?: string[];
  /** A screen or a flow's section to select and bring into view once the screens are in. */
  focusId?: string;
  /** Under the controls at the top right, in the same card, in place of nothing: the comments while commenting. */
  sidePanel?: React.ReactNode;
  /** The side panel fills the card's height (the comments and the notes, which ask questions that open over it) instead of being as tall as it is. */
  sideFull?: boolean;
  /** The devices chosen to show the screens on, once somebody has: kept with the canvas, here and in the cloud. `onDeviceChoice` is told of the ones the canvas has kept. */
  deviceChoice?: string[];
  onDeviceChoice?: (ids: string[]) => void;
  /** ⌘. : the canvas's own controls (panels, the bar at the foot) are put out of sight. */
  uiHidden?: boolean;
  /** The menu's way to put the interface away and bring it back (the same as ⌘.). */
  onToggleUi?: () => void;
  /** Whether the comments are drawn on the canvas, and the way to show or hide them (⇧C): only where there are comments to show. */
  commentsShown?: boolean;
  onToggleComments?: () => void;
  /** A link to an element's code for an engineer's agent, given where it is written (see `DevProperties`). */
  agentLink?: (loc: string, notes?: string[]) => Promise<string>;
  /** The notes for the developers on this version (not resolved), whether or not they are drawn: to tell which sit inside an element that is picked. */
  developerNotes?: Comment[];
  /** Told, as an element is picked, which of those notes sit inside it. */
  onNotesNear?: (ids: string[]) => void;
  /** The prototype's address, without any screen's parameters. */
  base: string;
  /** A working copy on its dev server: the only version a flow can be recorded from, through the comments helper. */
  recordable?: boolean;
  /** Which version's canvas this is in the cloud: it is saved there, and read from there when opened. */
  cloud?: { slug: string; version: string };
  device: Device;
  /** The devices on the canvas: every screen is shown on each, side by side. Without it, only `device`. */
  devices?: Device[];
  comments?: CommentsUi;
  /** When the screens are variants of the prototype rather than steps of a flow: the setup (see `Comment`) each one shows. A comment shows only on the screen of its setup, and is left on it. */
  setups?: Record<string, string>;
  /** The main frame made into a variant of its own, in code (⌥-drag its name, or copy and paste it), and a variant's name changed. Each answers with what went wrong, or null. */
  frameVariants?: { onDuplicate: (screenId: string) => Promise<string | null>; onRename: (screenId: string, name: string) => Promise<string | null> } | null;
  /** What the prototype itself offers to adjust (its `studio.json`), as the choices made now and how to change one: shown beside Stop while a screen is being used, apart from the control the screens are variants of. */
  prototypeControls?: { controls: Controls; values: ControlValues; onChange: (id: string, value: string) => void } | null;
  /** How the prototype is looked at (the phone it is shown on), offered above a screen opened to be used. */
  controls?: (info: { scale: number | null; device?: Device }) => React.ReactNode;
  /** The size a screen opened to be used is drawn at, as in the prototype's own view; `fit` scales it to the room instead. */
  zoom?: number;
  fit?: boolean;
  /** The app a phone is opened inside, drawn round a screen while it is opened to be used. */
  inApp?: InApp;
  /** Fades what is below where each screen's device height ends, when the page runs on past it. */
  fold?: boolean;
  /** Which screens have been handed off to engineering (see `Ready for dev`): each is marked beside its name. */
  ready?: (screenId: string) => boolean;
  /** Engineers looking at a handed-off version: a tap on a screen selects the part of the handoff under it (outlined), and says which. */
  inspect?: { elements: SourceEl[]; onSelect: (selection: Selection | null) => void; /** What is selected now: one made elsewhere (the panel's list) is outlined on the screens too. */ selection: Selection | null };
  /** A handed-off version's components marked as new: drawn in a frame after the last screen, at each device that is on. */
  sheet?: { marks: Mark[] };
  /**
   * The version can be edited: a click on a screen selects the part under it as well. `target` is the one selected, as
   * its page describes it; `onPick` is told the next and the frame it is in, or null when it is let go of; `onText` is
   * given words typed over a part. `busy` is edits made and not saved, which ⌘Z is then for; `onPage` is told when a
   * page the edits should show on has loaded.
   */
  picking?: {
    target: Part | null;
    onPick: (frame: HTMLIFrameElement | null, part: Part | null, scope?: Document | null) => void;
    onText: (part: Part, text: string) => void;
    /** An element picked, taken out (Delete): hidden at once, and removed from the code where it is written. */
    onRemove?: (part: Part) => void;
    /** The picked element was dragged to a new place among its siblings, and why one can't be. */
    onMove?: (move: DragMove) => void;
    onRefuse?: (why: string) => void;
    /** Changes how the picked element looks (its size, dragged by its handles): drawn at once, and on a component made on the canvas written into its code. */
    onStyles?: (part: Part, css: Record<string, string>) => void;
    busy: boolean;
    onPage: () => void;
  };
}) {
  // `?stress` puts that many screens on the canvas, to measure it (see lib/canvas-perf.ts); otherwise the flow as given.
  const flow = useMemo(() => stressed(givenFlow), [givenFlow]);
  // A flow is a section with recorded states in it (see docs/screens-and-flows.md): the menu lists those, so it can't disagree with the canvas. `viewing` is the recorder, open.
  const [viewing, setViewing] = useState<{ at: number; section: CanvasFrame | null } | null>(null);
  // A screen on a device is a copy. Everything below that is kept for a screen (its page's height, where it was dragged to,
  // whether it is selected, the pins on it) is kept under its copy's key, so each copy has its own.
  // The components placed on the canvas are screens too (one copy each, on a device the size of the component), kept as they were left (see lib/canvas-saved.ts).
  const [pieces, setPieces] = useState<Piece[]>(() => readCanvas(base).pieces);
  // Isolation: one fork on its own, at each width it is built for. The rest of the canvas is hidden, not taken down (so coming back reloads nothing), and the other widths
  // are copies of it made for the moment: drawn from the one piece, never kept with the canvas nor in what undo goes back through.
  const [isolated, setIsolated] = useState<{ key: string; view: { x: number; y: number; scale: number } } | null>(null);
  const [isoHeights, setIsoHeights] = useState<Record<string, number>>({});
  const basePiece = isolated ? pieces.find((piece) => copyKey("stage", piece.id) === isolated.key) : undefined;
  const isoPieces: Piece[] = basePiece
    ? ISOLATE_WIDTHS.filter((wide) => Math.abs(wide - basePiece.width) > 8).map((wide) => ({ ...basePiece, id: `${basePiece.id}~${wide}`, parent: undefined, instance: false, hidden: false, locked: false, dropped: undefined, width: wide, height: isoHeights[copyKey("stage", `${basePiece.id}~${wide}`)] ?? basePiece.height }))
    : [];
  /** Whether a screen or piece is drawn: all are, but while one is isolated, only it and its other widths. */
  const inIsolation = (key: string) => !isolated || key === isolated.key || key.includes("~");
  const pieceCopies = [...pieces, ...isoPieces].map((piece, index) => ({ id: copyKey("stage", piece.id), screen: pieceScreen(piece, forkBase, stageOf(cloud?.slug), base), device: pieceDevice(piece), index: flow.screens.length + index }));
  const copies = [...devices.flatMap((on) => flow.screens.map((screen, index) => ({ id: copyKey(on.id, screen.id), screen, device: on, index }))), ...pieceCopies];
  const copyOf = new Map(copies.map((copy) => [copy.id, copy]));
  // Every device that has been on since the canvas opened, in the order they were switched on. A device switched off
  // keeps its pages, out of sight, so switching it on again shows them as they were instead of loading them again.
  // The order never changes: a frame moved in the page loads again.
  const [seen, setSeen] = useState(devices);
  const unseen = devices.filter((on) => !seen.some((was) => was.id === on.id));
  if (unseen.length) setSeen([...seen, ...unseen]);
  const kept = [...[...seen, ...unseen].flatMap((on) => flow.screens.map((screen, index) => ({ id: copyKey(on.id, screen.id), screen, device: on, index }))), ...pieceCopies];
  // A piece by its key, from a map made when the pieces change: this is asked of every piece at every step of the camera, so it can't read the whole list each time.
  const piecesByKey = useMemo(() => new Map(pieces.map((piece) => [copyKey("stage", piece.id), piece])), [pieces]);
  const pieceByKey = (key: string) => piecesByKey.get(key) ?? (isoPieces.length ? isoPieces.find((piece) => copyKey("stage", piece.id) === key) : undefined);
  // A text is drawn by the canvas itself (see `TextBox`), not as a page of its own: there is nothing to load, so it is ready as soon as it is there.
  const isText = (id: string) => pieceByKey(id)?.kind === "text";
  // What is drawn here and not as a page: a text, and a component of the studio's own on its own canvas. Nothing to load, so ready as soon as it is there.
  const isDrawn = (id: string) => isText(id) || !!directOf(pieceByKey(id), cloud?.slug);
  const { arrived, laidOut, loadingScreens, readyIds, revealed, saying, setLaidOut, setReadyIds, without } = useCanvasLoading({ copies, isDrawn });
  // Every screen is a whole page: as tall as it turns out to be once it has loaded, so none is cut off.
  const [pageHeights, setPageHeights] = useState<Record<string, number>>({});
  // What of a placed component shows, when the frame it is in clips: the frame's edge, as an inset from the component's own box.
  // What shows of something inside frames that clip: only where every one of those frames, up the chain, is. Nothing is cut when it is all inside (the cut would take its outline too).
  const clipFor = (parentId: string | undefined, box: { x: number; y: number; width: number; height: number }) => clipThrough(byId, parentId, box);
  const clipOf = (id: string, spot: { x: number; y: number }) => clipFor(pieceByKey(id)?.parent, { x: spot.x, y: spot.y, width: widthOf(id), height: heightOf(id) });
  // A placed component is the size of the component itself (measured when its page has loaded), never a page's height.
  const pageHeight = (id: string) => (isPiece(id) ? copyOf.get(id)?.device.height : pageHeights[id]) ?? copyOf.get(id)?.device.height ?? 0;
  const heightOf = (id: string) => pageHeight(id) * SCREEN_SCALE;
  const widthOf = (id: string) => (copyOf.get(id)?.device.width ?? 0) * SCREEN_SCALE;
  // The layout as for one device, each screen's place wide enough for all its copies side by side and as tall as the
  // tallest of them. What is measured here is the screens alone, without the gap after the last.
  const group = devices.reduce((sum, on) => sum + on.width * SCREEN_SCALE, 0) + DEVICE_GAP * (devices.length - 1);
  const tallest = (id: string) => Math.max(...devices.map((on) => heightOf(copyKey(on.id, id))));
  // A screen with a note for the developers has room after it for the note, so the next screen isn't under it.
  const noted = new Set<string>();
  for (const note of comments?.notes ?? []) {
    if (!setups) {
      if (note.anchor.flowScreen) noted.add(note.anchor.flowScreen);
    } else for (const [screenId, setup] of Object.entries(setups)) if (setupOf(setup) === setupOf(note.variant)) noted.add(screenId);
  }
  const laid = layoutFlow(flow, { width: group + GAP.x, height: 0 }, Infinity, (id) => tallest(id) + GAP.y + LABEL_HEIGHT, (id) => (noted.has(id) ? NOTE_WIDTH + NOTE_GAP : 0));
  const placed = spreadCopies(laid.placed, devices.map((on) => ({ id: on.id, width: on.width * SCREEN_SCALE })), DEVICE_GAP);
  // Nothing laid out (a project with no screens) is no size at all, not the gap's worth less than nothing.
  const flowWidth = laid.columns ? laid.width - GAP.x : 0;
  const flowHeight = laid.columns ? laid.height - GAP.y : 0;
  // The frame of components stands after the last screen, and is fitted with them once it has said how big it is.
  const [sheetSize, setSheetSize] = useState({ width: 0, height: 0 });
  const withSheet = !!sheet?.marks.length;
  const width = withSheet ? flowWidth + GAP.x + sheetSize.width : flowWidth;
  const height = withSheet ? Math.max(flowHeight, sheetSize.height) : flowHeight;
  // How far each screen has been dragged from where the layout put it, in the canvas's own units.
  const [offsets, setOffsets] = useState<Offsets>(() => readCanvas(base).offsets);
  // Kept as they change, so the canvas is as it was left when it is opened again.
  // The frames drawn with the F tool (see below), kept the same way.
  const [shapes, setShapes] = useState<CanvasFrame[]>(() => readCanvas(base).frames);
  // The canvas's own background (the Page section of the properties): this canvas's alone, kept with it here and in the cloud.
  const [page, setPage] = useState<CanvasPage | undefined>(() => readCanvas(base).page);
  // Worked out when the frames change, not at every step of the camera: which frame is cut off by which, and which are hidden or locked.
  const byId = useMemo(() => byIdOf(shapes), [shapes]);
  const framesByParent = useMemo(() => groupByParent(shapes), [shapes]);
  const worldFrames = useMemo(
    () => shapes.filter((one) => one.shape !== "sticky").map((one) => ({ one, clip: clipThrough(byId, one.parent, one), hidden: stateThrough(byId, one.id, "hidden"), locked: stateThrough(byId, one.id, "locked") })),
    [shapes, byId],
  );
  // Written a moment after the last change rather than on every frame of a drag, and at once when the page is left.
  const unwritten = useRef<{ base: string; saved: Parameters<typeof writeCanvas>[1] } | null>(null);
  const writeNow = useCallback(() => {
    if (unwritten.current) writeCanvas(unwritten.current.base, unwritten.current.saved);
    unwritten.current = null;
  }, []);
  useEffect(() => {
    if (unwritten.current && unwritten.current.base !== base) writeNow();
    unwritten.current = { base, saved: { offsets, pieces, frames: shapes, devices: deviceChoice, page } };
    const timer = window.setTimeout(writeNow, 300);
    return () => window.clearTimeout(timer);
  }, [base, offsets, pieces, shapes, deviceChoice, page, writeNow]);
  useEffect(() => {
    window.addEventListener("pagehide", writeNow);
    return () => {
      window.removeEventListener("pagehide", writeNow);
      writeNow();
    };
  }, [writeNow]);
  // Opened: the choice this browser kept is put back (the cloud's, when it has one, comes with the canvas).
  const keptDevices = useRef(onDeviceChoice);
  useEffect(() => {
    keptDevices.current = onDeviceChoice;
  });
  useEffect(() => {
    const kept = readCanvas(base).devices;
    if (kept) keptDevices.current?.(kept);
  }, [base]);
  // Each finished move, so ⌘Z puts a screen back where it was and ⇧⌘Z (or ⌘Y) moves it again.
  const offsetsNow = useRef(offsets);
  useEffect(() => {
    offsetsNow.current = offsets;
  });
  const moves = useRef<{ past: Move[]; future: Move[] }>({ past: [], future: [] });
  // A screen opened to be used where it is: grown into the middle of the canvas over a scrim, rather than the canvas being left.
  const [opened, setInteract] = useState<{ id: string; open: boolean } | null>(null);
  const interact = opened && copyOf.has(opened.id) ? opened : null;
  // The page that opening a screen shows is loaded as soon as the screen is selected, so it is there when it is asked for; this is
  // which screen's has arrived. It is the same page whichever device's copy is selected, only a different size.
  const [loadedId, setLoadedId] = useState<string | null>(null);
  // Whether the opened page has been scrolled down, for Safari's bar, which shrinks to a pill. Read again each time a page loads.
  const [scrolledDown, setScrolledDown] = useState(false);
  const stopWatching = useRef<() => void>(undefined);
  useEffect(() => () => stopWatching.current?.(), []);
  const interactNow = useRef(false);
  useEffect(() => {
    interactNow.current = !!interact;
  });
  const lastTap = useRef<{ id: string; at: number } | null>(null);
  // The screens sit below their names, where the layout put them or where they were dragged to.
  const at = (id: string) => {
    const index = isoPieces.findIndex((piece) => copyKey("stage", piece.id) === id);
    if (index >= 0 && isolated && basePiece) {
      const start = placed.get(isolated.key) ?? { x: 0, y: 0 };
      const home = offsets[isolated.key] ?? { x: 0, y: 0 };
      const before = isoPieces.slice(0, index).reduce((sum, piece) => sum + piece.width * SCREEN_SCALE + DEVICE_GAP, 0);
      return { x: start.x + home.x + basePiece.width * SCREEN_SCALE + DEVICE_GAP + before, y: start.y + LABEL_HEIGHT + home.y };
    }
    const spot = placed.get(id) ?? { x: 0, y: 0 };
    const moved = offsets[id] ?? { x: 0, y: 0 };
    return { x: spot.x + moved.x, y: spot.y + LABEL_HEIGHT + moved.y };
  };
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const { camera, labelled, view } = useCanvasCamera();
  const { copiesChosen, cullCopies, kindLabels, readCullBoxes, worldEl } = useCopyCulling({ boxRef: box, camera });
  const [selected, setSelected] = useState<string | null>(null);
  // The selected screen can be used where it stands: its page takes the pointer, so an accordion opens and a form works, and the
  // canvas keeps showing it as it was left. Only the selected one; selecting another, or pressing the canvas, ends it.
  const [using, setUsing] = useState<string | null>(null);
  const usingId = using && using === selected ? using : null;
  // The main view's device was changed from here (the menu above an opened screen): its copies are now that device's, and
  // the screen that was open, or selected on the device that went, is the same screen there.
  const [mainId, setMainId] = useState(device.id);
  if (mainId !== device.id) {
    setMainId(device.id);
    const there = (id: string) => copyKey(device.id, screenOfCopy(id));
    if (opened) setInteract({ ...opened, id: there(opened.id) });
    if (selected && (opened || !copyOf.has(selected))) setSelected(there(selected));
  }
  // Until somebody pans or zooms, the canvas keeps what it shows fitted and centred as the room changes.
  const touched = useRef(false);
  // A zoom that is a single step (a double-click, plus or minus) glides to where it is going; anything done by hand follows the hand.
  const touch = (value: boolean) => {
    touched.current = value;
  };

  // Comments: each screen is its own live page, so a comment is looked for in every one of them.
  const frames = useRef(new Map<string, HTMLIFrameElement>());
  // A screen drawn as a copy has no frame to ask: its page is answered from what was recorded when it was read (see copy-page.ts).
  const copyPages = useRef(new Map<string, FramePage>());
  // The stage of each component made on the canvas, watched for its size (see `registerCopy`).
  const stageWatch = useRef(new Map<string, () => void>());
  // The words of each text drawn by the canvas itself (see `TextBox`), by key: where a text is fitted to its width.
  const textEls = useRef(new Map<string, HTMLElement>());
  const [spotted, setFound] = useState<{ key: string; id: string; copyId: string; spot: Spot }[]>([]);
  // Not those on a device that has just been switched off, until they are read again.
  const found = isolated ? [] : spotted.filter((item) => copyOf.has(item.copyId));
  // The copy a pin was tapped on, which is where its comment opens: the same comment may be pinned on several.
  const [pinOn, setPinOn] = useState<{ id: string; copyId: string } | null>(null);
  const [draft, setDraft] = useState<{ anchor: Anchor; copyId: string } | null>(null);
  const [retry, setRetry] = useState({ text: "" });
  // Where the canvas is in the window, so a card can be drawn outside its clipping and still sit by its pin.
  const [origin, setOrigin] = useState({ left: 0, top: 0 });
  const placing = !!comments?.placing;
  // Writing copy: a tap on words chooses their line. Kept apart from `picking`, which is about changing the design.
  const writeOn = !!content?.picking;
  const selecting = !!picking || writeOn;
  useContentOnScreens(content, () => copies.map((copy) => ({ id: copy.id, frame: frames.current.get(copy.id) ?? null, scope: copyPages.current.get(copy.id)?.scope ?? null })));
  const [writeTyping, setWriteTyping] = useState<{ part: Part; where: Where; copyId: string } | null>(null);
  // The part of a handoff selected on a screen (see `inspect`), and where it is in that screen's pixels.
  const [inspected, setInspected] = useState<{ id: string; copyId: string; box: Box } | null>(null);
  // The same part on the screen's other copies (the same page on the other devices that are on), so it is plain they are one.
  const [echoes, setEchoes] = useState<{ key: string; copyId: string; box: Box }[]>([]);
  // The same element as one selected on `copy`, on that screen's other copies, by how each finds it.
  const echo = async (copy: { id: string; screen: { id: string } }, key: string, find: (frame: HTMLIFrameElement) => Promise<Box | null>) => {
    const others = copies.filter((item) => item.screen.id === copy.screen.id && item.id !== copy.id);
    const boxes = await Promise.all(others.map(async (item) => ({ copyId: item.id, box: frames.current.get(item.id) ? await find(frames.current.get(item.id)!) : null })));
    setEchoes(boxes.flatMap((item) => (item.box ? [{ key, copyId: item.copyId, box: item.box }] : [])));
  };
  const inspecting = useRef(false);
  // What the canvas itself last selected: a different selection arriving is made elsewhere, and is outlined here too.
  const chosen = useRef("");
  const select = (selection: Selection | null) => {
    inspecting.current = !!selection;
    chosen.current = selection ? targetOf(selection) : "";
    inspect?.onSelect(selection);
  };
  // Lets go of what is selected for the handoff (its outline, and its panel beside the canvas): for Escape, which only reaches the latest of these through a ref.
  const letGoInspect = useRef<() => void>(() => {});
  useEffect(() => {
    letGoInspect.current = () => {
      setInspected(null);
      setEchoes([]);
      setInspectLive(null);
      select(null);
    };
  });
  const wanted = inspect?.selection ? targetOf(inspect.selection) : "";
  useEffect(() => {
    const selection = inspect?.selection;
    if (!inspect || wanted === chosen.current) return;
    chosen.current = wanted;
    inspecting.current = !!selection;
    let alive = true;
    const row = selection?.kind === "section" ? (selection.line <= 1 && selection.endLine >= 9999 ? componentRoots(inspect.elements).find((item) => item.file === selection.file) : inspect.elements.find((item) => item.file === selection.file && item.line === selection.line && item.endLine === selection.endLine)) : undefined;
    void Promise.all(copies.map(async (copy) => ({ copy, box: row && frames.current.get(copy.id) ? await handoffPartBox(frames.current.get(copy.id)!, row.find, 0) : null }))).then((found) => {
      if (!alive) return;
      const shown = found.filter((item) => item.box);
      const first = shown[0];
      setInspected(first && row ? { id: `${row.file}:${row.line}`, copyId: first.copy.id, box: first.box! } : null);
      setEchoes(first && row ? shown.slice(1).map((item) => ({ key: `${row.file}:${row.line}`, copyId: item.copy.id, box: item.box! })) : []);
    });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [wanted]);
  // The handoff reads the code under a point through the running page, which a copy isn't: the screen pressed is the one that is woken, and the press is made again on it once it has loaded.
  const [inspectLive, setInspectLive] = useState<string | null>(null);
  const inspectWaiting = useRef<{ id: string; x: number; y: number } | null>(null);
  const inspectAt = async (clientX: number, clientY: number) => {
    const found = inspect && pointIn(clientX, clientY);
    if (!inspect || !found) return;
    if (!found.frame) {
      if (!isDrawn(found.copy.id) && !isComponentPiece(found.copy.id)) {
        inspectWaiting.current = { id: found.copy.id, x: found.x, y: found.y };
        setInspectLive(found.copy.id);
      }
      return;
    }
    await inspectOn(found.copy, found.frame, found.x, found.y);
  };
  const inspectOn = async (copy: (typeof copies)[number], frame: HTMLIFrameElement, x: number, y: number) => {
    if (!inspect) return;
    const found = { copy, frame, x, y };
    const hit = await handoffSourceAt(found.frame, found.x, found.y, inspect.elements);
    const key = hit ? `${hit.file}:${hit.line}` : "";
    setInspected(hit ? { id: key, copyId: found.copy.id, box: hit.box } : null);
    setEchoes([]);
    // Whatever is tapped is a section of the code; on bare page it is the screen itself.
    select(hit ? { kind: "section", file: hit.file, line: hit.line, endLine: hit.endLine, screenId: found.copy.screen.id } : { kind: "frame", screenId: found.copy.screen.id });
    if (hit) void echo(found.copy, key, (frame) => handoffPartBox(frame, hit.find, hit.index));
  };
  // The element selected to edit, and the screen it is on; only while it is still the one the page holds.
  const [pickedOn, setPickedOn] = useState<{ selector: string; copyId: string } | null>(null);
  const picked = pickedOn && copyOf.has(pickedOn.copyId) && picking?.target && pickedOn.selector === picking.target.selector ? { copyId: pickedOn.copyId, part: picking.target } : null;
  // Words being typed over, on the screen they are on.
  const [typed, setTyping] = useState<{ part: Part; copyId: string; /** For a component instance: the prop of it these words are, which is what typing changes. */ prop?: string } | null>(null);
  const typing = typed && copyOf.has(typed.copyId) ? typed : null;
  const pickingNow = useRef(picking);
  useEffect(() => {
    pickingNow.current = picking;
  });
  const [wasPlacing, setWasPlacing] = useState(false);
  if (placing !== wasPlacing) {
    setWasPlacing(placing);
    // Leaving comment mode drops one that was never posted.
    if (!placing) setDraft(null);
  }

  // Opening the layers docks both panels to the window's edges, full height: the canvas is what is between them, so a view that is fitted or
  // focused (asked for, or the window changing) is centred there and not behind them. Docking, undocking or dragging a panel's width never
  // moves the view itself. (Floating, they sit over the canvas as they always did.) The card on the right is as wide as the person has dragged it.
  const docked = layersOpen;
  const [cardWidth, setCardWidth] = useState(PROPERTIES_MIN);
  const [layersWidth, setLayersWidth] = useState(LAYERS_MIN);
  const resizeLayers = useRef<{ x: number; width: number } | null>(null);
  useEffect(() => {
    try {
      const kept = Number(window.localStorage.getItem(LAYERS_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the width kept in this browser can only be read once the page is there
      if (kept) setLayersWidth(Math.min(LAYERS_MAX, Math.max(LAYERS_MIN, kept)));
    } catch {
      // Nothing kept: it opens at its least.
    }
  }, []);
  const dock = {
    left: docked ? Math.min(LAYERS_MAX, Math.max(LAYERS_MIN, layersWidth)) : 0,
    right: docked ? Math.min(PROPERTIES_MAX, Math.max(PROPERTIES_MIN, cardWidth)) : 0,
  };
  const centreX = (room: { width: number }) => dock.left + (room.width - dock.left - dock.right) / 2;

  // The part of the canvas that isn't under the toolbar.
  const clear = (room: { width: number; height: number }) => ({ width: room.width - dock.left - dock.right - INSET.side * 2, height: room.height - INSET.top - INSET.side });
  // As tall as the room, and as wide as the row is: the start of it at the left, unless all of it fits.
  const fitted = (room: { width: number; height: number }): View => {
    const view = fitView({ width, height }, { width: room.width - dock.left - dock.right, height: room.height }, INSET, MIN_ZOOM);
    return { ...view, x: view.x + dock.left };
  };

  // Laid out once the room has stopped changing.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    let timer = 0;
    const observer = new ResizeObserver(([entry]) => {
      const room = { width: entry.contentRect.width, height: entry.contentRect.height };
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setSize(room), SETTLE_MS);
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      window.clearTimeout(timer);
    };
  }, []);

  // And kept fitted as the room or the row changes (a page turning out taller), until somebody moves it.
  useEffect(() => {
    if (size && !touched.current) camera.set(fitted(size), { glide: revealed });
    if (size) setLaidOut(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [size, width, height]);

  // Once somebody has moved the view it is left where it is; but a device switched on or off moves every screen after
  // the first along, so the view goes as far as the copy nearest its middle did, and what is on screen stays put.
  const stood = useRef(placed);
  const shown = devices.map((on) => on.id).join();
  useLayoutEffect(() => {
    const before = stood.current;
    if (!size || !touched.current) return;
    camera.update((now) => {
      const shift = followShift(before, placed, { x: (size.width / 2 - now.x) / now.scale, y: (size.height / 2 - now.y) / now.scale });
      return shift.x || shift.y ? { ...now, x: now.x - shift.x * now.scale, y: now.y - shift.y * now.scale } : now;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shown]);
  // After the above, which looks at where the copies stood before this change.
  useLayoutEffect(() => {
    stood.current = placed;
  });

  // Notes are found on the pages the way comments are: they have a place in a screen too.
  const list = comments ? [...comments.list, ...comments.notes] : undefined;
  // The notes opened out past the lines they show at first.
  const [longNotes, setLongNotes] = useState<ReadonlySet<string>>(new Set());
  const visible = !!comments?.visible;
  const last = useRef("");
  const read = () => {
    if (!list) return;
    const next: typeof found = [];
    for (const { id: copyId, screen } of copies) {
      // A live screen's page, or the copy that is drawn instead.
      const frame = frames.current.get(copyId);
      const page = frame ? pageOf(frame) : copyPages.current.get(copyId);
      if (!page) continue;
      const anchors: Record<string, Anchor> = {};
      for (const comment of list) {
        if (setups && setupOf(comment.variant) !== setupOf(setups[screen.id])) continue;
        if (comment.device && comment.device !== copyOf.get(copyId)?.device.id) continue;
        // Left on one screen of a flow: it is on that screen alone, as its notes are.
        if (comment.anchor.flowScreen && comment.anchor.flowScreen !== screen.id) continue;
        anchors[comment.id] = comment.anchor;
      }
      if (draft?.copyId === copyId) anchors.draft = draft.anchor;
      const spots = page.spots(anchors) ?? {};
      for (const [id, spot] of Object.entries(spots)) next.push({ key: id === "draft" ? "draft" : `${id}@${copyId}`, id, copyId, spot });
    }
    const rect = box.current?.getBoundingClientRect();
    const moved = { left: rect?.left ?? 0, top: rect?.top ?? 0 };
    const signature = JSON.stringify([next, moved]);
    if (signature !== last.current) {
      last.current = signature;
      setFound(next);
      setOrigin(moved);
    }
  };
  // Drawn as copies, a screen's page is there once its copy is made, which is told here (the layers panel reads them too).
  const [pagesSeen, setPagesSeen] = useState(0);
  // When a screen is moved, resized or its page arrives or is measured; a camera frame needs none of this (it only compares, in `cullCopies`).
  useLayoutEffect(() => {
    readCullBoxes();
    cullCopies();
  }, [readCullBoxes, cullCopies, readyIds, pageHeights, pagesSeen, offsets, shapes, pieces, size, copiesChosen, flow, kept.length]);
  usePinWatch(() => [...frames.current.values()], read, visible && !!list, [list, draft, flow, setups, copies.map((copy) => copy.id).join(), pagesSeen]);

  // Asked for a comment from somewhere else (the list, a link): zoom to the screen it is on (the first device's copy
  // that has it), filling the clear part of the canvas. A pin tapped here is already in view, so it opens where it is and the canvas stays as it was left.
  const tapped = useRef<string | null>(null);
  const here = useRef(found);
  useEffect(() => {
    here.current = found;
  });
  const asked = comments?.focus;
  useEffect(() => {
    if (!asked || !size) return;
    if (tapped.current === asked.id) {
      tapped.current = null;
      return;
    }
    setPinOn(null);
    const entry = here.current.find((item) => item.id === asked.id);
    if (!entry) return;
    const spot = at(entry.copyId);
    const space = clear(size);
    const tall = heightOf(entry.copyId);
    const scale = Math.min(MAX_ZOOM, space.width / widthOf(entry.copyId), space.height / tall);
    touch(true);
    camera.set({ scale, x: centreX(size) - (spot.x + widthOf(entry.copyId) / 2) * scale, y: INSET.top + space.height / 2 - (spot.y + tall / 2) * scale });
    // Only when asked, not each time the layout or the size moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [asked]);

  // Asked to look at a section (a link in a copy doc): once the screens have arrived, the view goes to the box that holds its lines on the first screen that has
  // them, or to the first screen when none does (the lines are in a closed modal, or the words have changed since the link was made).
  const sectionKey = focusFind?.join("|");
  useEffect(() => {
    if (!sectionKey || !focusFind || !size || !revealed || !copies.length) return;
    let stop = false;
    const timers: number[] = [];
    const go = (attempt: number) => {
      if (stop) return;
      for (const copy of copies) {
        // A screen drawn as a static copy answers from its recorded geometry; a live one is read where it stands.
        const page = copyPages.current.get(copy.id);
        const doc = frames.current.get(copy.id)?.contentDocument;
        const found = page?.findBox ? page.findBox(focusFind) : doc ? boxOfTexts(doc, focusFind) : null;
        if (!found) continue;
        const spot = at(copy.id);
        const world = { x: spot.x + found.left * SCREEN_SCALE, y: spot.y + found.top * SCREEN_SCALE, width: found.width * SCREEN_SCALE, height: found.height * SCREEN_SCALE };
        const space = clear(size);
        // Not closer than 100%, with room around it: the section is seen among its page, not filling the window.
        const scale = Math.min(1 / SCREEN_SCALE, MAX_ZOOM, space.width / (world.width * 1.7), space.height / (world.height * 1.7));
        touch(true);
        // And outlined, so what it is can be seen.
        setInspected({ id: "section", copyId: copy.id, box: { left: found.left, top: found.top, width: found.width, height: found.height } });
        camera.set({ scale, x: centreX(size) - (world.x + world.width / 2) * scale, y: INSET.top + space.height / 2 - (world.y + world.height / 2) * scale }, { glide: true });
        return;
      }
      if (attempt < 3) {
        timers.push(window.setTimeout(() => go(attempt + 1), 600));
        return;
      }
      const first = copies[0];
      const spot = at(first.id);
      const space = clear(size);
      const tall = heightOf(first.id);
      const scale = Math.min(MAX_ZOOM, space.width / widthOf(first.id), space.height / tall);
      touch(true);
      camera.set({ scale, x: centreX(size) - (spot.x + widthOf(first.id) / 2) * scale, y: INSET.top + space.height / 2 - (spot.y + tall / 2) * scale }, { glide: true });
    };
    timers.push(window.setTimeout(() => go(0), 300));
    return () => {
      stop = true;
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // Once for each link, when the screens are in: not each time the layout or the size moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sectionKey, revealed, !!size]);

  // Asked for one screen or flow (`focus=<id>` in the address): once the screens are in, it is selected and the view goes to it.
  useEffect(() => {
    if (!focusId || !size || !revealed || !copies.length) return;
    const timer = window.setTimeout(() => {
      const section = shapes.find((one) => one.id === focusId);
      const key = copyKey("stage", focusId);
      const world = section ? { x: section.x, y: section.y, width: section.width, height: section.height } : copyOf.has(key) ? { ...at(key), width: widthOf(key), height: heightOf(key) } : null;
      if (!world) return;
      if (section) setShape(section.id);
      else setSelected(key);
      const space = clear(size);
      const scale = Math.min(1 / SCREEN_SCALE, MAX_ZOOM, space.width / (world.width * 1.2), space.height / (world.height * 1.2));
      touch(true);
      camera.set({ scale, x: centreX(size) - (world.x + world.width / 2) * scale, y: INSET.top + space.height / 2 - (world.y + world.height / 2) * scale }, { glide: true });
    }, 300);
    return () => window.clearTimeout(timer);
    // Once for each link, when the screens are in.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusId, revealed, !!size]);

  const zoomAt = (px: number, py: number, factor: number, animate = false) => {
    touch(true);
    camera.update((now) => zoomAbout(now, px, py, factor, { min: MIN_ZOOM, max: MAX_ZOOM }), { glide: animate });
  };

  // Pinch (which arrives as ctrl-wheel) and ⌘-scroll zoom; plain scrolling pans.
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const onWheel = (event: WheelEvent) => {
      // Over something that scrolls (the panel's properties) a plain scroll is its own: the canvas neither pans nor stops it. Pinch and ⌘-scroll still zoom the canvas.
      if (!event.ctrlKey && !event.metaKey && (event.target as Element | null)?.closest?.("[data-scroll]")) return;
      event.preventDefault();
      // Over an opened screen the canvas stays where it is, and the browser isn't zoomed instead.
      if (interactNow.current) return;
      if (event.ctrlKey || event.metaKey) {
        const rect = element.getBoundingClientRect();
        zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(-event.deltaY * 0.01));
      } else {
        touch(true);
        wheeledAt.current = performance.now();
        camera.panBy(-event.deltaX, -event.deltaY);
      }
    };
    element.addEventListener("wheel", onWheel, { passive: false });
    // Safari sends a pinch as gesture events, not as ctrl-wheel, and zooms the whole page unless they are taken.
    let pinched = 1;
    const onGestureStart = (event: Event) => {
      event.preventDefault();
      pinched = 1;
    };
    const onGestureChange = (event: Event) => {
      event.preventDefault();
      if (interactNow.current) return;
      const gesture = event as Event & { scale: number; clientX?: number; clientY?: number };
      const rect = element.getBoundingClientRect();
      zoomAt((gesture.clientX ?? rect.left + rect.width / 2) - rect.left, (gesture.clientY ?? rect.top + rect.height / 2) - rect.top, gesture.scale / pinched);
      pinched = gesture.scale;
    };
    const onGestureEnd = (event: Event) => event.preventDefault();
    element.addEventListener("gesturestart", onGestureStart);
    element.addEventListener("gesturechange", onGestureChange);
    element.addEventListener("gestureend", onGestureEnd);
    return () => {
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("gesturestart", onGestureStart);
      element.removeEventListener("gesturechange", onGestureChange);
      element.removeEventListener("gestureend", onGestureEnd);
    };
    // Set up once: what it calls only sets state and a ref, which don't change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Escape lets go of a selected screen first; with none selected it falls through, and the page closes the canvas.
  const selectedNow = useRef(selected);
  useEffect(() => {
    selectedNow.current = selected;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      // Escape in a text box is that box's own (words being typed over a part).
      if (event.key !== "Escape" || (event.target as HTMLElement | null)?.tagName === "TEXTAREA") return;
      // An opened screen goes back first, then a selection lets go, then the page closes the canvas.
      if (interactNow.current) {
        event.stopPropagation();
        closeInteract();
        return;
      }
      // The frame tool goes first, then a frame that is selected.
      if (bunchNow.current.copies.length || bunchNow.current.frames.length) {
        event.stopPropagation();
        setBunch({ copies: [], frames: [] });
        return;
      }
      if (textingNow.current) {
        event.stopPropagation();
        setTexting(false);
        return;
      }
      if (shapingNow.current) {
        event.stopPropagation();
        setShaping(null);
        setSketch(null);
        setPenned([]);
        return;
      }
      if (framingNow.current || shapeNow.current) {
        event.stopPropagation();
        if (framingNow.current) {
          setFraming(false);
          setSketch(null);
        } else setShape(null);
        return;
      }
      // A screen that was tapped keeps the keyboard's focus ring, which would read as still selected.
      if ((event.target as HTMLElement | null)?.closest?.("[data-screen]")) (event.target as HTMLElement).blur();
      // What is selected for the handoff lets go too: its panel is beside the canvas, and closes with it.
      const handoff = inspecting.current;
      if (handoff) letGoInspect.current();
      if (!selectedNow.current) {
        if (handoff) event.stopPropagation();
        return;
      }
      // With an element selected in it too, the same press lets go of both: the page hears it and lets go of its part.
      if (!pickingNow.current?.target) event.stopPropagation();
      setSelected(null);
    };
    // Before the page's own, which listens after this in the same pass.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);
  // Undo and redo for everything on the canvas: where screens, components, text, images and frames are, what they are, and what is in what. Each change is
  // kept as the three things the canvas is made of; changes that follow one another quickly (a drag, a resize, a paste and its tidying) are one step, and
  // none is kept while the pointer is still down.
  const history = useRef<{ past: Snap[]; future: Snap[]; now: Snap }>({ past: [], future: [], now: { offsets, pieces, shapes } });
  const latest = useRef<Snap>({ offsets, pieces, shapes });
  const { cloudStatus, markMine, mine, stickies, stickyNow, user } = useCanvasSaving({ historyRef: history, base, cloud, dev, deviceChoice, offsets, onDeviceChoice, page, pieces, setOffsets, setPage, setPieces, setShapes, shapes, viewOnly });
  const pressed = useRef(false);
  useEffect(() => {
    latest.current = { offsets, pieces, shapes };
  });
  useEffect(() => {
    const set = (on: boolean) => () => void (pressed.current = on);
    const [down, up] = [set(true), set(false)];
    window.addEventListener("pointerdown", down, true);
    window.addEventListener("pointerup", up, true);
    window.addEventListener("pointercancel", up, true);
    return () => {
      window.removeEventListener("pointerdown", down, true);
      window.removeEventListener("pointerup", up, true);
      window.removeEventListener("pointercancel", up, true);
    };
  }, []);
  // A layer measured again (a component drawn at a new size, a text fitted to its words) changes its width and height and nothing else. That is the canvas catching up
  // with a change, not one made: if it were a step of its own, the first undo would only undo the measuring, which measures again, which would clear the redo.
  const onlyMeasured = (a: Snap, b: Snap) =>
    a.offsets === b.offsets &&
    a.shapes === b.shapes &&
    a.pieces.length === b.pieces.length &&
    a.pieces.every((piece, at) => piece === b.pieces[at] || JSON.stringify({ ...piece, width: 0, height: 0 }) === JSON.stringify({ ...b.pieces[at], width: 0, height: 0 }));
  useEffect(() => {
    const h = history.current;
    if (h.now.offsets === offsets && h.now.pieces === pieces && h.now.shapes === shapes) return undefined;
    let timer = 0;
    const commit = () => {
      if (pressed.current) {
        timer = window.setTimeout(commit, 150);
        return;
      }
      if (onlyMeasured(h.now, { offsets, pieces, shapes })) {
        h.now = { offsets, pieces, shapes };
        return;
      }
      h.past.push(h.now);
      if (h.past.length > 100) h.past.shift();
      h.future = [];
      h.now = { offsets, pieces, shapes };
    };
    timer = window.setTimeout(commit, 300);
    return () => window.clearTimeout(timer);
  }, [offsets, pieces, shapes]);
  const refit = useRef<(list: Piece[]) => void>(() => {});
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key !== "z" && key !== "y") return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA"].includes(target?.tagName ?? "")) return;
      // A canvas that is closed stays loaded out of sight: its keys are not for it then.
      if (box.current?.closest("[inert]")) return;
      // With edits made and not saved, these keys undo and redo those (the page's own doing), not what was done on the canvas.
      if (pickingNow.current?.busy) return;
      const redo = key === "y" || event.shiftKey;
      const h = history.current;
      // A change not yet kept as a step is kept now, so undoing straight after it undoes it.
      const live = latest.current;
      if (live.offsets !== h.now.offsets || live.pieces !== h.now.pieces || live.shapes !== h.now.shapes) {
        if (onlyMeasured(h.now, live)) h.now = live;
        else {
          h.past.push(h.now);
          h.now = live;
          h.future = [];
        }
      }
      const snap = redo ? h.future.pop() : h.past.pop();
      if (!snap) return;
      event.preventDefault();
      (redo ? h.past : h.future).push(h.now);
      h.now = snap;
      setOffsets(snap.offsets);
      setPieces(snap.pieces);
      setShapes(snap.shapes);
      refit.current(snap.pieces);
      // What is selected may no longer be there.
      setSelected((now) => (now && isPiece(now) && !snap.pieces.some((piece) => copyKey("stage", piece.id) === now) ? null : now));
      setShape((now) => (now && !snap.shapes.some((one) => one.id === now) ? null : now));
      setBunch({ copies: [], frames: [] });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // A press on a screen or its name moves that screen (`screen`, from where it was: `origin`), and only that screen (or all that are
  // selected together, if it is one of them). One on the canvas around them draws a box that selects what it touches; with Space
  // held, a press anywhere pans instead, as in Figma.
  const drag = useRef<CanvasDrag | null>(null);
  const space = useRef(false);
  const [panning, setPanning] = useState(false);
  useEffect(() => {
    const hold = (on: boolean) => {
      space.current = on;
      setPanning(on);
    };
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      // A screen is a button, and is focused once tapped: Space still pans then. Any other button keeps Space for itself.
      const onScreen = !!target?.closest("[data-screen]");
      if (event.code !== "Space" || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || (target?.tagName === "BUTTON" && !onScreen)) return;
      event.preventDefault();
      if (!event.repeat) hold(true);
    };
    const up = (event: KeyboardEvent) => event.code === "Space" && hold(false);
    const away = () => hold(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
  }, []);
  // Several things selected at once, by a box drawn round them: screens (by their copies' keys) and frames. One thing is the ordinary selection.
  const [bunch, setBunch] = useState<{ copies: string[]; frames: string[] }>({ copies: [], frames: [] });
  const bunchNow = useRef(bunch);
  useEffect(() => {
    bunchNow.current = bunch;
  });
  const [lasso, setLasso] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null);
  // Shift adds a thing to the selection, or takes it out when it is in.
  const toggleSelected = (copy?: string, frame?: string) => {
    const now = bunchNow.current;
    const base = now.copies.length || now.frames.length ? now : { copies: selectedNow.current ? [selectedNow.current] : [], frames: shapeNow.current ? [shapeNow.current] : [] };
    const flip = (list: string[], id?: string) => (id ? (list.includes(id) ? list.filter((one) => one !== id) : [...list, id]) : list);
    setBunch({ copies: flip(base.copies, copy), frames: flip(base.frames, frame) });
    setSelected(null);
    setShape(null);
    if (pickingNow.current?.target) pickingNow.current.onPick(null, null);
  };
  // Where everything in the group is, to move it all by the same distance from there. What is in a selected frame goes with it.
  const groupBase = (): GroupBase => {
    const keys = new Set(bunch.copies);
    for (const id of bunch.frames) for (const key of childrenOf(id)) keys.add(key);
    const all = new Set(bunch.frames.flatMap((id) => [id, ...framesIn(id)]));
    return {
      copies: Object.fromEntries([...keys].map((key) => [key, offsets[key] ?? { x: 0, y: 0 }])),
      frames: Object.fromEntries(shapes.filter((one) => all.has(one.id)).map((one) => [one.id, { x: one.x, y: one.y }])),
    };
  };
  const moveGroup = (base: GroupBase, dx: number, dy: number) => {
    setOffsets((now) => ({ ...now, ...Object.fromEntries(Object.entries(base.copies).map(([key, from]) => [key, { x: from.x + dx, y: from.y + dy }])) }));
    setShapes((now) => now.map((one) => (base.frames[one.id] ? { ...one, x: base.frames[one.id].x + dx, y: base.frames[one.id].y + dy } : one)));
  };
  /** How far a group has been dragged from where it was pressed, read from one layer in it (they all go the same way). */
  const gone = (base: GroupBase) => {
    const [frameId, was] = Object.entries(base.frames)[0] ?? [];
    const now = frameId ? shapes.find((one) => one.id === frameId) : undefined;
    if (now && was) return { x: now.x - was.x, y: now.y - was.y };
    const [key, from] = Object.entries(base.copies)[0] ?? [];
    const at = key ? offsets[key] : undefined;
    return at && from ? { x: at.x - from.x, y: at.y - from.y } : { x: 0, y: 0 };
  };
  // What a box drawn from one corner to another (in the canvas's window) touches: a frame, or a screen not already in a frame that is touched.
  const touching = (area: { x: number; y: number; x2: number; y2: number }) => {
    const now = camera.target;
    const left = (Math.min(area.x, area.x2) - now.x) / now.scale;
    const top = (Math.min(area.y, area.y2) - now.y) / now.scale;
    const right = (Math.max(area.x, area.x2) - now.x) / now.scale;
    const bottom = (Math.max(area.y, area.y2) - now.y) / now.scale;
    const hits = (x: number, y: number, width: number, height: number) => x < right && x + width > left && y < bottom && y + height > top;
    const frames = isolated ? [] : shapes.filter((one) => hits(one.x, one.y, one.width, one.height)).map((one) => one.id);
    const screens = copies
      .filter((copy) => {
        if (!inIsolation(copy.id)) return false;
        const spot = at(copy.id);
        const parent = parentOf(copy.id);
        return hits(spot.x, spot.y, widthOf(copy.id), heightOf(copy.id)) && !(parent && frames.includes(parent));
      })
      .map((copy) => copy.id);
    return { copies: screens, frames };
  };
  const altNow = useRef(false);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const { alt, cursor, setCursor, worldOf } = useAltMeasure({ altNow, box, camera, lastPointer });
  const { clearGuides, everythingBut, gapSpans, groupRect, guides, lineUp, setGuides } = useSnapGuides({ at, camera, copies, heightOf, placed, shapes, widthOf });
  // F: the frame tool. A drag draws a frame (a click makes a square one), and the tool is let go of when it has. Escape lets go of it first.
  const [framing, setFraming] = useState(false);
  // What the frame tool draws: a frame, or a section (Shift S), chosen from the menu beside it.
  const [framingKind, setFramingKind] = useState<"frame" | "section">("frame");
  // A shape tool in hand (R rectangle, O ellipse, L line, P pen): the first three are drawn by dragging; the pen by clicking its points, ending on Enter, a double-click, or a click back on the first.
  const [shaping, setShaping] = useState<CanvasShape | null>(null);
  const [penned, setPenned] = useState<{ x: number; y: number }[]>([]);
  const [penAt, setPenAt] = useState<{ x: number; y: number } | null>(null);
  // The shape last chosen from the bar's shapes menu: what its button holds.
  const [shapeKind, setShapeKind] = useState<CanvasShape>("rectangle");
  // The sticky note tool (S): the colour a new one is, and the one whose words are being typed.
  const [stickyColor, setStickyColor] = useState<string>(STICKY_COLORS[0].color);
  const [editingSticky, setEditingSticky] = useState<string | null>(null);
  const shapingNow = useRef<CanvasShape | null>(null);
  useEffect(() => {
    shapingNow.current = shaping;
  });
  const [sketch, setSketch] = useState<{ x: number; y: number; x2: number; y2: number } | null>(null);
  const [shape, setShape] = useState<string | null>(null);
  // The frame under the pointer, outlined as an element is on a page. What is in a frame is reached through it, as on a page: pointing at it
  // is pointing at the frame, and ⌘ (or Ctrl) reaches the piece in it, and then the element in that.
  // Which frame the pointer is over: outside React's state (see `hover-store.ts`), so passing from one frame to the next doesn't draw the whole canvas again.
  const [hover] = useState(createHoverStore);
  const setHoverShape = hover.set;
  // A text or image under the pointer: outlined as a frame is, selected or not.
  const [hoverLayer, setHoverLayer] = useState<string | null>(null);
  // The other ways the selected component can be shown, once one is selected.
  const selectedStory = selected && isPiece(selected) ? pieces.find((piece) => copyKey("stage", piece.id) === selected && !piece.kind)?.story : undefined;
  const variants = useVariants(selectedStory, !viewOnly && !!selectedStory);
  const parentOf = (id: string) => (isPiece(id) ? pieces.find((piece) => copyKey("stage", piece.id) === id)?.parent : undefined);
  // T: the text tool. A click puts a text where it is; it is typed in at once, and again on a double click.
  const [texting, setTexting] = useState(false);
  // The move tool is the one in hand when no other is: not while framing, drawing a shape, writing text or placing a comment.
  const moving = !framing && !texting && !shaping && !placing;
  const [writing, setWriting] = useState<string | null>(null);
  const textingNow = useRef(false);
  const framingNow = useRef(false);
  const framingKindNow = useRef<"frame" | "section">("frame");
  const shapeNow = useRef<string | null>(null);
  useEffect(() => {
    framingNow.current = framing;
    framingKindNow.current = framingKind;
    textingNow.current = texting;
    shapeNow.current = shape;
  });
  const removeFrameNow = useRef<(id: string) => void>(() => {});
  const componentNow = useRef<(key: string) => boolean>(() => false);
  /** The page screen that is selected, if one is (a route the prototype has), for Delete to ask about. */
  const deletePageNow = useRef<((screen: { id: string; name: string }) => void) | undefined>(undefined);
  const pageNow = useRef<(() => { id: string; name: string } | null) | null>(null);
  const deleteGroupNow = useRef<(together: { copies: string[]; frames: string[] }) => void>(() => {});
  const movingShape = useRef<{ id: string; x: number; y: number; from: { x: number; y: number }; scale: number; group?: GroupBase; dup?: Chosen; /** What a copy would be of, kept from the press: Alt pressed later, during the drag, makes it then. */ canDup?: Chosen; copied?: boolean; moved?: boolean; /** Pressed with Shift while already selected: let go of without moving, it leaves the selection. */ shifted?: boolean } | null>(null);
  deletePageNow.current = onDeletePage;
  pageNow.current = () => {
    const keys = bunchNow.current.copies.length ? bunchNow.current.copies : selectedNow.current ? [selectedNow.current] : [];
    const screen = keys.length === 1 && !isPiece(keys[0]) ? copyOf.get(keys[0])?.screen : undefined;
    return screen?.params.go && !screen.url ? { id: screen.id, name: screen.name } : null;
  };
  useEffect(() => {
    removeFrameNow.current = removeFrame;
    deleteGroupNow.current = (together) => {
      const gone = new Set(together.copies.filter(isPiece));
      for (const id of together.frames) for (const key of childrenOf(id)) gone.add(key);
      setPieces((now) => now.filter((piece) => !gone.has(copyKey("stage", piece.id))));
      setOffsets((now) => Object.fromEntries(Object.entries(now).filter(([key]) => !gone.has(key))));
      const goneFrames = new Set(together.frames.flatMap((id) => [id, ...framesIn(id)]));
      setShapes((now) => now.filter((one) => !goneFrames.has(one.id)));
      setBunch({ copies: [], frames: [] });
    };
  });

  // Pressing a frame, on its body or its name, selects it and (dragged) moves it, with the others if it is one of several selected.
  // A recorded flow's section: it can be selected and moved as a whole (its screens with it), but its shape is not worked on here and nothing in it is moved alone; the viewer is where a flow is changed.
  const isFlow = (one: CanvasFrame | undefined) => !!one?.section && pieces.some((piece) => piece.parent === one.id && piece.kind === "state");
  // A screen of a recorded flow: selected, played, noted and pulled taller by its bottom edge, and nothing else (the viewer is where a flow is changed).
  const isFlowScreen = (key: string) => {
    const piece = pieceByKey(key);
    return piece?.kind === "state" && isFlow(shapes.find((one) => one.id === piece.parent));
  };
  // Resizing from the eight handles on a selected frame or image, as in Figma: a corner keeps its opposite one still, an edge moves only itself, Shift keeps
  // the proportions (from a corner) and Alt grows it from the middle. A frame follows the pointer; an image shows its new box and takes it on letting go.
  const resizeFrom = useRef<{ id: string; image: boolean; handle: [number, number]; px: number; py: number; start: Area; base: number } | null>(null);
  const { applyFixed, childrenOf, endResize, fitComponent, fitFrame, fitText, fitWords, framesIn, hugComponent, measureDirect, moveResize, popping, refitHugs, resizeDraft, startResize } = useFrameResize({ at, camera, clearGuides, cloud, copyOf, copyPages, everythingBut, frames, framesByParent, heightOf, pieceByKey, pieces, placed, refit, resizeFrom, setGuides, setOffsets, setPieces, setShapes, shapes, textEls, view, widthOf });
  // A note written (or taken away): kept on the screen, and its section has the room for it, or has it back.
  const keepNote = (id: string, text: string) => {
    const note = text.trim();
    const owner = pieceByKey(id);
    setNoting(null);
    if (!owner || note === owner.story) return;
    setPieces((all) => all.map((piece) => (piece.id === owner.id ? { ...piece, story: note } : piece)));
    if (owner.parent) {
      const mine = pieces.filter((piece) => piece.parent === owner.parent && piece.kind === "state").map((piece) => ({ tall: heightOf(copyKey("stage", piece.id)), noted: piece.id === owner.id ? !!note : !!piece.story }));
      setShapes((all) => all.map((one) => (one.id === owner.parent ? { ...one, height: flowSectionHeight(mine) } : one)));
    }
  };
  // `only`: just that side was given a size (typed in its field), so just that side becomes fixed, from hug or fill; the other keeps how it is sized.
  /** A box of the world (in the canvas's own units), made once for each of the layer's export settings and saved as files (see `exportLayer`). */
  const exportBox = async (rect: { x: number; y: number; width: number; height: number }, name: string, settings: ExportSetting[]) => {
    const world = worldEl.current;
    if (!world) throw new Error("Nothing drawn.");
    // The pictures as they were dropped, where they were kept, in place of the shrunk ones the canvas draws.
    const swaps = await originalSwaps(pictures);
    for (const setting of settings) await exportLayer(world, rect, 1 / SCREEN_SCALE, name, setting, swaps);
  };
  /**
   * Set as thumbnail: the top of a screen (or a frame), a phone's shape as a tile is, drawn as `exportLayer` draws and kept as the prototype's picture on
   * this Mac in place of the one the studio takes (see `local-preview.ts`). Only for a working copy: a pushed version's picture is made when it is pushed.
   */
  const setThumbnail = async (rect: { x: number; y: number; width: number; height: number }) => {
    const world = worldEl.current;
    if (!world || !cloud) return;
    notify("Setting the thumbnail");
    try {
      const height = Math.min(rect.height, Math.round(rect.width * THUMB_ASPECT));
      const picture = await drawLayer(world, { ...rect, height }, 1 / SCREEN_SCALE, { id: "thumbnail", size: `${THUMB_PIXELS}w`, format: "jpeg", quality: 80 }, await originalSwaps(pictures));
      const form = new FormData();
      form.set("slug", cloud.slug);
      form.set("file", picture, "thumbnail.jpg");
      const sent = (await fetch("/api/thumbnail", { method: "POST", body: form }).then((response) => response.json()).catch(() => null)) as { ok: boolean; error?: string } | null;
      if (sent?.ok) notify("Thumbnail set");
      else notify(sent?.error ?? "The studio didn't answer. Try again.", true);
    } catch {
      notify("That screen couldn't be drawn. Try again once it has loaded.", true);
    }
  };
  // Twice on a flow screen's bottom edge: the whole page is shown; twice again, a phone's height.
  const expandScreen = (key: string) => {
    const owner = pieceByKey(key);
    if (owner?.kind !== "state") return;
    const phone = copyOf.get(key)?.device.height ?? owner.height;
    const full = Math.max(phone, Math.round(pageHeights[key] ?? 0), owner.state?.full ?? 0);
    const height = owner.height >= full ? phone : full;
    setPieces((all) => all.map((piece) => (piece.id === owner.id ? { ...piece, height, props: { ...piece.props, h: height } } : piece)));
    if (owner.parent) {
      const mine = pieces.filter((piece) => piece.parent === owner.parent && piece.kind === "state").map((piece) => ({ tall: piece.id === owner.id ? height * SCREEN_SCALE : heightOf(copyKey("stage", piece.id)), noted: !!piece.story }));
      setShapes((all) => all.map((one) => (one.id === owner.parent ? { ...one, height: flowSectionHeight(mine) } : one)));
    }
  };
  const sizePiece = (id: string, width: number, height: number, only?: "width" | "height") => {
    // A flow's screen is only as tall as it is pulled to.
    if (isFlowScreen(id) && only === "width") return;
    if (pieceByKey(id)?.kind === "text") requestAnimationFrame(() => fitText(id, width));
    if (pieceByKey(id) && !pieceByKey(id)!.kind) {
      setPieces((all) =>
        all.map((piece) =>
          copyKey("stage", piece.id) === id
            ? { ...piece, ...(only !== "height" ? { fixedWidth: width } : {}), ...(only !== "width" ? { fixedHeight: height } : {}), sizing: only ? { ...piece.sizing, [only]: undefined } : undefined }
            : piece,
        ),
      );
      requestAnimationFrame(() => fitComponent(id, only === "height" ? undefined : width, only === "width" ? undefined : height));
      return;
    }
    setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) !== id ? piece : piece.kind === "text" ? { ...piece, width, sizing: { ...piece.sizing, width: undefined }, props: { ...piece.props, w: width } } : { ...piece, width, height, sizing: undefined, props: { ...piece.props, w: width, h: height } })));
  };
  // Filling needs room to fill: a frame that hugs what is in it has none, so the frame it is filling is given a size of its own on that side (the one it has now), as Figma does.
  const roomToFill = (parentId: string | undefined, side: "width" | "height") => {
    const parent = shapes.find((one) => one.id === parentId);
    if (parent && frameMode(parent, side) === "hug") setShapes((all) => all.map((one) => (one.id === parentId ? { ...one, sizing: { ...one.sizing, [side]: "fixed" as const } } : one)));
  };
  // Pinning a layer (or letting it go) from its panel: its distances to the frame's edges are read afresh from where it is.
  const pinLayer = (id: string, axis: "x" | "y", value: "none" | "start" | "end" | "both" | "center") => {
    pinMemo.current.delete(id);
    const set = (pin: CanvasFrame["pin"]) => {
      const next = { ...pin, [axis]: value === "none" ? undefined : value };
      return next.x || next.y ? next : undefined;
    };
    if (id.startsWith("frame:")) setShapes((all) => all.map((one) => (one.id === id.slice(6) ? { ...one, pin: set(one.pin) } : one)));
    else setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, pin: set(piece.pin) } : piece)));
  };
  // How a layer is sized along a side, from its panel.
  const modePiece = (id: string, side: "width" | "height", mode: "fixed" | "hug" | "fill") => {
    const piece = pieceByKey(id);
    if (!piece) return;
    if (mode === "fill") roomToFill(piece.parent, side);
    if (mode === "hug" && piece.kind === "text" && side === "width") return fitWords(id);
    if (!piece.kind) {
      // A component hugs when it has no size of its own on that side; fixed keeps the size it has; fill takes what the layout leaves.
      // Filling keeps the size it has until the layout gives it the room's.
      const fills = mode === "fill";
      setPieces((all) => all.map((one) => (copyKey("stage", one.id) !== id ? one : { ...one, ...(fills ? {} : side === "width" ? { fixedWidth: mode === "fixed" ? one.width : undefined } : { fixedHeight: mode === "fixed" ? one.height : undefined }), sizing: { ...one.sizing, [side]: fills ? "fill" : undefined } })));
      if (!fills) requestAnimationFrame(() => fitComponent(id, side === "width" ? (mode === "fixed" ? piece.width : 0) : undefined, side === "height" ? (mode === "fixed" ? piece.height : 0) : undefined));
      return;
    }
    setPieces((all) =>
      all.map((one) => {
        if (copyKey("stage", one.id) !== id) return one;
        const sizing = { ...one.sizing, [side]: mode === "fill" ? "fill" : undefined };
        // A text set to its own width keeps the one it has.
        return one.kind === "text" && side === "width" && mode === "fixed" ? { ...one, sizing, props: { ...one.props, w: one.width } } : { ...one, sizing };
      }),
    );
  };
  /** A prop of one component instance, and of no other. */
  const setPieceProp = (id: string, key: string, value: string | number | boolean) => setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, props: { ...piece.props, [key]: value } } : piece)));
  /** Words inside one component instance, and no other. */
  const setPieceText = (id: string, selector: string, text: string) => setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, texts: { ...piece.texts, [selector]: text } } : piece)));
  // A size, line height or spacing set by hand is no longer the token it was linked to; one chosen from the tokens (`sizeVar` comes with it) is.
  const styleText = (id: string, patch: Partial<TextStyle>) => {
    // A style is a class the prototype's stylesheet must define before the code that names it is drawn.
    if (patch.typeStyle && cloud && cloud.slug !== STUDIO_CANVAS) void installTypeStyles(cloud.slug);
    setPieces((all) =>
      all.map((piece) => {
        if (copyKey("stage", piece.id) !== id) return piece;
        const props: Record<string, unknown> = { ...piece.props, ...patch };
        if ("size" in patch && !("sizeVar" in patch)) delete props.sizeVar;
        if ("lineHeight" in patch) delete props.leadingVar;
        if ("letterSpacing" in patch) delete props.trackingVar;
        // Changing any one thing about the type is no longer the style; choosing a style (`typeStyle` comes with it) is.
        if (!("typeStyle" in patch) && ("size" in patch || "weight" in patch || "lineHeight" in patch || "letterSpacing" in patch || "family" in patch)) delete props.typeStyle;
        if ("typeStyle" in patch && !patch.typeStyle) delete props.typeStyle;
        // Off is not kept: the text is as it was before.
        for (const key of ["decoration", "textShadow"] as const) if (key in patch && !patch[key]) delete props[key];
        if ("italic" in patch && !patch.italic) delete props.italic;
        return { ...piece, props };
      }),
    );
  };
  const HANDLES: [number, number][] = [[0, 0], [0.5, 0], [1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [0, 0.5]];
  const handlesFor = (id: string, image: boolean, area: Area, sides = false, fit?: (handle: [number, number]) => void, label?: string, tone = "var(--selection)", sticky = false) => {
    const corner = toScreen(area.x, area.y);
    const [w, h] = [area.width * view.scale, area.height * view.scale];
    return (
      <Fragment key={`resize-${id}`}>
        {image && resizeDraft ? <span aria-hidden style={{ left: corner.x, top: corner.y, width: w, height: h }} className="pointer-events-none absolute border border-[var(--selection)]" /> : null}
        {label ? (
          <span
            aria-hidden
            style={{ left: corner.x + w / 2, top: corner.y + h + 10, background: tone }}
            className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-[var(--r-sm)] px-1.5 py-0.5 text-11 font-medium tabular-nums text-[var(--selection-foreground)]"
          >
            {label}
          </span>
        ) : null}
        {[...HANDLES].sort((one, other) => Number(one[0] !== 0.5 && one[1] !== 0.5) - Number(other[0] !== 0.5 && other[1] !== 0.5)).filter(([hx, hy]) => (pieceByKey(id)?.kind !== "state" || (hx === 0.5 && hy === 1)) && (!sides || hy === 0.5) && (!sticky || (hx === 1 && hy === 0.5) || (hx !== 0.5 && hy !== 0.5))).map(([hx, hy]) => (
          <span
            key={`${hx}-${hy}`}
            onPointerDown={(event) => startResize(event, id, image, [hx, hy], { x: area.x, y: area.y, width: area.width, height: area.height })}
            onPointerMove={moveResize}
            // Twice on a handle fits that way (width, height or both) to what is inside.
            onDoubleClick={(event) => {
              event.stopPropagation();
              fit?.([hx, hy]);
            }}
            onPointerUp={(event) => {
              event.stopPropagation();
              endResize();
            }}
            style={
              hx !== 0.5 && hy !== 0.5
                ? { left: corner.x + w * hx, top: corner.y + h * hy, cursor: hx === hy ? "nwse-resize" : "nesw-resize" }
                : // An edge is not drawn: pulling anywhere along it scales that side (clear of the corners, which take their own).
                  hx === 0.5
                  ? { left: corner.x + EDGE_GRIP, top: corner.y + h * hy - EDGE_GRIP / 2, width: Math.max(0, w - EDGE_GRIP * 2), height: EDGE_GRIP, cursor: "ns-resize" }
                  : { left: corner.x + w * hx - EDGE_GRIP / 2, top: corner.y + EDGE_GRIP, width: EDGE_GRIP, height: Math.max(0, h - EDGE_GRIP * 2), cursor: "ew-resize" }
            }
            className={hx !== 0.5 && hy !== 0.5 ? "pointer-events-auto absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--selection)] bg-[var(--selection-foreground)]" : "pointer-events-auto absolute"}
          />
        ))}
      </Fragment>
    );
  };
  // The frame a frame would go into if let go with its middle at (x, y): the one drawn last that holds the point, never itself or what is in it.
  const frameTarget = (id: string, x: number, y: number) => {
    const own = new Set([id, ...framesIn(id)]);
    return [...shapes].reverse().find((one) => !one.shape && !own.has(one.id) && x >= one.x && x <= one.x + one.width && y >= one.y && y <= one.y + one.height)?.id;
  };
  // Moves things by amounts, as dragging does: a piece or screen by its offset, a frame (`frame:` and its id) with everything in it.
  const moveBy = (by: Record<string, { dx: number; dy: number }>) => {
    const offsetBy: Record<string, { x: number; y: number }> = {};
    const frameBy: Record<string, { dx: number; dy: number }> = {};
    for (const [id, move] of Object.entries(by)) {
      if (!move.dx && !move.dy) continue;
      if (id.startsWith("frame:")) {
        const frameId = id.slice(6);
        for (const one of [frameId, ...framesIn(frameId)]) frameBy[one] = move;
        for (const key of childrenOf(frameId)) offsetBy[key] = { x: move.dx, y: move.dy };
      } else offsetBy[id] = { x: move.dx, y: move.dy };
    }
    setOffsets((now) => ({ ...now, ...Object.fromEntries(Object.entries(offsetBy).map(([key, move]) => [key, { x: (now[key]?.x ?? 0) + move.x, y: (now[key]?.y ?? 0) + move.y }])) }));
    setShapes((now) => now.map((one) => (frameBy[one.id] ? { ...one, x: one.x + frameBy[one.id].dx, y: one.y + frameBy[one.id].dy } : one)));
  };
  // Lines up what is selected (with the box all of it makes, or with the frame a single layer is in) and spreads three or more evenly. Moving is as dragging
  // would be: a frame takes what is in it along.
  const alignSelected = (mode: AlignMode) => {
    type Item = { id: string; x: number; y: number; width: number; height: number };
    const held = new Set(bunch.frames);
    const inHeld = (key: string) => {
      for (let up = pieceByKey(key)?.parent; up; up = shapes.find((one) => one.id === up)?.parent) if (held.has(up)) return true;
      return false;
    };
    const ofFrame = (one: CanvasFrame): Item => ({ id: `frame:${one.id}`, x: one.x, y: one.y, width: one.width, height: one.height });
    const ofKey = (key: string): Item => ({ id: key, x: at(key).x, y: at(key).y, width: widthOf(key), height: heightOf(key) });
    let items: Item[];
    let bounds: Item | null = null;
    if (bunch.copies.length + bunch.frames.length > 1) {
      items = [...bunch.copies.filter((key) => copyOf.has(key) && !inHeld(key)).map(ofKey), ...shapes.filter((one) => held.has(one.id) && !(one.parent && held.has(one.parent))).map(ofFrame)];
    } else {
      const frame = shape ? shapes.find((one) => one.id === shape) : undefined;
      const key = !frame && selected && isPiece(selected) ? selected : undefined;
      const parent = shapes.find((one) => one.id === (frame ? frame.parent : key ? pieceByKey(key)?.parent : undefined));
      if (!parent || (!frame && !key)) return;
      bounds = ofFrame(parent);
      items = [frame ? ofFrame(frame) : ofKey(key!)];
    }
    if (!items.length) return;
    const left = bounds?.x ?? Math.min(...items.map((one) => one.x));
    const top = bounds?.y ?? Math.min(...items.map((one) => one.y));
    const right = bounds ? bounds.x + bounds.width : Math.max(...items.map((one) => one.x + one.width));
    const bottom = bounds ? bounds.y + bounds.height : Math.max(...items.map((one) => one.y + one.height));
    const by: Record<string, { dx: number; dy: number }> = {};
    if (mode === "spreadX" || mode === "spreadY") {
      if (items.length < 3) return;
      const x = mode === "spreadX";
      const sorted = [...items].sort((a, b) => (x ? a.x - b.x : a.y - b.y));
      const size = (one: Item) => (x ? one.width : one.height);
      const first = x ? sorted[0].x : sorted[0].y;
      const last = x ? sorted[sorted.length - 1].x + sorted[sorted.length - 1].width : sorted[sorted.length - 1].y + sorted[sorted.length - 1].height;
      const gap = (last - first - sorted.reduce((sum, one) => sum + size(one), 0)) / (sorted.length - 1);
      let cursor = first;
      for (const one of sorted) {
        by[one.id] = x ? { dx: cursor - one.x, dy: 0 } : { dx: 0, dy: cursor - one.y };
        cursor += size(one) + gap;
      }
    } else {
      for (const one of items) {
        by[one.id] = {
          dx: mode === "left" ? left - one.x : mode === "right" ? right - (one.x + one.width) : mode === "centerX" ? (left + right) / 2 - (one.x + one.width / 2) : 0,
          dy: mode === "top" ? top - one.y : mode === "bottom" ? bottom - (one.y + one.height) : mode === "middle" ? (top + bottom) / 2 - (one.y + one.height / 2) : 0,
        };
      }
    }
    moveBy(by);
  };
  // The arrow keys move what is selected (a frame takes what is in it): by a pixel, or by eight with Shift held; in an auto layout, one step along it. Not what is locked.
  const nudge = (dx: number, dy: number) => {
    const together = bunchNow.current;
    const many = together.copies.length + together.frames.length > 0;
    const chosen = many ? together.frames : shapeNow.current ? [shapeNow.current] : [];
    const top = chosen.filter((id) => !chosen.some((other) => other !== id && framesIn(other).includes(id)) && !frameState(id, "locked"));
    const inside = new Set(top.flatMap((id) => childrenOf(id)));
    const keys = (many ? together.copies : selectedNow.current ? [selectedNow.current] : []).filter((key) => copyOf.has(key) && !inside.has(key) && !stateOfKey(key, "locked") && !isFlowScreen(key));
    if (!keys.length && !top.length) return false;
    // One layer in an auto layout row or column is not moved by pixels: an arrow along the layout steps it past its neighbour, in the order it is laid out in (across it does nothing).
    // The layout orders by centre, so it is put past the neighbour's centre and the layout sets it down. One that is out of the layout (absolute) moves as any other.
    if (keys.length + top.length === 1) {
      const id = keys[0] ?? `frame:${top[0]}`;
      const parentId = keys[0] ? pieceByKey(keys[0])?.parent : shapes.find((one) => one.id === top[0])?.parent;
      const parent = shapes.find((one) => one.id === parentId);
      const mine = keys[0] ? pieceByKey(keys[0]) : shapes.find((one) => one.id === top[0]);
      if (parent?.layout && (parent.layout.direction === "row" || parent.layout.direction === "column") && !mine?.absolute) {
        const row = parent.layout.direction === "row";
        const step = row ? dx : dy;
        if (!step) return true;
        const boxOf = (key: string, frame?: CanvasFrame) => (frame ? { id: key, x: frame.x, y: frame.y, width: frame.width, height: frame.height } : { id: key, ...at(key), width: widthOf(key), height: heightOf(key) });
        const siblings = [
          ...pieces.filter((piece) => piece.parent === parent.id && !piece.absolute && !piece.hidden && copyOf.has(copyKey("stage", piece.id))).map((piece) => boxOf(copyKey("stage", piece.id))),
          ...shapes.filter((one) => one.parent === parent.id && !one.absolute && !one.hidden).map((one) => boxOf(`frame:${one.id}`, one)),
        ];
        const centre = (one: { x: number; y: number; width: number; height: number }) => (row ? one.x + one.width / 2 : one.y + one.height / 2);
        const ordered = siblings.sort((a, b) => centre(a) - centre(b));
        const at0 = ordered.findIndex((one) => one.id === id);
        const next = ordered[at0 + Math.sign(step)];
        if (at0 < 0 || !next) return true;
        // Past the neighbour by more than the layout counts as a tie (see `TIE` in canvas-layout.ts), or the order it remembers would win.
        const delta = centre(next) + Math.sign(step) * 2.5 - centre(ordered[at0]);
        moveBy({ [id]: row ? { dx: delta, dy: 0 } : { dx: 0, dy: delta } });
        return true;
      }
    }
    moveBy({ ...Object.fromEntries(keys.map((key) => [key, { dx, dy }])), ...Object.fromEntries(top.map((id) => [`frame:${id}`, { dx, dy }])) });
    return true;
  };
  const nudgeNow = useRef(nudge);
  useEffect(() => {
    nudgeNow.current = nudge;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const step = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[event.code];
      const target = event.target as HTMLElement | null;
      if (!step || event.metaKey || event.ctrlKey || event.altKey || viewOnly || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || box.current?.closest("[inert]")) return;
      // What is picked inside a screen is being edited: the arrow keys are not for moving the screen then.
      if (pickingNow.current?.target) return;
      const by = (event.shiftKey ? 8 : 1) * SCREEN_SCALE;
      if (nudgeNow.current(step[0] * by, step[1] * by)) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewOnly]);
  // Hidden and locked: a frame's setting reaches what is in it.
  const frameState = (id: string | undefined, what: "hidden" | "locked"): boolean => stateThrough(byId, id, what);
  // A placed component (not a text or an image): a page of its own, which the layers can open.
  const isComponentPiece = (id: string) => !!pieceByKey(id) && !pieceByKey(id)!.kind && !isMaster(pieceByKey(id));
  // A fork is orange and a component purple; either is what the canvas draws round it, as a frame's blue is.
  const pieceTone = (id: string) => (pieceByKey(id)?.fork && !pieceByKey(id)?.made ? "var(--fork)" : pieceByKey(id)?.made || isComponentPiece(id) ? "var(--component)" : "var(--selection)");
  const stateOfKey = (key: string, what: "hidden" | "locked") => {
    const piece = pieceByKey(key);
    return !!piece && (!!piece[what] || frameState(piece.parent, what));
  };
  const [renaming, setRenaming] = useState<string | null>(null);
  // ⌘R renames what is selected, as in Figma, and never reloads the canvas: in the layers panel when it is open, else a frame by its name on the canvas.
  const [renameAsk, setRenameAsk] = useState(0);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "KeyR" || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
      // A canvas that is closed stays loaded out of sight: the key isn't for it then.
      if (box.current?.closest("[inert]")) return;
      event.preventDefault();
      const target = event.target as HTMLElement | null;
      if (viewOnly || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      if (layersOpen) setRenameAsk((count) => count + 1);
      else if (shapeNow.current) setRenaming(shapeNow.current);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // `box` and `shapeNow` are refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layersOpen, viewOnly]);
  // The flow screen whose note is being written, under it.
  const [noting, setNoting] = useState<string | null>(null);
  const { moveLayer, renameLayer, toggleLayer } = useLayerActions({ framesIn, isFlowScreen, pieceByKey, setPieces, setShapes, shapes });
  // The frame that would take what is being dragged, outlined so it can be seen.
  const [dropInto, setDropInto] = useState<string | null>(null);
  const aimAt = (target: string | undefined) => setDropInto((now) => (now === (target ?? null) ? now : (target ?? null)));
  const updateFrame = (id: string, patch: Partial<CanvasFrame>) => {
    const was = shapes.find((one) => one.id === id);
    if (!was) return;
    const dx = (patch.x ?? was.x) - was.x;
    const dy = (patch.y ?? was.y) - was.y;
    if (dx || dy) {
      const inside = childrenOf(id);
      setOffsets((now) => ({ ...now, ...Object.fromEntries(inside.map((key) => [key, { x: (now[key]?.x ?? 0) + dx, y: (now[key]?.y ?? 0) + dy }])) }));
    }
    const nested = new Set(dx || dy ? framesIn(id) : []);
    setShapes((now) => now.map((one) => (one.id === id ? { ...one, ...patch } : nested.has(one.id) ? { ...one, x: one.x + dx, y: one.y + dy } : one)));
  };
  const removeFrame = (id: string) => {
    // A component's set is the component: deleting it is asked first, and deletes its code (see `deleteComponent`).
    const set = shapes.find((one) => one.id === id && one.set);
    if (set) return setDeletingSet(set);
    const inside = new Set(childrenOf(id));
    const gone = new Set([id, ...framesIn(id)]);
    setPieces((now) => now.filter((piece) => !piece.parent || !gone.has(piece.parent)));
    setOffsets((now) => Object.fromEntries(Object.entries(now).filter(([key]) => !inside.has(key))));
    setShapes((now) => now.filter((one) => !gone.has(one.id)));
    setShape(null);
  };
  // The frame a point is in, the one drawn last where several overlap; what is put down there belongs to it.
  // The frames' handlers are the same functions at every render (they call whatever the latest ones are), so a frame is not drawn again just because the canvas was.
  const frameLatest = useRef<{ down: FrameHandlers["down"]; move: FrameHandlers["move"]; up: FrameHandlers["up"]; menu: (event: React.MouseEvent, on: { frame: string }) => void } | null>(null);
  useLayoutEffect(() => {
    frameLatest.current = { down: frameDown, move: frameMove, up: frameUp, menu: openMenu };
  });
  const frameHandlers = useMemo<FrameHandlers>(
    () => ({
      down: (event, one) => frameLatest.current?.down(event, one),
      menu: (event, one) => frameLatest.current?.menu(event, { frame: one.id }),
      move: (event, one) => frameLatest.current?.move(event, one),
      up: () => frameLatest.current?.up(),
      enter: (id) => setHoverShape(id),
      leave: (id) => setHoverShape((now) => (now === id ? null : now)),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `setHoverShape` is the store's own, the same every render.
    [],
  );
  const frameAt = (x: number, y: number) => [...shapes].reverse().find((one) => !one.shape && x >= one.x && x <= one.x + one.width && y >= one.y && y <= one.y + one.height)?.id;
  const { addFrame, addShape, dropSticky, finishPath, pickFraming, pickShape, placeDevice, pulledTo, shapeActs, standIn } = useDrawingTools({ at, box, camera, copyOf, devices, frameAt, framesIn, framingKind, heightOf, loadingFrame, markMine, penned, pieces, setEditingSticky, setFraming, setFramingKind, setPenAt, setPenned, setPieces, setSelected, setShape, setShapeKind, setShapes, setShaping, setSketch, setStickyColor, setTexting, shapes, size, stickies, stickyColor, user, viewOnly, widthOf, worldOf });
  componentNow.current = (key: string) => !!pieceByKey(key)?.fork;
  useToolKeys({ componentNow, box, bunchNow,deleteGroupNow, deletePageNow, framingKindNow, pageNow, pickingNow, removeFrameNow, selectedNow, setFraming, setFramingKind, setOffsets, setPenned, setPieces, setSelected, setShape, setShaping, setSketch, setTexting, shapeActs, shapeNow, shapingNow, stickyNow, viewOnly });
  // Copying, cutting, pasting and duplicating what is on the canvas: placed components, text and images, and frames with what is in them.
  // The prototype's own screens stay as they are.
  const held = useRef<{ pieces: { piece: Piece; offset: { x: number; y: number } }[]; frames: CanvasFrame[] } | null>(null);
  const rand = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
  // A picture kept in this browser under a name, from the data it is already (an icon read off a component); the canvas sends it with the rest.
  const storeDataUrl = (data: string) => {
    const name = newId();
    pictures.set(name, data);
    try {
      localStorage.setItem(`proto:canvas-image:${name}`, data);
    } catch {
      // Storage full: it is there for this session, and not kept for the next.
    }
    return name;
  };
  // An element picked inside a screen (or a state) is what ⌘C takes, and ⌘V pulls it out onto the canvas the way an Alt drag does: as a fork of its own, put down in the
  // middle of the view. Layers are copied as before. Whichever was copied last is what ⌘V puts down.
  const heldPart = useRef<{ copyId: string; part: Part } | null>(null);
  const lastCopied = useRef<"layers" | "part">("layers");
  const { marquee, setMarquee, zoomTo, zooming } = useZoomBox({ boxRef: box, camera, size, touch });
  // Isolate: the one fork alone, at each width, the camera taken to them; leaving puts the camera back where it was. The rest of the canvas is only hidden.
  const enterIsolation = (key: string) => {
    const piece = pieceByKey(key);
    if (!piece || !size || isolated) return;
    const here = at(key);
    const others = ISOLATE_WIDTHS.filter((wide) => Math.abs(wide - piece.width) > 8);
    const across = piece.width * SCREEN_SCALE + others.reduce((sum, wide) => sum + wide * SCREEN_SCALE + DEVICE_GAP, 0);
    const tall = Math.max(piece.height, 720) * SCREEN_SCALE + LABEL_HEIGHT;
    const now = camera.target;
    setIsolated({ key, view: { x: now.x, y: now.y, scale: now.scale } });
    setBunch({ copies: [], frames: [] });
    setShape(null);
    setSelected(key);
    const scale = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.min((size.width - dock.left - dock.right) / (across + 160), size.height / (tall + 160))));
    touch(true);
    camera.set({ scale, x: centreX(size) - (here.x + across / 2) * scale, y: size.height / 2 - (here.y - LABEL_HEIGHT + tall / 2) * scale });
  };
  const leaveIsolation = () => {
    if (!isolated) return;
    const back = isolated.view;
    setIsolated(null);
    setIsoHeights({});
    touch(true);
    camera.set(back);
  };
  // Esc leaves it, once nothing inside is picked (that Esc is for letting go of that).
  useEffect(() => {
    if (!isolated) return undefined;
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Escape" || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || pickingNow.current?.target) return;
      leaveIsolation();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isolated]);
  // The zoom is offered to the bar above the canvas (see lib/canvas-zoom.ts): where it is now, and the ways to change it, which are read fresh when used.
  const zoomControls = useRef({ zoomIn: () => {}, zoomOut: () => {}, reset: () => {}, fit: () => {} });
  useEffect(() => {
    zoomControls.current = {
      zoomIn: () => size && zoomAt(size.width / 2, size.height / 2, 1.25, true),
      zoomOut: () => size && zoomAt(size.width / 2, size.height / 2, 1 / 1.25, true),
      reset: () => size && zoomAt(size.width / 2, size.height / 2, 1 / SCREEN_SCALE / camera.target.scale, true),
      fit: () => {
        if (!size) return;
        touch(false);
        camera.set(fitted(size), { glide: revealed });
      },
    };
  });
  // ⌘0 is 100%, ⌘+ and ⌘− step in and out: the same as the menu, in place of the browser's own page zoom while the canvas is open.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || box.current?.closest("[inert]")) return;
      const move = event.code === "Digit0" || event.code === "Numpad0" ? "reset" : ["Equal", "NumpadAdd"].includes(event.code) ? "zoomIn" : ["Minus", "NumpadSubtract"].includes(event.code) ? "zoomOut" : null;
      if (!move) return;
      event.preventDefault();
      zoomControls.current[move]();
    };
    window.addEventListener("keydown", down);
    return () => window.removeEventListener("keydown", down);
  }, []);
  useEffect(() => () => publishZoom(null), []);
  const shownId = interact?.id ?? (selected && placed.has(selected) && !placing ? selected : null);
  // Where a screen stands on the canvas now, in the canvas's own window: what an opened one grows from and shrinks back to.
  const standing = (id: string): Box => {
    const spot = at(id);
    return { left: view.x + spot.x * view.scale, top: view.y + spot.y * view.scale, width: widthOf(id) * view.scale, height: heightOf(id) * view.scale };
  };
  const openInteract = (id: string) => {
    setUsing(null);
    setPreviewOptions(false);
    // The press that opened it is over. A tap on a screen leaves it recorded as a drag begun (nothing clears it, as the
    // screen keeps the release to itself), and the next pointer movement over the canvas would carry the screen along.
    drag.current = null;
    // An element selected to edit is let go of: the screen is being used now, not picked from.
    if (picking?.target) picking.onPick(null, null);
    setSelected(id);
    setInteract({ id, open: false });
    // Painted where it stood first, so growing is seen.
    requestAnimationFrame(() => requestAnimationFrame(() => setInteract((now) => (now && now.id === id ? { ...now, open: true } : now))));
  };
  function closeInteract() {
    setInteract((now) => (now ? { ...now, open: false } : now));
    window.setTimeout(() => setInteract((now) => (now && !now.open ? null : now)), INTERACT_MS + 40);
  }
  // The element a pull takes: the one selected when the press is inside it, else the one a tap there would pick (the top-level group, as hover outlines it).
  const pullFind = useRef<Promise<{ part: Part | null; copyId: string; page?: FramePage }> | null>(null);
  /** The size of that element, once it is known: what the ghost that follows the pointer is drawn at. */
  const pullPicked = useRef<{ left: number; top: number; width: number; height: number } | null>(null);
  /** Where the outline that follows the pointer is, its top left in the window: where the piece is put down. */
  const ghostAt = useRef<{ x: number; y: number; grip: { x: number; y: number } } | null>(null);
  const grab = (event: React.PointerEvent, id: string) => {
    // With Space held, a press on a screen pans like anywhere else.
    if (placing || space.current) return;
    event.stopPropagation();
    // Alt on a screen of the prototype (a piece is copied, as it always was): the element under the pointer is pulled out, to be a component of its own on the canvas.
    if (event.altKey && !viewOnly && (!isPiece(id) || pieceByKey(id)?.kind === "state") && picking) {
      drag.current = { x: event.clientX, y: event.clientY, from: camera.target, moved: false, pan: false, pull: { copyId: id, fork: event.shiftKey } };
      pullPicked.current = null;
      ghostAt.current = null;
      pullFind.current = findPulled(id, event.clientX, event.clientY);
      void pullFind.current.then((found) => (pullPicked.current = found.part ? { left: found.part.box.left, top: found.part.box.top, width: found.part.box.width, height: found.part.box.height } : null));
      return;
    }
    // A press on the element that is picked in this screen drags that element among its siblings, not the screen. A component's top element is the component:
    // pressed, it is the component that is dragged.
    const componentTop = !!pieceByKey(id)?.fork && picked?.part.selector === "body > div > div";
    if (!event.altKey && !viewOnly && picking?.onMove && picked && picked.copyId === id && !componentTop) {
      const found = pointIn(event.clientX, event.clientY);
      const { left, top, width, height } = picked.part.box;
      if (found && found.copy.id === id && found.x >= left && found.x <= left + width && found.y >= top && found.y <= top + height) {
        drag.current = { x: event.clientX, y: event.clientY, from: camera.target, moved: false, pan: false, lift: { copyId: id, selector: picked.part.selector, page: found.page, state: "idle", released: false, last: { x: found.x, y: found.y } } };
        return;
      }
    }
    const alone = !bunch.copies.includes(id);
    // What a copy would be of is kept even without Alt: pressed during the drag, it is made then, as if it had been held from the start.
    const canDup = !viewOnly && !isFlowScreen(id) && (alone ? isPiece(id) : true) ? (alone ? { keys: [id], frames: [] } : selectedPieces()) : undefined;
    // A component's original is selected on the press, as in Figma (its frame picked, for its padding and size), not when the press ends: the press is still a drag.
    const entered = !event.shiftKey && !event.altKey && !(event.metaKey || event.ctrlKey) && isMaster(pieceByKey(id)) && enteredNow.current !== id && !writeOn;
    if (entered) {
      setShape(null);
      setSelected(id);
      void enterFork(id);
    }
    drag.current = { x: event.clientX, y: event.clientY, from: camera.target, moved: false, pan: false, screen: id, origin: offsets[id] ?? { x: 0, y: 0 }, group: alone ? undefined : groupBase(), dup: event.altKey ? canDup : undefined, canDup, ...(entered ? { entered } : {}) };
  };
  // What a screen, a piece or a text does with the pointer (the same for each, so a text drawn by `TextBox` is handled as any other layer is).
  const screenMove = (event: React.PointerEvent, id: string) => {
    // Screens sliding under a pointer that hasn't moved say it moved: while the canvas is being scrolled that isn't looked at.
    if (performance.now() - wheeledAt.current < 150) return;
    const deep = event.metaKey || event.ctrlKey;
    // What is in a frame is pointed at directly, as in Figma; the frame is what its bare background is.
    setHoverShape(null);
    setHoverLayer((now) => { const next = isLayer(id, event.metaKey || event.ctrlKey) && !event.buttons ? id : null; return now === next ? now : next; });
    if (selecting && !placing) point(event.buttons ? null : { x: event.clientX, y: event.clientY }, deep);
  };
  const screenLeave = (id: string) => {
    setHoverShape(null);
    setHoverLayer((now) => (now === id ? null : now));
    if (selecting && !placing) point(null);
  };
  const screenUp = (event: React.PointerEvent, id: string) => {
    if (drag.current?.moved || drag.current?.spaced) return;
    event.stopPropagation();
    // A tap is over: left recorded as a drag begun (this keeps the release from the canvas, which would clear it), the next movement over the canvas would carry the screen along.
    const entered = !!drag.current?.entered;
    drag.current = null;
    // Selected on the press already (see `grab`): this release only counts towards a double tap, which goes into what it holds.
    if (entered) {
      lastTap.current = { id, at: performance.now() };
      return;
    }
    if (event.shiftKey) return event.metaKey || event.ctrlKey ? void addElement(event.clientX, event.clientY, id) : toggleSelected(id);
    setShape(null);
    setSelected(id);
    // A flow's screen is selected as a whole: no part of it is picked to be changed (a share page's reader still inspects it).
    if (isFlowScreen(id) && !viewOnly) return;
    // Writing copy: a tap chooses the words under it (and a tap on a bare place lets go), and nothing of the design is picked.
    if (writeOn) return void writeAt(event.clientX, event.clientY);
    // The first tap selects the part under it as well; a second on the same screen, soon after (a double-click, a
    // double-tap: there is no double-click event on every touch screen), goes a level into what is selected, and types over its words when it can't.
    const now = performance.now();
    if (lastTap.current?.id === id && now - lastTap.current.at < DOUBLE_TAP_MS) {
      lastTap.current = null;
      if (isComponentPiece(id)) void type(event.clientX, event.clientY);
      else if (isMaster(pieceByKey(id)) && enteredNow.current !== id) void enterFork(id);
      else void pickHolding(id, pick(event.clientX, event.clientY, event.metaKey || event.ctrlKey, true));
    } else {
      lastTap.current = { id, at: now };
      // A component's original is its frame, as in Figma: the first tap picks that (its padding, layout and size are there), and a second goes into what it holds.
      if (isMaster(pieceByKey(id)) && enteredNow.current !== id && !(event.metaKey || event.ctrlKey)) void enterFork(id);
      else void pickHolding(id, pick(event.clientX, event.clientY, event.metaKey || event.ctrlKey));
      void inspectAt(event.clientX, event.clientY);
    }
  };
  const screenDouble = (event: React.MouseEvent, id: string) => {
    if (pieceByKey(id)?.kind === "text" && !viewOnly) setWriting(id);
    // A component's words are typed over on the browser's own double-click, which keeps to the speed set in the system; the quicker two taps above are for touch.
    else if (isComponentPiece(id) && !viewOnly) void type(event.clientX, event.clientY);
  };
  // The same functions for every text, whatever the render (see `TextBox`): what they call is the latest of each.
  const textActs = useRef<Omit<TextHandlers, "element"> | null>(null);
  useEffect(() => {
    textActs.current = { down: grab, menu: (event, id) => openMenu(event, { copy: id }), move: screenMove, leave: screenLeave, up: screenUp, edit: screenDouble, fit: applyFixed, measure: measureDirect };
  });
  const textHandlers = useMemo<TextHandlers>(
    () => ({
      down: (event, id) => textActs.current?.down(event, id),
      menu: (event, id) => textActs.current?.menu(event, id),
      move: (event, id) => textActs.current?.move(event, id),
      leave: (id) => textActs.current?.leave(id),
      up: (event, id) => textActs.current?.up(event, id),
      edit: (event, id) => textActs.current?.edit(event, id),
      fit: (id) => textActs.current?.fit(id),
      measure: (id, width, height) => textActs.current?.measure(id, width, height),
      element: (id, element) => (element ? textEls.current.set(id, element) : textEls.current.delete(id)),
    }),
    [],
  );
  const toScreen = (x: number, y: number) => ({ x: view.x + x * view.scale, y: view.y + y * view.scale });

  // One arrow for each tap, from a screen's copies to the next screen's: out of the last copy and into the first when it
  // leads on to a later column, and between the first copies otherwise.
  const [first, final] = [devices[0], devices[devices.length - 1]];
  // The prototype's own taps, and the states of a recorded flow, each after the one before it.
  const links = [
    ...flow.edges.map((edge) => ({ from: copyKey(first.id, edge.from), to: copyKey(first.id, edge.to), end: copyKey(final.id, edge.from), label: edge.label, ids: [edge.from, edge.to] })),
    ...pieces.flatMap((piece) => {
      const follows = piece.state?.follows;
      return follows ? [{ from: copyKey("stage", follows.id), to: copyKey("stage", piece.id), end: copyKey("stage", follows.id), label: follows.label, ids: [] as string[] }] : [];
    }),
  ];
  const arrowsNow = () => links.flatMap((edge, i) => {
    const [fromId, toId] = [edge.from, edge.to];
    if (!placed.has(fromId) || !placed.has(toId)) return [];
    const node = { width: first.width * SCREEN_SCALE };
    const from = at(fromId);
    const to = at(toId);
    const tallFrom = heightOf(fromId);
    const tallTo = heightOf(toId);
    const end = edge.end;
    let path: string;
    let mid: { x: number; y: number };
    let room: number;
    if (to.x > from.x) {
      // On to a later column: out of the right edge, into the left.
      const a = toScreen(at(end).x + widthOf(end), at(end).y + heightOf(end) / 2);
      const b = toScreen(to.x, to.y + tallTo / 2);
      const reach = Math.max(24, Math.abs(b.x - a.x) / 2);
      path = `M${a.x},${a.y} C${a.x + reach},${a.y} ${b.x - reach},${b.y} ${b.x},${b.y}`;
      mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      room = Math.abs(b.x - a.x);
    } else if (to.y > from.y) {
      // Down the column: out of the bottom, into the top.
      const a = toScreen(from.x + node.width / 2, from.y + tallFrom);
      const b = toScreen(to.x + node.width / 2, to.y);
      const reach = Math.max(30, Math.abs(b.y - a.y) / 2);
      path = `M${a.x},${a.y} C${a.x},${a.y + reach} ${b.x},${b.y - reach} ${b.x},${b.y}`;
      mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      room = Math.abs(b.y - a.y);
    } else {
      // Back to something earlier: round underneath.
      const a = toScreen(from.x + node.width / 2, from.y + tallFrom);
      const b = toScreen(to.x + node.width / 2, to.y + tallTo);
      const reach = 60 + 30 * view.scale;
      path = `M${a.x},${a.y} C${a.x},${a.y + reach} ${b.x},${b.y + reach} ${b.x},${b.y}`;
      mid = { x: (a.x + b.x) / 2, y: Math.max(a.y, b.y) + reach * 0.75 };
      room = Infinity;
    }
    const active = !!selected && (edge.ids.includes(screenOfCopy(selected)) || selected === fromId || selected === toId);
    // A label needs room to sit in: it shows when the gap is wide enough, or when the arrow is selected.
    return [{ key: `${fromId}-${toId}-${i}`, path, mid, label: active || room >= 80 ? edge.label : undefined, active }];
  });

  // A placed component is the size it turns out to be: set from what was measured (here, by looking into its page, or told by the stage's own message).
  const settlePiece = (id: string, width: number, height: number) =>
    id.includes("~")
      ? setIsoHeights((was) => (was[id] === height ? was : { ...was, [id]: height }))
      : setPieces((was) => was.map((piece) => (copyKey("stage", piece.id) === id && (piece.width !== width || piece.height !== height) ? { ...piece, width, height } : piece)));
  const settleNow = useRef(settlePiece);
  useEffect(() => {
    settleNow.current = settlePiece;
  });
  // The stage runs on its dev server's own address, which this page can't look into, so it says how big its component is (`studio:stage-size`, see the stage's page).
  useEffect(() => {
    const heard = (event: MessageEvent) => {
      const data = event.data as { type?: string; width?: unknown; height?: unknown } | null;
      if (data?.type !== "studio:stage-size" || typeof data.width !== "number" || typeof data.height !== "number" || !(data.width > 0) || !(data.height > 0)) return;
      for (const [id, frame] of frames.current) {
        if (!isPiece(id) || frame.contentWindow !== event.source) continue;
        // A page that has loaded again has lost the size it was given: it says its size as it comes up, and is given it back (it takes the same size twice as once).
        const given = pieceByKey(id);
        if (given && !given.kind && (given.fixedWidth || given.fixedHeight)) frame.contentWindow?.postMessage({ type: "studio:stage-fit", width: given.fixedWidth ?? 0, height: given.fixedHeight ?? 0 }, "*");
        return void settleNow.current(id, Math.min(Math.ceil(data.width), 4000), Math.min(Math.ceil(data.height), 4000));
      }
    };
    window.addEventListener("message", heard);
    return () => window.removeEventListener("message", heard);
  }, []);
  // A placed component takes the size it turns out to be once its page has loaded: the stage draws it at its own size (`[data-stage]`).
  const measurePiece = (id: string) => {
    // Its page, or (a component made on the canvas, drawn from its file) its copy, which is drawn at the canvas's zoom: sizes are taken back to its own pixels.
    const stage = (frames.current.get(id)?.contentDocument ?? copyPages.current.get(id)?.scope)?.querySelector<HTMLElement>("[data-stage]");
    const rect = stage?.getBoundingClientRect();
    if (!stage || !rect) return;
    const by = stage.offsetWidth ? rect.width / stage.offsetWidth : 1;
    // What is inside counts too: a fixed or absolute element (a site header) takes no room in the stage, but is as big as it is where it sits. A component made on
    // the canvas is only as big as what is in it: its stage is a block as wide as it was, and would keep it from ever getting narrower.
    let [right, bottom] = stage.hasAttribute("data-studio-page") ? [rect.left, rect.top] : [rect.right, rect.bottom];
    // Its frame is its box (what the frame clips doesn't make it bigger, as in Figma).
    const frame = stage.hasAttribute("data-studio-page") ? stage.firstElementChild : null;
    for (const inner of frame ? [frame] : stage.querySelectorAll("*")) {
      const box = inner.getBoundingClientRect();
      if (box.width && box.height) [right, bottom] = [Math.max(right, box.right), Math.max(bottom, box.bottom)];
    }
    const [wide, tall] = [Math.min((right - rect.left) / (by || 1), 4000), Math.min((bottom - rect.top) / (by || 1), 4000)];
    if (!wide || !tall) return;
    settlePiece(id, Math.ceil(wide), Math.ceil(tall));
  };
  // A component dragged out of the panel is let go of on the canvas: it becomes a screen there, centred on the pointer, and is kept.
  const dropping = (event: React.DragEvent) => event.dataTransfer.types.includes(COMPONENT_DRAG_TYPE) || (!viewOnly && event.dataTransfer.types.includes("Files"));
  const drop = (event: React.DragEvent) => {
    if (!dropping(event) || !box.current) return;
    event.preventDefault();
    // A picture from disk dropped on the canvas is put down where it lands.
    const picture = [...event.dataTransfer.files].find((one) => one.type.startsWith("image/"));
    if (picture) return void addImage(picture, { x: event.clientX, y: event.clientY });
    let item: { id?: string; label?: string; width?: number; height?: number; fork?: string };
    try {
      item = JSON.parse(event.dataTransfer.getData(COMPONENT_DRAG_TYPE));
    } catch {
      return;
    }
    if (!item.id) return;
    const rect = box.current.getBoundingClientRect();
    const now = camera.target;
    const world = { x: (event.clientX - rect.left - now.x) / now.scale, y: (event.clientY - rect.top - now.y) / now.scale };
    const piece: Piece = { id: `piece-${Math.random().toString(36).slice(2, 8)}`, parent: frameAt(world.x, world.y), story: item.id, label: item.label ?? "Component", component: item.fork ?? item.label, ...(item.fork ? { fork: item.fork, instance: true } : {}), props: {}, // A component with no picture has no size on record: it starts desktop-wide (a section or a header needs the room) and takes its own size once drawn.
      width: item.width ? Math.max(Math.round(item.width), 80) : 1024, height: item.height ? Math.max(Math.round(item.height), 48) : 200 };
    piece.dropped = { width: piece.width, height: piece.height };
    const id = copyKey("stage", piece.id);
    setOffsets((was) => ({ ...was, [id]: { x: whole(world.x - (piece.width * SCREEN_SCALE) / 2), y: whole(world.y - (piece.height * SCREEN_SCALE) / 2 - LABEL_HEIGHT) } }));
    setPieces((was) => [...was, piece]);
    setSelected(id);
  };
  const realBox = (key: string) => ({ id: key, x: at(key).x / SCREEN_SCALE, y: at(key).y / SCREEN_SCALE, width: widthOf(key) / SCREEN_SCALE, height: heightOf(key) / SCREEN_SCALE });
  const { notify } = useStudioActions();
  // Words that hug are measured again when fonts finish loading, so a width taken in the fallback face (narrower) is not kept.
  const refitNow = useRef(refitHugs);
  useEffect(() => {
    refitNow.current = refitHugs;
  });
  useEffect(() => {
    const again = () => requestAnimationFrame(() => refitNow.current());
    document.fonts.addEventListener("loadingdone", again);
    void document.fonts.ready.then(again);
    return () => document.fonts.removeEventListener("loadingdone", again);
  }, []);
  // The trace (see `canvas-trace.ts`): ⌥⇧T starts it and ⌥⇧T again stops it and copies what changed on the canvas in between, what was selected and which keys were pressed.
  useEffect(() => {
    traceState({ frames: shapes, pieces, offsets });
  }, [shapes, pieces, offsets]);
  useEffect(() => {
    trace("selection", { layer: selected, frame: shape, many: bunch.copies.length + bunch.frames.length });
  }, [selected, shape, bunch]);
  const traceNow = useRef({ shapes, pieces, offsets });
  useEffect(() => {
    traceNow.current = { shapes, pieces, offsets };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.altKey && event.shiftKey && event.code === "KeyT") {
        event.preventDefault();
        const now = { frames: traceNow.current.shapes, pieces: traceNow.current.pieces, offsets: traceNow.current.offsets };
        if (!tracing()) {
          traceStart(now);
          notify("Tracing: press ⌥⇧T again to stop and copy");
        } else {
          navigator.clipboard.writeText(traceStop(now)).then(() => notify("Trace copied"), () => notify("The trace could not be copied", true));
        }
        return;
      }
      if (["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || target?.isContentEditable) return;
      if (event.key.length > 1 || event.metaKey || event.ctrlKey || event.altKey) trace("key", { key: event.key, shift: event.shiftKey, alt: event.altKey, meta: event.metaKey || event.ctrlKey });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [notify]);
  // The main frame as a variant of its own, in code: ⌥-pressing its name, or copying it and pasting (see `makeVariant`). A variant's name is its layer's, so a rename goes to it.
  const duplicateFrame = async (screenId: string) => {
    const error = await frameVariants?.onDuplicate(screenId);
    if (error) notify(error, true);
  };
  const renameFrame = async (screenId: string, name: string) => {
    const error = await frameVariants?.onRename(screenId, name);
    if (error) notify(error, true);
  };
  const frameName = (id: string, screen: { id: string; pending?: boolean }) => !viewOnly && !isPiece(id) && !!frameVariants && !!setups && screen.id !== "original" && !screen.pending;
  const copiedFrame = useRef<string | null>(null);
  const frameKeys = useRef<(event: KeyboardEvent) => void>(() => {});
  useEffect(() => {
    frameKeys.current = (event) => {
      if (!frameVariants || viewOnly || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || box.current?.closest("[inert]")) return;
      const screen = selected && !isPiece(selected) ? copyOf.get(selected)?.screen : undefined;
      if (event.code === "KeyC") copiedFrame.current = screen && !screen.pending ? screen.id : null;
      else if (event.code === "KeyV" && copiedFrame.current) {
        // The pasted frame is the one copied, which is not what the other paste (of pieces) holds.
        event.preventDefault();
        event.stopImmediatePropagation();
        void duplicateFrame(copiedFrame.current);
      }
    };
  });
  useEffect(() => {
    const on = (event: KeyboardEvent) => frameKeys.current(event);
    window.addEventListener("keydown", on, true);
    return () => window.removeEventListener("keydown", on, true);
  }, []);
  // A link copied for an engineer's agent: made while the tap is still the tap (Safari only lets a page write the clipboard straight from one), so the clipboard is handed a promise of it.
  // The menu stays in view: where it was opened unless that would take it past an edge of what can be seen of the canvas (the window, and the part of it the canvas has), and as tall as the
  // room there is, scrolling when its sections are taller. Placed after it is drawn, and again as its size changes (what is picked arrives a moment later and adds to it).
  const menuBox = useRef<HTMLDivElement>(null);
  const nearNotes = useRef<string[]>([]);
  // A frame with a layout keeps what is in it laid out: in the order it sits in, spaced and lined up as the layout says, and the
  // frame as big as that. Not while something is being dragged (it follows the pointer), and again when it is let go.
  // What is being dragged (its keys, a frame's as `frame:<id>`): the layouts leave it out and make room for it where it is over, the rest of what is in them gliding aside.
  const holdLayout = useRef<ReadonlySet<string> | null>(null);
  // For drawing, what is held still: what is dragged and everything in it (frames by id, the rest by key). Everything else glides. Let go of, nothing is held
  // for a moment, so what was dragged glides into its place too.
  const [reflowing, setReflowing] = useState<ReadonlySet<string> | null>(null);
  const reflowEnd = useRef(0);
  const hold = (ids: ReadonlySet<string> | null) => {
    holdLayout.current = ids;
    window.clearTimeout(reflowEnd.current);
    const still = new Set<string>();
    for (const id of ids ?? []) {
      if (!id.startsWith("frame:")) {
        still.add(id);
        continue;
      }
      for (const frame of [id.slice(6), ...framesIn(id.slice(6))]) {
        still.add(frame);
        for (const key of childrenOf(frame)) still.add(key);
      }
    }
    setReflowing(still);
    if (!ids) reflowEnd.current = window.setTimeout(() => setReflowing(null), 400);
  };
  const glides = (id: string) => !!reflowing && !reflowing.has(id);
  // Each pinned layer's distances to its frame's edges, and the frame as it was when they were read; what it was last sent to, until it gets there.
  const pinMemo = useRef(new Map<string, { parent: { x: number; y: number; width: number; height: number }; left: number; right: number; top: number; bottom: number; cx: number; cy: number; sent?: { x: number; y: number; width: number; height: number; at: number } }>());
  const { frameMode, setSettle } = useFrameLayout({ at, byId, childrenOf, copyOf, fitComponent, fitText, framesByParent, framesIn, heightOf, holdLayout, offsets, pieceByKey, pieces, pinMemo, realBox, setOffsets, setPieces, setShapes, shapes, widthOf });
  const pageFor = (id: string) => {
    const frame = frames.current.get(id);
    return copyPages.current.get(id) ?? (frame ? pageOf(frame) : isDrawn(id) ? NO_PAGE : null);
  };
  const { hoverRow, layerRows, rowBox, selectLayer, setFolded, setUnfolded, trees } = useLayerRows({ basePiece, bunch, copyOf, devices, echo, frames, framesByParent, hoverLayer, isComponentPiece, isoPieces, isolated, kept, letGoInspect, pageFor, pagesSeen, picked, picking, pickingNow, pieceByKey, pieces, selected, setBunch, setEchoes, setHoverLayer, setHoverShape, setPickedOn, setSelected, setShape, shape, shapes, toggleSelected });

  // A text or an image put on the canvas: a piece like a component, drawn by public/canvas-layer.html. In a frame when it is put in one.
  const putDown = (piece: Piece, world: { x: number; y: number }, centred: boolean) => {
    const id = copyKey("stage", piece.id);
    setOffsets((was) => ({ ...was, [id]: { x: centred ? world.x - (piece.width * SCREEN_SCALE) / 2 : world.x, y: (centred ? world.y - (piece.height * SCREEN_SCALE) / 2 : world.y) - LABEL_HEIGHT } }));
    setPieces((was) => [...was, { ...piece, parent: frameAt(world.x, world.y) }]);
    setSelected(id);
    return id;
  };
  const worldAt = (clientX: number, clientY: number) => {
    const rect = box.current!.getBoundingClientRect();
    const now = camera.target;
    return { x: (clientX - rect.left - now.x) / now.scale, y: (clientY - rect.top - now.y) / now.scale };
  };
  const newId = () => `piece-${Math.random().toString(36).slice(2, 8)}`;
  // Make component: what is drawn in the frame is written into the project as a component of its own (JSX and the team's classes, see `frame-code.ts`), and the component,
  // drawn from that code, takes the drawing's place, as a component made in Figma does. From then on it is code: what the panel changes on it, and what Claude does to it, is written there.
  // What is on the canvas now, for what is done after waiting on the helper: the frame may have been changed while its code was written.
  const canvasNow = useRef({ shapes, pieces });
  useEffect(() => {
    canvasNow.current = { shapes, pieces };
  });
  const makeComponent = async (frame: CanvasFrame) => {
    if (!editComponent || editComponent.busy) return;
    const colours = cloud?.slug ? await designColours(cloud.slug) : [];
    const boxOf = (piece: Piece) => {
      const key = copyKey("stage", piece.id);
      return copyOf.has(key) ? { ...at(key), width: widthOf(key), height: heightOf(key) } : undefined;
    };
    const markup = frameMarkup(frame, { frames: shapes, pieces, boxOf, scale: SCREEN_SCALE, ctx: { colours } });
    // The frame pulses where it is while its code is written, as an element pulled out of a screen does.
    const rect = box.current!.getBoundingClientRect();
    const now = camera.target;
    setPulling({ x: rect.left + now.x + frame.x * now.scale, y: rect.top + now.y + frame.y * now.scale, width: frame.width * now.scale, height: frame.height * now.scale, grip: { x: 0.5, y: 0.5 }, busy: true });
    const made = await editComponent.extract({ markup, name: frame.name });
    setPulling(null);
    if (!made) return;
    // The frame as it is now (gone if it was deleted while its code was written: nothing is replaced then).
    const current = canvasNow.current.shapes.find((one) => one.id === frame.id);
    if (!current) return;
    const [width, height] = [Math.round(current.width / SCREEN_SCALE), Math.round(current.height / SCREEN_SCALE)];
    // Where it sits in its frame carries over: out of the flow (absolute), pinned, hugging or fixed. Fill is not carried: a component's size is its code's.
    const sizing = current.sizing ? Object.fromEntries(Object.entries(current.sizing).filter(([, mode]) => mode !== "fill")) : undefined;
    // Not into another component's set (only its own variants are in one): beside it, in what holds the set.
    const inSet = shapes.find((one) => one.id === frame.parent && one.set);
    const home = inSet ? inSet.parent : frame.parent;
    const piece: Piece = { id: newId(), story: made.id, label: made.label, component: made.label, fork: made.label, made: true, props: {}, width, height, dropped: { width, height }, ...(home ? { parent: home } : {}), ...(current.absolute ? { absolute: true } : {}), ...(current.pin ? { pin: current.pin } : {}), ...(sizing && Object.keys(sizing).length ? { sizing } : {}) };
    // What was in the frame is in the code now: the frame goes, and everything in it, however deep.
    const gone = new Set([frame.id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const one of canvasNow.current.shapes) if (one.parent && gone.has(one.parent) && !gone.has(one.id)) grew = !!gone.add(one.id);
    }
    // Its pieces go with it, and so do the places they were put.
    const goneKeys = new Set(canvasNow.current.pieces.filter((one) => one.parent && gone.has(one.parent)).map((one) => copyKey("stage", one.id)));
    const key = copyKey("stage", piece.id);
    setShapes((was) => was.filter((one) => !gone.has(one.id)));
    setPieces((was) => [...was.filter((one) => !one.parent || !gone.has(one.parent)), piece]);
    setOffsets((was) => ({ ...Object.fromEntries(Object.entries(was).filter(([one]) => !goneKeys.has(one))), [key]: { x: current.x, y: current.y - LABEL_HEIGHT } }));
    setShape(null);
    setSelected(key);
  };
  // Whether a piece is drawn from a component made on the canvas (its stage says whose it is; a fork of a production component's doesn't).
  const madeHere = (key: string) => !!copyPages.current.get(key)?.scope?.querySelector("[data-stage][data-studio-page]");
  // Add variant: the component gains one in its code (a `variant` prop, as production's Button has), starting as its default looks, and that variant is drawn
  // beside its other drawings, where it is changed as the component is: what is changed on it is written into that variant's classes alone.
  // A component's drawings (its original and each variant), its set when it has variants, and which variant a drawing is.
  const drawingsOf = (story: string, all = pieces) => all.filter((one) => one.story === story && one.fork && !one.instance && !one.kind);
  const setOf = (story: string) => shapes.find((one) => one.set === story);
  const variantOf = (piece: Piece) => String(piece.props.variant ?? "default");
  // Its drawings, in the order its variants are written, are the set's: each named for its variant, as Figma names them (`variant=default`).
  const SET_LAYOUT: Layout = { direction: "row", gap: 16, align: "start", padding: 16 };
  // Variants drawn as the code has them: the set is made when there are two or more, each variant has a drawing in it, and one the code no longer has goes.
  // `values` are the variants the code says it has (its `variant` prop's options, in order); `from` is the drawing the set is made round when it is first made.
  const drawSet = (story: string, values: string[], from: Piece) => {
    if (values.length < 2) return;
    // One set per component, by its id: made once however many times this runs before the canvas has it (the code changing and Add variant both ask).
    const existing = setOf(story);
    const setId = existing?.id ?? `set-${story}`;
    if (!existing) {
      const key = copyKey("stage", from.id);
      const spot = at(key);
      const pad = SET_LAYOUT.padding * SCREEN_SCALE;
      const frame: CanvasFrame = { id: setId, parent: from.parent, name: from.component ?? from.label, x: spot.x - pad, y: spot.y - pad, width: widthOf(key) + 2 * pad, height: heightOf(key) + 2 * pad, fill: "transparent", layout: SET_LAYOUT, set: story };
      setShapes((was) => (was.some((one) => one.set === story) ? was : [...was, frame]));
    }
    setPieces((was) => {
      const mine = drawingsOf(story, was);
      const drawn = new Set(mine.map(variantOf));
      const base = mine.find((one) => variantOf(one) === "default") ?? from;
      const added = values.filter((value) => !drawn.has(value)).map((value): Piece => ({ ...base, id: newId(), parent: setId, props: { ...base.props, ...(value === "default" ? {} : { variant: value }) }, label: `variant=${value}` }));
      const kept = was.filter((one) => !(one.story === story && one.fork && !one.instance && !one.kind && !values.includes(variantOf(one))));
      const placed = kept.map((one) => (one.story === story && one.fork && !one.instance && !one.kind ? { ...one, parent: setId, label: `variant=${variantOf(one)}` } : one));
      // In the order the code has them, so the set's auto layout lays them out that way.
      const order = (piece: Piece) => (piece.story === story && piece.fork && !piece.instance && !piece.kind ? values.indexOf(variantOf(piece)) : -1);
      const rest = placed.filter((one) => order(one) < 0);
      const ours = [...placed.filter((one) => order(one) >= 0), ...added].sort((a, b) => order(a) - order(b));
      return [...rest, ...ours];
    });
  };
  // The variants the code says a component has, read from a drawing of it (its stage carries its props' kinds and options, see render-fork.mjs).
  const specOf = (key: string): { name: string; value?: unknown; options?: string[] }[] => {
    const raw = copyPages.current.get(key)?.scope?.querySelector("[data-stage][data-studio-spec]")?.getAttribute("data-studio-spec");
    try {
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  };
  const variantsInCode = (key: string): string[] | null => specOf(key).find((one) => one.name === "variant")?.options ?? null;
  // Add variant (the Variant property, then each value after it): written into the component's code (a `variant` prop, as production's Button has, the new one
  // starting as the default looks), and drawn in its set beside the others, where what is changed on it is written into that variant's classes alone.
  const makeVariant = async (key: string) => {
    const master = pieceByKey(key);
    if (!master?.fork || master.instance || !master.story || !cloud?.slug) return;
    const story = master.story;
    const names = new Set(drawingsOf(story).map(variantOf));
    let count = 2;
    while (names.has(`variant${count}`)) count++;
    const name = `variant${count}`;
    const made = await addVariant(cloud.slug, story, name);
    if ("error" in made) return picking?.onRefuse?.(made.error);
    drawSet(story, made.variants, master);
  };
  // Deleting a component's set deletes the component, as in Figma: asked first, then its folder goes to the Trash and its drawings and instances from the canvas.
  const [deletingSet, setDeletingSet] = useState<CanvasFrame | null>(null);
  // The prototype's colours, defined on the canvas as variables so a layer drawn on it names a token and follows it (see `tokenVariables`).
  const [colourVars, setColourVars] = useState<Record<string, string>>({});
  useEffect(() => {
    let stale = false;
    if (cloud?.slug) void designColours(cloud.slug).then((tokens) => !stale && setColourVars(tokenVariables(tokens)));
    return () => {
      stale = true;
    };
  }, [cloud?.slug]);
  const deleteComponent = async (frame: CanvasFrame) => {
    if (!frame.set || !cloud?.slug) return "This canvas isn't a project's, so there's nothing to delete.";
    const done = await deleteMade(cloud.slug, frame.set);
    if ("error" in done) return done.error;
    setPieces((was) => was.filter((one) => one.story !== frame.set));
    setShapes((was) => was.filter((one) => one.id !== frame.id));
    setShape(null);
    setSelected(null);
    return null;
  };
  // The component selected (its set, its original or one of its variants, or its top element picked in one): its properties, first in the panel.
  const [addingVariant, setAddingVariant] = useState(false);
  const componentProps = (() => {
    const set = shape ? shapes.find((one) => one.id === shape && one.set) : undefined;
    if (viewOnly) {
      // For an engineer: the set is the component, one thing in code (its variants are a prop), so it has the link for an agent, which hands over the whole file. The link
      // points at the component's top element, found in any one of its drawings.
      const first = set?.set ? drawingsOf(set.set)[0] : undefined;
      const loc = first ? copyPages.current.get(copyKey("stage", first.id))?.partNow?.("[data-stage] > :first-child")?.loc : undefined;
      return loc && agentLink ? (
        <div className="border-b border-divider px-4 py-3">
          <AgentLink loc={loc} make={(at) => agentLink(at)} />
        </div>
      ) : null;
    }
    const piece = selected ? pieceByKey(selected) : undefined;
    const drawing = set?.set ? drawingsOf(set.set)[0] : piece?.fork && piece.made && !piece.instance && !piece.kind ? piece : undefined;
    if (!drawing) return null;
    const values = setOf(drawing.story) ? drawingsOf(drawing.story).map(variantOf) : null;
    // Its text props, as its code has them (plain words with a default, which aren't the variant); and the words of a text layer picked in it that aren't one yet.
    const texts = specOf(copyKey("stage", drawing.id)).flatMap((one) => (typeof one.value === "string" && !one.options ? [{ name: one.name, words: one.value }] : []));
    const inside = picked ? pieceByKey(picked.copyId) : undefined;
    const part = inside && inside.story === drawing.story && !inside.instance ? picked?.part : undefined;
    const words = part?.text?.replace(/\s+/g, " ").trim() ?? "";
    const wordsPicked = part?.loc && words && !texts.some((one) => one.words.replace(/\s+/g, " ").trim() === words) ? words : null;
    return (
      <ComponentProperties
        values={values}
        texts={texts}
        wordsPicked={wordsPicked}
        busy={addingVariant}
        onAddVariant={() => {
          setAddingVariant(true);
          void makeVariant(copyKey("stage", drawing.id)).finally(() => setAddingVariant(false));
        }}
        onAddText={() => {
          if (!part?.loc || !cloud?.slug) return;
          setAddingVariant(true);
          // Written into its code as a prop with those words as its default; the drawing is read again from the file, and the layer shows the prop's words.
          void exposeWords(cloud.slug, drawing.story, part.loc, part.text ?? "")
            .then((made) => ("error" in made ? picking?.onRefuse?.(made.error) : undefined))
            .finally(() => setAddingVariant(false));
        }}
      />
    );
  })();
  // Using a screen where it stands records what is pressed in it (only by a person: the replay of a state presses too, and isn't recorded), so what it ends up
  // showing (a modal, a menu, an open accordion) can be kept as a screen of its own. A page on another address can't be reached from here, and isn't recorded.
  // The kept states whose steps didn't all play the last time they were drawn: the page has changed since, and the state can't be reached as it was.
  const [unreached, setUnreached] = useState<ReadonlySet<string>>(() => new Set());
  // ⌘I is the play and stop square by a screen's name, from the keyboard: it starts using the screen selected (or the one an element is picked in), and stops the one being used.
  const toggleUsing = useRef<() => boolean>(() => false);
  useEffect(() => {
    toggleUsing.current = () => {
      if (usingId) {
        setUsing(null);
        return true;
      }
      const id = picked?.copyId ?? selected;
      const piece = id ? pieceByKey(id) : undefined;
      // Screens, forks and kept states run; a text, an image or a plain component has nothing to press.
      if (!id || !copyOf.has(id) || interact || placing || (piece && piece.kind !== "state" && !piece.fork)) return false;
      setSelected(id);
      setUsing(id);
      return true;
    };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.code !== "KeyI" || !(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || event.repeat) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || box.current?.closest("[inert]")) return;
      if (toggleUsing.current()) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  // The prototype's own controls, apart from the one its screens are variants of, for the screen being used. They are told to the live page as the studio does for the
  // prototype's frame (`studio:controls`), once it says it is there and at every change; what it is sent is all of them at once, with that screen's own variant, since the
  // page puts back what it is not told.
  const usingScreen = usingId && !isPiece(usingId) ? copyOf.get(usingId)?.screen : undefined;
  const variantId = setups ? variantControl(prototypeControls?.controls ?? null)?.id : undefined;
  const adjustable = usingScreen && prototypeControls ? { ...prototypeControls.controls, controls: prototypeControls.controls.controls.filter((control) => control.id !== variantId) } : null;
  const adjustableOn = !!adjustable?.controls.length;
  const toldParams = (() => {
    if (!adjustable || !prototypeControls) return null;
    const params = controlParams(prototypeControls.controls, prototypeControls.values);
    const own = variantControl(prototypeControls.controls);
    if (variantId && own) delete params[own.param ?? own.id];
    return JSON.stringify({ ...params, ...usingScreen?.params });
  })();
  // The same controls, in the preview of a screen (Play): all of them, the one the screens are variants of too. A screen's own parameters hold unless a control is moved off its default.
  const previewControls = interact && prototypeControls?.controls.controls.length && (!isPiece(interact.id) || pieceByKey(interact.id)?.kind === "state") ? prototypeControls : null;
  const previewScreen = interact ? copyOf.get(interact.id)?.screen : undefined;
  const previewParams = previewControls && previewScreen ? JSON.stringify({ ...previewScreen.params, ...controlParams(previewControls.controls, previewControls.values) }) : null;
  const previewFrame = useRef<HTMLIFrameElement | null>(null);
  const { bringIntoView, copyToCanvas, deleteFlow, deviceOfFlow, keepState, optionsOpen, placeFlow, playFlow, previewOptions, recordedCount, setOptionsOpen, setPreviewOptions } = useFlows({ at, base, box, camera, copies, copyOf, device, devices, dock, flow, frames, heightOf, interact, isFlow, loadedId, moveBy, newId, notify, offsets, openInteract, pageHeight, pageHeights, pieceByKey, pieces, placed, previewFrame, previewParams, prototypeControls, putDown, revealed, setOffsets, setPieces, setRenaming, setSelected, setShapes, setUsing, shapes, toldParams, usingId, viewOnly, widthOf });
  // Dev view lists the flows made on the canvas above the layers: the first screen of each, its name and when it was saved. Opening one goes to it.
  const flowRows = dev
    ? shapes.flatMap((section) => {
        const first = section.section ? pieces.find((piece) => piece.parent === section.id && piece.kind === "state" && piece.state) : undefined;
        return first?.state ? [{ id: section.id, name: section.name, edited: section.edited, src: withParams(onVersion(first.state.url, base), first.state.params) }] : [];
      })
    : [];
  // A pushed version (not the working copy, `v0-0`) holds its own components, and draws each from its own build; the working copy's come from its folder and its dev server.
  const pushedAt = /^\/p\/[^/]+\/[^/]+/.exec(base)?.[0];
  const pushedBase = pushedAt && !pushedAt.endsWith("/v0-0") ? pushedAt : undefined;
  const componentRows = useComponents(cloud?.slug, dev, pushedBase);
  const openFlow = (id: string) => {
    const section = shapes.find((one) => one.id === id);
    if (!section || !size) return;
    // The flow's container is selected, as its row in the layers would: what holds it is what is shown as chosen.
    void selectLayer({ id, kind: "frame" } as Parameters<typeof selectLayer>[0], false);
    // The view goes to it: zoomed so the whole flow fills what the panels leave clear, with a little room round it, and centred there.
    const space = clear(size);
    const scale = Math.min(MAX_ZOOM, space.width / (section.width * 1.1), space.height / (section.height * 1.1));
    touch(true);
    camera.set({ scale, x: centreX(size) - (section.x + section.width / 2) * scale, y: INSET.top + space.height / 2 - (section.y + section.height / 2) * scale }, { glide: true });
  };
  // A flow on the canvas as the viewer opens it: its states left to right, each with what was pressed to come to it.
  const flowOf = (section: CanvasFrame): RecordedFlow => {
    const states = pieces.filter((piece) => piece.parent === section.id && piece.kind === "state" && piece.state).sort((a, b) => at(copyKey("stage", a.id)).x - at(copyKey("stage", b.id)).x);
    return {
      id: section.id,
      name: section.name,
      screens: states.map((piece) => ({
        id: piece.id,
        label: piece.label,
        note: piece.story,
        url: onVersion(piece.state!.url, base),
        params: piece.state!.params,
        height: piece.height,
        steps: piece.state!.steps,
        via: piece.state!.via ? { ...piece.state!.via, from: piece.state!.follows?.id ?? null } : null,
      })),
    };
  };
  const addText = (clientX: number, clientY: number) => {
    const id = putDown({ id: newId(), kind: "text", story: "", label: "Text", props: { text: "Text" }, width: 120, height: 32 }, worldAt(clientX, clientY), false);
    setTexting(false);
    setWriting(id);
  };
  // What was typed is kept; a text with nothing left in it goes. It is drawn again at the width it needs, not the one it had.
  const keepText = (id: string, text: string, fit?: { width: number; height: number }) => {
    setWriting(null);
    if (!text.trim()) {
      setPieces((was) => was.filter((piece) => copyKey("stage", piece.id) !== id));
      setSelected((now) => (now === id ? null : now));
    } else setPieces((was) => was.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, props: { ...piece.props, text }, ...(fit ? { width: piece.props.w ? piece.width : fit.width, height: fit.height } : {}) } : piece)));
  };
  // A picture from disk, kept in this browser (shrunk first, so it fits) under a name; where it goes is up to the caller.
  const storeImage = async (file: File) => {
    try {
      // A big picture would fill the browser's storage on its own: past a megabyte and a half it is kept as WebP or JPEG, and smaller.
      const encoded = await encodeImage(file, { maxSide: 1600, maxBytes: 1_500_000 });
      const data = await dataUrlOf(encoded.blob);
      const name = newId();
      pictures.set(name, data);
      void keepOriginal(name, file);
      try {
        localStorage.setItem(`proto:canvas-image:${name}`, data);
      } catch {
        // Storage full: it is there for this session, and not kept for the next.
      }
      return { name, width: encoded.sourceWidth, height: encoded.sourceHeight };
    } catch {
      // A file that isn't a picture the browser can read, or storage that is full: nothing is kept.
      return null;
    }
  };
  // A picture pasted or dropped on the canvas is a frame with that picture as its fill, as in Figma: the same as drawing a frame and choosing the picture for it, and sized to the picture.
  const addImage = async (file: File, where?: { x: number; y: number }) => {
    if (!size) return;
    const stored = await storeImage(file);
    if (!stored) return;
    const width = stored.width * SCREEN_SCALE;
    const height = Math.max((width * stored.height) / stored.width, 1);
    const rect = box.current!.getBoundingClientRect();
    const centre = worldAt(where?.x ?? rect.left + size.width / 2, where?.y ?? rect.top + size.height / 2);
    const id = `frame-${Math.random().toString(36).slice(2, 8)}`;
    const [x, y] = [centre.x - width / 2, centre.y - height / 2];
    setShapes((was) => [...was, { id, name: "Image", x, y, width, height, parent: frameAt(centre.x, centre.y), fill: "#ffffff", fillImage: { name: stored.name, mode: "fill" } }]);
    setShape(id);
    setSelected(null);
  };
  // A picture pasted (⌘V with one on the clipboard) goes in the middle of the view.
  // Right click › Paste here: a picture on the clipboard goes down where the menu was opened; else what ⌘C took on the canvas. Reading the clipboard
  // is asked of the browser (Safari shows its own Paste button for it); refused, it is what the canvas holds.
  const pasteHere = async (client: { x: number; y: number }) => {
    const items = await navigator.clipboard?.read?.().catch(() => null);
    for (const item of items ?? []) {
      const type = item.types.find((one) => one.startsWith("image/"));
      if (type) return void addImage(new File([await item.getType(type)], `pasted.${type.slice(6)}`, { type }), client);
    }
    pasteAt(client);
  };
  const addImageNow = useRef(addImage);
  useEffect(() => {
    addImageNow.current = addImage;
  });
  const storeImageNow = useRef(storeImage);
  useEffect(() => {
    storeImageNow.current = storeImage;
  });
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (viewOnly || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || box.current?.closest("[inert]")) return;
      // A fill copied from a fill row (a colour as hex, or a picture) fills what is selected: frames and shapes, or a text's colour.
      const together = bunchNow.current;
      const frames = together.frames.length ? together.frames : shapeNow.current ? [shapeNow.current] : [];
      const textKey = !frames.length && selectedNow.current ? selectedNow.current : null;
      const file = [...(event.clipboardData?.files ?? [])].find((one) => one.type.startsWith("image/"));
      if (file && frames.length) {
        event.preventDefault();
        // The picture a fill row copied comes back as the one it was, not stored a second time.
        const again = copiedFill.name && file.size === copiedFill.size ? { name: copiedFill.name } : null;
        void (again ? Promise.resolve(again) : storeImageNow.current(file)).then((stored) => {
          if (stored) setShapes((all) => all.map((one) => (frames.includes(one.id) ? { ...one, fills: [{ kind: "image" as const, name: stored.name, mode: "fill" as const }, ...fillsOf(one)] } : one)));
        });
        return;
      }
      if (file) {
        event.preventDefault();
        void addImageNow.current(file);
        return;
      }
      const text = event.clipboardData?.getData("text/plain").trim() ?? "";
      // The layers ⌘C took on the canvas (it leaves this mark on the clipboard; nothing at all if the browser wouldn't let it write). Anything else copied since wins.
      if ((text === "studio layers" || !text) && clipNow.current.paste()) {
        event.preventDefault();
        return;
      }
      if (!/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i.test(text)) return;
      if (frames.length) {
        event.preventDefault();
        // A fill pasted is a new one, on top of those the frame has.
        setShapes((all) => all.map((one) => (frames.includes(one.id) ? { ...one, fills: [{ kind: "solid" as const, color: text }, ...fillsOf(one)] } : one)));
      } else if (textKey && pieceByKeyNow.current(textKey)?.kind === "text") {
        event.preventDefault();
        setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === textKey ? { ...piece, props: { ...piece.props, color: text } } : piece)));
      }
    };
    // A fill copied from the panel replaces what ⌘C took from the canvas: the last thing copied is what ⌘V puts down.
    const taken = () => {
      held.current = null;
    };
    window.addEventListener("paste", onPaste);
    window.addEventListener("studio:clipboard-taken", taken);
    return () => {
      window.removeEventListener("paste", onPaste);
      window.removeEventListener("studio:clipboard-taken", taken);
    };
  }, [viewOnly]);
  const pieceByKeyNow = useRef(pieceByKey);
  useEffect(() => {
    pieceByKeyNow.current = pieceByKey;
  });
  // A placed image's picture swapped for another, keeping its box.
  const replaceImage = async (id: string, file: File) => {
    const stored = await storeImage(file);
    if (stored) setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, props: { ...piece.props, image: stored.name } } : piece)));
  };
  // A component put back as it was dragged out of the panel (its own example props), or shown as another of its variants.
  const showVariant = (id: string, story: string) => setPieces((all) => all.map((piece) => (copyKey("stage", piece.id) === id ? { ...piece, story, props: {} } : piece)));
  // A frame's picture in place of its colour.
  const fillWith = async (frameId: string, file: File, at: number) => {
    const stored = await storeImage(file);
    if (!stored) return;
    setShapes((all) =>
      all.map((one) => {
        if (one.id !== frameId) return one;
        const fills = [...fillsOf(one)];
        const was = fills[at];
        fills[at] = { kind: "image", name: stored.name, mode: was?.kind === "image" ? was.mode : "fill" };
        return { ...one, fills };
      }),
    );
  };
  // The field is as big as what is typed in it, as the drawn text is: measured by letting it shrink first.
  const sizeField = (field: HTMLTextAreaElement | null) => {
    if (!field) return;
    field.style.width = "0px";
    field.style.height = "0px";
    field.style.width = `${Math.max(field.scrollWidth, 8)}px`;
    field.style.height = `${field.scrollHeight}px`;
  };

  // A point on the canvas, as the screen under it and where that is in the screen's own page.
  const pointIn = (clientX: number, clientY: number) => {
    const rect = box.current!.getBoundingClientRect();
    const now = camera.target;
    const world = { x: (clientX - rect.left - now.x) / now.scale, y: (clientY - rect.top - now.y) / now.scale };
    const copy = copies.find((item) => {
      if (!inIsolation(item.id)) return false;
      const spot = at(item.id);
      return world.x >= spot.x && world.x <= spot.x + widthOf(item.id) && world.y >= spot.y && world.y <= spot.y + heightOf(item.id);
    });
    const frame = copy ? frames.current.get(copy.id) ?? null : null;
    // The page a question is put to: the live one, or the copy's.
    const page = frame ? pageOf(frame) : copy ? copyPages.current.get(copy.id) ?? (isDrawn(copy.id) ? NO_PAGE : null) : null;
    if (!copy || !page) return null;
    const spot = at(copy.id);
    return { copy, frame, page, x: (world.x - spot.x) / SCREEN_SCALE, y: (world.y - spot.y) / SCREEN_SCALE };
  };
  const { endLift, findPulled, finishPull, pulling, setPulling } = usePullOut({ camera, editComponent, frameAt, ghostAt, newId, picked, picking, pointIn, pullFind, putDown, rand, setBunch, setOffsets, setPickedOn, setPieces, setSelected, setShape, setShapes, storeDataUrl, worldAt });
  const place = async (event: React.MouseEvent<HTMLDivElement>) => {
    // Letting go of a drag isn't a click on anything.
    if (drag.current?.moved || !comments) return;
    const found = pointIn(event.clientX, event.clientY);
    if (!found) return;
    const anchor = await found.page.anchorAt(found.x, found.y);
    if (!anchor) return;
    comments.onFocus(null);
    setDraft({ copyId: found.copy.id, anchor: setups ? anchor : { ...anchor, flowScreen: found.copy.screen.id } });
  };
  // A tap on a screen selects the element under it too; one on a page's bare background lets go of what was.
  // A second tap goes a level into what is selected (`into`), or types over its words when there is no level left.
  // A tap on a fork finds the element under it a moment later: until then the fork as a whole is neither outlined nor shown in the panel, as it would flash.
  const [tapping, setTapping] = useState<string | null>(null);
  // The line under a tap, chosen and opened to type over, as `ContentLayer` does for the one page. A line that already has a suggestion is found by where it is: its words are
  // drawn over, so the tag is gone.
  const writeAt = async (clientX: number, clientY: number) => {
    const found = content && pointIn(clientX, clientY);
    if (!content || !found) return;
    const words = editable(await found.page.partAt(found.x, found.y), found.x, found.y);
    if (!words) {
      setWriteTyping(null);
      return content.onSelect(null);
    }
    const stored = content.lines.find((line) => line.selector === words.selector && line.node === words.node && (words.copy == null || line.line === words.copy));
    const where: Where = { line: stored ? stored.line : words.copy, selector: words.selector, node: words.node, was: stored?.was ?? words.text ?? "" };
    content.onSelect(where);
    setWriteTyping({ part: words, where, copyId: found.copy.id });
  };
  const pick = async (clientX: number, clientY: number, deep: boolean, into = false) => {
    const found = picking && pointIn(clientX, clientY);
    if (!picking || !found) return;
    if (isLayer(found.copy.id, deep)) {
      if (picking.target) picking.onPick(null, null);
      setPickedOn(null);
      return;
    }
    // A tap inside the selected element keeps it; otherwise the same element hover outlined: the top-level group, or with ⌘ the one at the bottom.
    const from = picked && !deep && !inspect && picked.copyId === found.copy.id ? { selector: picked.part.selector, into } : undefined;
    if (into && !from) return void type(clientX, clientY);
    // Words selected: a second tap on them types, rather than going a level in (or on to something else).
    if (into && (picked?.part.text != null || picked?.part.segments) && (await type(clientX, clientY, picked.part.selector))) return;
    const part = await found.page.partAt(found.x, found.y, deep || !!inspect, from);
    if (into && !part) return void type(clientX, clientY);
    // A component instance on the canvas is the instance, whatever is pointed at in it: its props are its own (the card). An edit of the page it is drawn in would be
    // made to every instance of the component, since they are pages of the same shape.
    if (isComponentPiece(found.copy.id)) {
      setPickedOn(null);
      setEchoes([]);
      if (picking.target) picking.onPick(null, null);
      return;
    }
    setPickedOn(part ? { selector: part.selector, copyId: found.copy.id } : null);
    // What the pointer outlined was read against the selection before this one (its parent, after a step in): dropped, and asked again.
    setTarget(null);
    setEchoes([]);
    if (part) void echo(found.copy, part.selector, (frame) => selectorBox(frame, part.selector));
    if (part || picking.target) picking.onPick(found.frame, part, found.frame ? null : found.page.scope);
  };
  const { copyDeepLink, copyLink, copyWords, menu, openMenu, setMenu } = useCanvasMenu({ agentLink, box, bunchNow, cloud, held, heldPart, lastCopied, menuBox, nearNotes, notify, pick, picking, setBunch, setSelected, setShape, viewOnly });
  // Which notes for the developers are about what is picked: those left on something inside it, found by where that element is on the same screen (the page says, a copy or a live
  // one), not by its words, which a translation key can hide. Carried by the link for an agent, so the brief has only those.
  const pickedKey = picked ? `${picked.copyId}|${picked.part.selector}` : "";
  useEffect(() => {
    let stale = false;
    const copy = picked ? copyOf.get(picked.copyId) : undefined;
    const page = picked ? pageFor(picked.copyId) : null;
    if (!picked || !copy || !page || !developerNotes?.length) {
      nearNotes.current = [];
      onNotesNear?.([]);
      return undefined;
    }
    const box = picked.part.box;
    void (async () => {
      const ids: string[] = [];
      for (const note of developerNotes) {
        if (!note.anchor.selector || (note.device && note.device !== copy.device.id) || (note.anchor.flowScreen && note.anchor.flowScreen !== copy.screen.id)) continue;
        const there = await page.boxOf(note.anchor.selector);
        if (!there) continue;
        const [x, y] = [there.left + there.width / 2, there.top + there.height / 2];
        if (x >= box.left && x <= box.left + box.width && y >= box.top && y <= box.top + box.height) ids.push(note.id);
      }
      if (stale) return;
      nearNotes.current = ids;
      onNotesNear?.(ids);
    })();
    return () => {
      stale = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pickedKey, developerNotes]);
  // The page itself as a pick: its top element, below the wrappers that hold one thing and nothing else, which is the whole design with nothing in it picked.
  const pickRoot = async (id: string) => {
    const page = pageFor(id);
    if (!picking || !copyOf.has(id) || !page) return;
    const tree = await page.tree();
    if (!tree?.selector.length) return;
    let at = -1;
    for (let kids = childrenIn(tree, at); kids.length === 1; kids = childrenIn(tree, at)) at = kids[0];
    const part = await page.partOf(tree.selector[Math.max(at, 0)], pieceComponent(id));
    if (!part) return;
    const frame = frames.current.get(id) ?? null;
    setPickedOn({ selector: part.selector, copyId: id });
    setTarget(null);
    setEchoes([]);
    picking.onPick(frame, part, frame ? null : page.scope);
  };
  // ⌘⇧ on an element adds it to the one selected (or takes it out): outlined with it, on the screen it is on. Kept for as long as that element is the selection.
  const [more, setMore] = useState<{ base: string; items: { key: string; copyId: string; box: Box; component: boolean }[] }>({ base: "", items: [] });
  const baseKey = picked ? `${picked.copyId}|${picked.part.selector}` : "";
  const alsoPicked = more.base && more.base === baseKey ? more.items : [];
  const addElement = async (clientX: number, clientY: number, id: string) => {
    const found = picking && pointIn(clientX, clientY);
    // Whole things (a text, an image, a component instance) are added as they are.
    if (!found || isComponentPiece(found.copy.id) || (pieceByKey(id)?.kind && pieceByKey(id)?.kind !== "state")) return toggleSelected(id);
    if (!picked) return pick(clientX, clientY, true);
    const part = await found.page.partAt(found.x, found.y, true);
    const key = `${found.copy.id}|${part?.selector}`;
    if (!part || key === baseKey) return;
    setMore((now) => {
      const items = now.base === baseKey ? now.items : [];
      return { base: baseKey, items: items.some((one) => one.key === key) ? items.filter((one) => one.key !== key) : [...items, { key, copyId: found.copy.id, box: part.box, component: !!(part.component || part.inside) }] };
    });
  };
  // A second tap on words types over them, where they are.
  // With `only`, just the words with that selector; returns whether it began typing. Where other elements are among the words, the piece of text under the point.
  const type = async (clientX: number, clientY: number, only?: string) => {
    // Already typing: a second start (the browser's double-click comes after the two taps that already began it) must not read the words again, which by now
    // are drawn clear while they are typed over, and give the box their colour.
    if (typed) return true;
    // Looking at the code (Dev, or a share page) changes nothing, words included.
    if (viewOnly) return false;
    const found = picking && pointIn(clientX, clientY);
    if (!found) return false;
    const part = editable(await found.page.partAt(found.x, found.y), found.x, found.y);
    if (!part || (only && part.selector !== only)) return false;
    if (isComponentPiece(found.copy.id)) {
      // The words of an instance are one of its props (a button's label); only those can be typed over, and it is that instance's prop that changes.
      const prop = Object.entries(part.component?.props ?? {}).find(([, value]) => typeof value === "string" && value.trim() === (part.text ?? "").trim())?.[0];
      // Any other words in it are kept on the instance by where they are (see `Piece.texts`); either way the change is that instance's alone.
      setTyping({ part, copyId: found.copy.id, ...(prop ? { prop } : {}) });
      return true;
    }
    setTyping({ part, copyId: found.copy.id });
    return true;
  };
  const { chooseMade, clipNow, detachInstance, leaveCopy, noteDuplicate, pasteAt, readHeld, selectedPieces, spawn } = useClipboard({ at, box, bunch, camera, childrenOf, cloud, copyOf, deleteGroupNow, finishPull, frameAt, frameState, framesIn, ghostAt, heightOf, held, heldPart, isComponentPiece, isFlowScreen, isolated, kept, lastCopied, letGoInspect, offsets, pageFor, picked, pickingNow, pieceByKey, pieces, pullFind, rand, selected, setBunch, setOffsets, setPieces, setSelected, setShape, setShapes, shape, shapes, stateOfKey, storeDataUrl, textEls, type, viewOnly, widthOf, worldAt });
  const { frameDown, frameMove, frameUp } = useFramePointer({ aimAt, bunch, camera, childrenOf, clearGuides, frameTarget, framesIn, gone, groupBase, groupRect, hold, holdLayout, isFlow, leaveCopy, letGoInspect, lineUp, moveGroup, movingShape, noteDuplicate, pickingNow, readHeld, selectedPieces, setBunch, setDropInto, setSelected, setSettle, setShape, setShapes, shape, shapes, space, spawn, toggleSelected, updateFrame, viewOnly });
  const { autoLayout, changedInstance, deleteSelected, flipSelected, forkPiece, instances, layersSelected, removeLayout, reorderSelected, resetInstances, ungroupable, unwrap, wrap } = useArrange({ at, box, bunchNow, childrenOf, chooseMade, copyOf, deleteGroupNow, detachInstance, editComponent, framesIn, heightOf, isComponentPiece, isFlow, isFlowScreen, pieceByKey, pieces, selectedNow, setBunch, setMenu, setPieces, setSelected, setSettle, setShape, setShapes, shapeNow, shapes, viewOnly, widthOf });
  // An element's box in its screen's own pixels, outlined on the canvas as it is now.
  // An element picked in a component made on the canvas is resized by its handles, as a frame is: its width and height set to what they are dragged to (fixed, so a
  // fill or hug it had is let go of, as the panel's Fixed does), drawn at once and written into the component's code.
  const partResize = useRef<{ handle: [number, number]; x: number; y: number; start: Area; part: Part; scale: number; targets: Rect[] } | null>(null);
  const [partDraft, setPartDraft] = useState<{ area: Area; guides: Guide[] } | null>(null);
  // What a resized element lines up with: the element it is in and those beside it, in the component's own pixels, read off its copy.
  const partTargets = (copyId: string, part: Part): Rect[] => {
    const scope = copyPages.current.get(copyId)?.scope as unknown as Node | undefined;
    if (!(scope instanceof ShadowRoot)) return [];
    const element = scope.querySelector(part.selector);
    const parent = element?.parentElement;
    if (!element || !parent) return [];
    const origin = scope.host.getBoundingClientRect();
    const by = SCREEN_SCALE * view.scale;
    return [parent, ...Array.from(parent.children)]
      .filter((one) => one !== element)
      .map((one, index) => {
        const rect = one.getBoundingClientRect();
        return { id: `near-${index}`, x: (rect.left - origin.left) / by, y: (rect.top - origin.top) / by, width: rect.width / by, height: rect.height / by };
      });
  };
  const resizePart = (event: React.PointerEvent) => {
    const drag = partResize.current;
    if (!drag || !picking?.onStyles) return;
    const [hx, hy] = drag.handle;
    const { start } = drag;
    const [dx, dy] = [(event.clientX - drag.x) / drag.scale, (event.clientY - drag.y) / drag.scale];
    let width = start.width + (hx === 1 ? dx : hx === 0 ? -dx : 0);
    let height = start.height + (hy === 1 ? dy : hy === 0 ? -dy : 0);
    // Shift at a corner keeps its proportions.
    const keep = event.shiftKey && hx !== 0.5 && hy !== 0.5;
    if (keep) {
      const by = Math.max(width / start.width, height / start.height);
      [width, height] = [start.width * by, start.height * by];
    }
    let area: Area = { x: hx === 0 ? start.x + start.width - width : start.x, y: hy === 0 ? start.y + start.height - height : start.y, width, height };
    // The pulled edges line up with the edges and middles of what is around it, as a frame's do; ⌘ or Ctrl turns that off.
    let guides: Guide[] = [];
    if (!(event.metaKey || event.ctrlKey)) {
      const snapped = snapResize({ id: "part", ...area }, drag.handle, drag.targets, keep ? 0.01 : RESIZE_SNAP_PX / drag.scale);
      if (!keep) area = snapped.area;
      guides = snapped.guides;
    }
    area = { ...area, width: Math.max(1, Math.round(area.width)), height: Math.max(1, Math.round(area.height)) };
    setPartDraft({ area, guides });
    const css: Record<string, string> = {};
    for (const axis of ["width", "height"] as const) {
      if ((axis === "width" ? hx : hy) === 0.5) continue;
      for (const [property, value] of drag.part.sizes[axis].fixed) css[property] = property === axis ? `${area[axis]}px` : value;
    }
    picking.onStyles(drag.part, css);
  };
  const partHandles = (copyId: string, part: Part) => {
    const area = partDraft?.area ?? { x: part.box.left, y: part.box.top, width: part.box.width, height: part.box.height };
    const corner = onCanvas(copyId, { x: area.x, y: area.y });
    const scale = SCREEN_SCALE * view.scale;
    const [w, h] = [area.width * scale, area.height * scale];
    // Its size under it, as a frame's: each side's number, and how it is sized where that isn't fixed (a side being pulled is fixed now).
    const pulled = partResize.current?.handle ?? [0.5, 0.5];
    const mode = (axis: "width" | "height") => ((axis === "width" ? pulled[0] : pulled[1]) !== 0.5 ? "fixed" : part.sizing[axis]);
    const label = (["width", "height"] as const).map((axis) => `${Math.round(area[axis])}${mode(axis) === "hug" ? " Hug" : mode(axis) === "fill" ? " Fill" : ""}`).join(" × ");
    return (
      <Fragment key="part-handles">
        {partDraft?.guides.map((guide, index) => {
          const from = onCanvas(copyId, guide.axis === "x" ? { x: guide.at, y: guide.from } : { x: guide.from, y: guide.at });
          const to = onCanvas(copyId, guide.axis === "x" ? { x: guide.at, y: guide.to } : { x: guide.to, y: guide.at });
          return (
            <span
              key={`part-guide-${index}`}
              aria-hidden
              style={guide.axis === "x" ? { left: from.x - 0.5, top: from.y, width: 1, height: to.y - from.y } : { left: from.x, top: from.y - 0.5, width: to.x - from.x, height: 1 }}
              className="pointer-events-none absolute bg-[var(--guide)]"
            />
          );
        })}
        <span
          aria-hidden
          style={{ left: corner.x + w / 2, top: corner.y + h + 10, background: "var(--selection)" }}
          className="pointer-events-none absolute -translate-x-1/2 whitespace-nowrap rounded-[var(--r-sm)] px-1.5 py-0.5 text-11 font-medium tabular-nums text-[var(--selection-foreground)]"
        >
          {label}
        </span>
        {HANDLES.map(([hx, hy]) => (
          <span
            key={`part-${hx}-${hy}`}
            onPointerDown={(event) => {
              event.stopPropagation();
              event.currentTarget.setPointerCapture(event.pointerId);
              partResize.current = { handle: [hx, hy], x: event.clientX, y: event.clientY, start: { x: part.box.left, y: part.box.top, width: part.box.width, height: part.box.height }, part, scale, targets: partTargets(copyId, part) };
            }}
            onPointerMove={resizePart}
            onPointerUp={(event) => {
              event.stopPropagation();
              partResize.current = null;
              setPartDraft(null);
            }}
            style={
              hx !== 0.5 && hy !== 0.5
                ? { left: corner.x + w * hx, top: corner.y + h * hy, cursor: hx === hy ? "nwse-resize" : "nesw-resize" }
                : hx === 0.5
                  ? { left: corner.x + EDGE_GRIP, top: corner.y + h * hy - EDGE_GRIP / 2, width: Math.max(0, w - EDGE_GRIP * 2), height: EDGE_GRIP, cursor: "ns-resize" }
                  : { left: corner.x + w * hx - EDGE_GRIP / 2, top: corner.y + EDGE_GRIP, width: EDGE_GRIP, height: Math.max(0, h - EDGE_GRIP * 2), cursor: "ew-resize" }
            }
            className={hx !== 0.5 && hy !== 0.5 ? "pointer-events-auto absolute size-2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-[var(--selection)] bg-[var(--selection-foreground)]" : "pointer-events-auto absolute"}
          />
        ))}
      </Fragment>
    );
  };
  const outline = (key: string, copyId: string, box: Box, component?: boolean) => {
    const corner = onCanvas(copyId, { x: box.left, y: box.top });
    const scale = SCREEN_SCALE * view.scale;
    return (
      <Fragment key={key}>
        <PinTarget left={corner.x} top={corner.y} width={box.width * scale} height={box.height * scale} component={component} fork={!!pieceByKey(copyId)?.fork} />
        {box.children?.map((child, index) => {
          const inside = onCanvas(copyId, { x: child.left, y: child.top });
          return <PinTarget key={index} dashed left={inside.x} top={inside.y} width={child.width * scale} height={child.height * scale} />;
        })}
      </Fragment>
    );
  };
  const { asCopies, draftAt, enterFork, enteredNow, inWindow, isLayer, measuredNow, onCanvas, oneApp, openAt, openComment, pickHolding, pieceComponent, point, probed, screensAddress, screensTo, setTarget, target, wheeledAt } = useDevPicking({ alt, altNow, at, base, camera, comments, copies, copiesChosen, copyOf, cursor, found, frames, framing, heightOf, inspect, interact, isComponentPiece, openInteract, origin, pageFor, parentOf, picked, pickedOn, pickingNow, pieceByKey, pinOn, placed, placing, pointIn, selected, selecting, setPickedOn, setTapping, shape, shapes, toScreen, widthOf, writeOn, zoomControls });
  const { optionsOf, propsShown } = useComponentProps({ cloud, pageFor, pagesSeen, picked, pieceByKey, pieceComponent, selected });
  // Any other working copy runs on a dev server the studio can't look into: a few hidden frames read its screens through the prototype's bridge, in turn, instead of every screen being a live app at once.
  // The one-app page makes the screens of the flow; recorded screens (addresses of their own) are still read through the bridge.
  const bridgeOn = probed && base.endsWith("/v0-0");
  const oneAppLayer = useRef<HTMLIFrameElement>(null);
  const [oneAppDone, setOneAppDone] = useState(false);
  const srcOfScreen = (screen: FlowScreen, id?: string) => `${withParams(screen.url ?? base, screen.params)}${Object.keys(screen.params).length ? "&" : "?"}${PREVIEW_QUERY}${id && scrolledOf(id) ? `&studio-at=${scrolledOf(id)}` : ""}`;
  // A recorded screen shown from where its press was made (scrolled down its page), and the control pressed there: its copy is read with the page scrolled, and drawn moved up by as much.
  const scrolledOf = (id: string) => {
    const piece = pieceByKey(id);
    return piece?.kind === "state" && !piece.state?.steps?.length ? piece.state?.scroll ?? 0 : 0;
  };
  const tapFrom = (id: string) => pieces.find((one) => one.state?.follows?.id === pieceByKey(id)?.id)?.state?.via;
  const onOneApp = (id: string, screen: FlowScreen) => oneApp && !screen.url && !isPiece(id) && copyOf.has(id) && inIsolation(id);
  // A kept or recorded state of a screen is read like any other, its presses (if it has any) played inside the page by its own bridge.
  const onBridge = (id: string, screen: FlowScreen) => bridgeOn && asCopies && (isPiece(id) ? pieceByKey(id)?.kind === "state" : !oneApp && !screen.url) && copyOf.has(id) && inIsolation(id);
  const bridgeScreens = kept.filter(({ id, screen }) => onBridge(id, screen)).map(({ id, screen, device: on }) => ({ id, src: srcOfScreen(screen, id), width: on.width, viewport: on.height, height: pieceByKey(id)?.kind === "state" ? pageHeight(id) : 0, steps: pieceByKey(id)?.state?.steps, scroll: scrolledOf(id), piece: pieceByKey(id)?.id }));
  const bridgeSet = JSON.stringify(bridgeScreens.map((one) => [one.id, one.src, one.width, one.height]));
  const bridgeLatest = useRef(bridgeScreens);
  const seededSeen = useRef(new Set<string>());
  useEffect(() => {
    bridgeLatest.current = bridgeScreens;
  });
  // Laid out in rows at their own size, out of sight: where they are on the canvas makes no difference to what they look like.
  const oneAppScreens = oneApp
    ? (() => {
        const mine = kept.filter(({ id, screen }) => onOneApp(id, screen));
        const tallest = Math.max(1, ...mine.map(({ id }) => pageHeight(id)));
        return mine.map(({ id, screen, device: on }, index) => {
          const query = new URLSearchParams(Object.fromEntries(Object.entries(screen.params).filter((entry): entry is [string, string] => typeof entry[1] === "string"))).toString();
          return { id, src: srcOfScreen(screen), x: (index % 6) * (on.width + 40), y: Math.floor(index / 6) * (tallest + 40), width: on.width, height: pageHeight(id), search: query ? `?${query}` : "" };
        });
      })()
    : [];
  // The screens as last worked out, read when the page is ready; and what makes a round different from the last (which screens, not where they happen to be as heights are measured).
  const oneAppLatest = useRef(oneAppScreens);
  // How far a screen is from the middle of what is in view: what is nearest is read first, so the screens in front of you come before the ones off to the side.
  const nearView = useRef<(id: string) => number>(() => 0);
  useEffect(() => {
    oneAppLatest.current = oneAppScreens;
    nearView.current = (id) => {
      if (!size) return 0;
      const view = camera.target;
      const spot = at(id);
      return Math.hypot(spot.x + widthOf(id) / 2 - (size.width / 2 - view.x) / view.scale, spot.y + heightOf(id) / 2 - (size.height / 2 - view.y) / view.scale);
    };
  });
  // Asked for once the canvas has a size: before it, every screen is the same distance from the middle of a view that isn't there yet, and what is nearest would not be read first. After the effect above, so the distance is worked out from the size.
  const sized = !!size;
  useEffect(() => {
    if (!sized) return;
    for (const one of bridgeLatest.current) {
      // A screen the viewer drew is drawn as it was: its copy is not read again.
      const seen = one.piece ? seenScreens.get(one.piece) : undefined;
      if (seen) {
        const key = `${one.src}|${one.width}|${one.height}|${one.piece}`;
        if (seededSeen.current.has(key)) continue;
        seededSeen.current.add(key);
        seedCopy(one.src, one.width, seen.snapshot, { from: seen.origin, to: base.replace(/\/$/, "") }, one.height);
        continue;
      }
      readThroughBridge({ src: one.src, width: one.width, height: one.height, scroll: one.scroll, steps: one.steps, viewport: one.viewport, to: base.replace(/\/$/, ""), rank: nearView.current(one.id) });
    }
  }, [bridgeSet, base, sized]);
  const oneAppSet = JSON.stringify(oneAppScreens.map((one) => [one.id, one.src, one.width]));
  const oneAppSize = { width: Math.max(1, ...oneAppScreens.map((one) => one.x + one.width)), height: Math.max(1, ...oneAppScreens.map((one) => one.y + one.height)) };
  // What the one app has been asked for (or has failed at): a screen added later (another device switched on) is read in a second round, and not waited for forever.
  const oneAppAsked = useRef(new Set<string>());
  const askedKey = (one: { src: string; width: number }) => `${one.width}|${one.src}`;
  // The page that is up, once it has said it is ready.
  const oneAppUp = useRef<{ win: Window; origin: string } | null>(null);
  useEffect(() => {
    if (!oneApp || !oneAppDone) return;
    const all = JSON.parse(oneAppSet) as [string, string, number][];
    if (all.some(([, src, width]) => !oneAppAsked.current.has(askedKey({ src, width })) && !hasStyledCopy(src))) setOneAppDone(false);
  }, [oneApp, oneAppSet, oneAppDone]);
  useEffect(() => {
    if (!oneApp || oneAppDone) {
      oneAppUp.current = null;
      return undefined;
    }
    // A screen's copy lays itself out at any width, so one width of it is read, and the others come from that copy.
    const wanted = () => {
      const seen = new Set<string>();
      return oneAppLatest.current.filter((one) => {
        if (oneAppAsked.current.has(askedKey(one))) return false;
        if (hasStyledCopy(one.src)) {
          oneAppAsked.current.add(askedKey(one));
          return false;
        }
        if (seen.has(one.src)) return false;
        seen.add(one.src);
        return true;
      }).sort((a, b) => nearView.current(a.id) - nearView.current(b.id));
    };
    if (!wanted().length) return undefined;
    wanted().forEach((one) => expectCopy(one.src, one.width));
    let live = true;
    const asked = new Map<string, (data: { snapshot?: Snapshot; error?: string }) => void>();
    // Screens given up on, which may still arrive: a page busy with many screens can take a while over its heaviest one, and its copy is used when it comes.
    const late = new Map<string, { src: string; width: number }>();
    const read = async (win: Window, origin: string) => {
      const screens = wanted();
      // The design system's component names go with each read, and the first waits for them: a copy read without them has no components in it, and is not read again.
      const components = await designSystemReady();
      win.postMessage({ type: "studio:screens", screens }, "*");
      // Each screen says when it has settled, before it is read; one that never does is drawn from its own page instead.
      for (const one of screens) {
        if (!live) return;
        const data = await new Promise<{ snapshot?: Snapshot; error?: string }>((done) => {
          const timer = window.setTimeout(() => {
            asked.delete(one.id);
            late.set(one.id, one);
            done({ error: "The screen took too long to read." });
          }, 60000);
          asked.set(one.id, (found) => {
            window.clearTimeout(timer);
            asked.delete(one.id);
            done(found);
          });
          win.postMessage({ type: "studio:snapshot:ask", id: one.id, components: components.length ? components : undefined }, "*");
        });
        oneAppAsked.current.add(askedKey(one));
        if (data.snapshot) seedCopy(one.src, one.width, data.snapshot, { from: origin, to: screensTo(origin) });
        else giveUpCopy(one.src, one.width, data.error ?? "Couldn't read the screen.");
        // The studio is left to breathe between screens.
        await new Promise((done) => setTimeout(done, 0));
      }
      if (live) setOneAppDone(true);
    };
    const onMessage = (event: MessageEvent) => {
      const win = oneAppLayer.current?.contentWindow;
      if (!win || event.source !== win) return;
      if (event.data?.type === "studio:snapshot:done") {
        const id = String(event.data.id);
        const waiting = asked.get(id);
        if (waiting) waiting(event.data);
        else if (event.data.snapshot && late.has(id)) {
          const one = late.get(id)!;
          late.delete(id);
          seedCopy(one.src, one.width, event.data.snapshot, { from: event.origin, to: screensTo(event.origin) });
        }
      }
      if (event.data?.type !== "studio:screens:ready") return;
      oneAppUp.current = { win, origin: event.origin };
      void read(win, event.origin);
    };
    window.addEventListener("message", onMessage);
    // A round that begins while the page is already up (the screens changed under it) reads from where it is: it won't say it is ready again.
    const up = oneAppUp.current;
    if (up && oneAppLayer.current?.contentWindow === up.win) void read(up.win, up.origin);
    // A page that never says it is ready is let go of, and its screens are drawn from their own pages.
    const never = window.setTimeout(() => {
      if (oneAppUp.current) return;
      for (const one of wanted()) {
        oneAppAsked.current.add(askedKey(one));
        giveUpCopy(one.src, one.width, "The screens page didn't load.");
      }
      setOneAppDone(true);
    }, 30000);
    return () => {
      live = false;
      window.clearTimeout(never);
      window.removeEventListener("message", onMessage);
    };
  }, [oneApp, oneAppSet, oneAppDone, base]);
  // What the card at the top right has properties for: a text, image or component that is selected (and nothing of it picked), a group, or a frame.
  // Worked out here rather than left to `:has(:empty)` in CSS, which Safari and Chrome don't always look at again when a panel arrives a level down.
  const selectedPiece = selected && isPiece(selected) && !viewOnly && !isFlowScreen(selected) && tapping !== selected && !picking?.target && !framing && !interact ? pieces.find((one) => copyKey("stage", one.id) === selected) : undefined;
  const grouped = !viewOnly && !framing && bunch.copies.length + bunch.frames.length > 1;
  // Several frames and layers selected: each says what it has, in the pixels the single panels show, and how a change is made to it; the panel combines them. Frames keep
  // their values in canvas units and layers in pixels, a layer's place is from its frame's corner, and a text is filled with the colour it is drawn in. A selection that has
  // a prototype's screen in it is only aligned, as before.
  const multi = (() => {
    if (!grouped || bunch.copies.some((key) => !isPiece(key))) return null;
    const toPx = 1 / SCREEN_SCALE;
    type Target = MultiTarget & { apply: (patch: MultiPatch) => void };
    const ofFrames = bunch.frames.flatMap((id): Target[] => {
      const found = shapes.find((one) => one.id === id);
      if (!found) return [];
      const layers = fillsOf(found);
      const rounds = !found.shape || found.shape === "rectangle";
      return [
        {
          x: found.x * toPx,
          y: found.y * toPx,
          width: found.width * toPx,
          height: found.height * toPx,
          radius: rounds ? (found.radius ?? 0) * toPx : undefined,
          opacity: found.opacity ?? 1,
          fill: !layers.length ? undefined : layers.length === 1 && layers[0].kind === "solid" && !layers[0].hidden ? layers[0].color : null,
          stroke: found.stroke,
          strokeWidth: (found.strokeWidth ?? SCREEN_SCALE) * toPx,
          apply: (patch) => {
            const change: Partial<CanvasFrame> = {};
            if (patch.x !== undefined) change.x = patch.x / toPx;
            if (patch.y !== undefined) change.y = patch.y / toPx;
            if (patch.width !== undefined) {
              change.width = patch.width / toPx;
              change.sizing = { ...found.sizing, width: "fixed" };
            }
            if (patch.height !== undefined) {
              change.height = patch.height / toPx;
              change.sizing = { ...(change.sizing ?? found.sizing), height: "fixed" };
            }
            if (patch.radius !== undefined && rounds) change.radius = Math.max(0, patch.radius) / toPx;
            if (patch.opacity !== undefined) change.opacity = Math.min(1, Math.max(0, patch.opacity));
            if (patch.fill !== undefined) change.fills = patch.fill === null ? [] : [{ kind: "solid", color: patch.fill }];
            if (patch.stroke) {
              change.stroke = patch.stroke.color;
              change.strokeWidth = patch.stroke.width === undefined ? undefined : patch.stroke.width / toPx;
            }
            if (Object.keys(change).length) updateFrame(found.id, change);
          },
        },
      ];
    });
    const ofPieces = bunch.copies.flatMap((key): Target[] => {
      const piece = pieceByKey(key);
      if (!piece || !copyOf.has(key)) return [];
      const home = shapes.find((one) => one.id === piece.parent) ?? { x: 0, y: 0 };
      const spot = at(key);
      return [
        {
          x: (spot.x - home.x) * toPx,
          y: (spot.y - home.y) * toPx,
          width: piece.width,
          height: piece.height,
          radius: (piece.radius ?? 0) * toPx,
          opacity: piece.opacity ?? 1,
          fill: piece.kind === "text" ? String(piece.props.color ?? "#111111") : piece.fill,
          stroke: piece.stroke,
          strokeWidth: (piece.strokeWidth ?? SCREEN_SCALE) * toPx,
          apply: (patch) => {
            if (patch.x !== undefined || patch.y !== undefined) {
              const [nx, ny] = [patch.x === undefined ? spot.x : home.x + patch.x / toPx, patch.y === undefined ? spot.y : home.y + patch.y / toPx];
              setOffsets((now) => ({ ...now, [key]: { x: (now[key]?.x ?? 0) + nx - spot.x, y: (now[key]?.y ?? 0) + ny - spot.y } }));
            }
            if (patch.width !== undefined || patch.height !== undefined) {
              // A text is as tall as its words: only its width is given.
              const only = patch.height === undefined || piece.kind === "text" ? "width" : patch.width === undefined ? "height" : undefined;
              sizePiece(key, patch.width ?? piece.width, piece.kind === "text" ? piece.height : (patch.height ?? piece.height), only);
            }
            const look: Partial<Piece> = {};
            if (patch.radius !== undefined) look.radius = Math.max(0, patch.radius) / toPx;
            if (patch.opacity !== undefined) look.opacity = Math.min(1, Math.max(0, patch.opacity));
            if (patch.fill !== undefined && piece.kind !== "text") look.fill = patch.fill === null ? undefined : patch.fill;
            if (patch.stroke) {
              look.stroke = patch.stroke.color;
              look.strokeWidth = patch.stroke.width === undefined ? undefined : patch.stroke.width / toPx;
            }
            if (Object.keys(look).length) setPieces((all) => all.map((one) => (copyKey("stage", one.id) === key ? { ...one, ...look } : one)));
            if (patch.fill !== undefined && piece.kind === "text") styleText(key, { color: patch.fill ?? "#111111" });
          },
        },
      ];
    });
    return [...ofFrames, ...ofPieces];
  })();
  const frameSelected = !framing && !stickies && shapes.some((one) => one.id === shape) && !isFlow(shapes.find((one) => one.id === shape));
  // A set seen by an engineer is the component: its frame's own layout and padding are how the canvas draws it, not its code, so only its link is shown.
  const devSet = viewOnly && !!shapes.find((one) => one.id === shape)?.set;
  const hasProperties = !!selectedPiece || grouped || (frameSelected && !devSet) || (devSet && !!componentProps);
  // With nothing selected the card is the canvas's own: its page.
  const showsPage = !viewOnly && !dev && !sidePanel && !hasProperties && !selected && !shape && !bunch.copies.length && !bunch.frames.length && !framing && !picking?.target && !interact;
  // The card at the top right is as wide as the person has dragged it (its left edge), between its least and most (`cardWidth`, above).
  useEffect(() => {
    try {
      const kept = Number(window.localStorage.getItem(PROPERTIES_KEY));
      // eslint-disable-next-line react-hooks/set-state-in-effect -- the width kept in this browser can only be read once the page is there
      if (kept) setCardWidth(Math.min(PROPERTIES_MAX, Math.max(PROPERTIES_MIN, kept)));
    } catch {
      // Nothing kept: it opens at its least.
    }
  }, []);
  const resizeCard = useRef<{ x: number; width: number } | null>(null);

  // The menu's sections, by what it is on: what is selected (the things Figma's menu has that the canvas has: copy, paste, order, wrap, layout, hide, lock, delete), the bare canvas, and a
  // link's (Dev, or a share page), which only reads: what can be copied from what was pressed, and what is shown. Built as it is drawn, from what is selected now.
  const menuView = () => {
    if (!menu) return null;
    const { keys, frames: held } = layersSelected();
    const anySelected = keys.length + held.length > 0;
    const one = held.length === 1 && !keys.length ? shapes.find((item) => item.id === held[0]) : undefined;
    const first = held[0] ? shapes.find((item) => item.id === held[0]) : keys[0] ? pieceByKey(keys[0]) : undefined;
    const part = picked?.part;
    const sections: MenuItem[][] = [];

    // What can be copied from what is picked, for an engineer's agent or for the code.
    const code: MenuItem[] = [
      ...(part?.loc && agentLink ? [{ label: "Copy link for agent", run: () => copyLink(part.loc!) }] : []),
      ...(part?.classes ? [{ label: "Copy classes", run: () => void copyWords(part.classes!, "Copied the classes") }] : []),
    ];
    const view: MenuItem[] = [
      ...(onToggleUi ? [{ label: uiHidden ? "Show interface" : "Hide interface", keys: "⌘.", run: onToggleUi }] : []),
      ...(onToggleComments ? [{ label: commentsShown ? "Hide comments" : "Show comments", keys: "⇧C", run: onToggleComments }] : []),
    ];

    const linkId = one && isFlow(one) ? one.id : keys.length === 1 && !held.length && pieceByKey(keys[0])?.kind === "state" ? pieceByKey(keys[0])!.id : undefined;
    const noteKey = !viewOnly && keys.length === 1 && !held.length && pieceByKey(keys[0])?.kind === "state" ? keys[0] : undefined;
    // One screen or one frame, on the working copy (v0.0, on this Mac): it can be the prototype's thumbnail. A prototype's own screen isn't one of the
    // layers `layersSelected` counts, so the screen pressed is read as it is selected.
    const pressed = selectedNow.current;
    const thumbKey = held.length ? undefined : keys.length === 1 ? keys[0] : !keys.length && pressed && copyOf.has(pressed) ? pressed : undefined;
    const thumbRect = !recordable || viewOnly || cloud?.version !== "v0.0" ? undefined : thumbKey ? (() => {
      const piece = pieceByKey(thumbKey);
      return { ...at(thumbKey), width: piece ? piece.width * SCREEN_SCALE : widthOf(thumbKey), height: piece ? piece.height * SCREEN_SCALE : heightOf(thumbKey) };
    })() : one && !one.shape && !one.section ? { x: one.x, y: one.y, width: one.width, height: one.height } : undefined;
    const link: MenuItem[] = [
      ...(linkId ? [{ label: "Copy link", run: () => copyDeepLink(linkId) }] : []),
      ...(noteKey ? [{ label: pieceByKey(noteKey)?.story ? "Edit note" : "Add note", run: () => setNoting(noteKey) }] : []),
    ];
    // Rarely wanted, so low in the menu: its own section, above what is shown.
    const thumb: MenuItem[] = thumbRect ? [{ label: "Set as thumbnail", run: () => void setThumbnail(thumbRect) }] : [];

    const flowScreen = keys.length === 1 && !held.length && isFlowScreen(keys[0]) ? keys[0] : undefined;
    if (flowScreen) {
      // A flow's screen is not shaped or moved: its menu is only what can be done with it.
      sections.push([...link, ...(viewOnly ? [] : [{ label: usingId === flowScreen ? "Stop interacting" : "Interact", keys: "⌘I", run: () => void toggleUsing.current() }])], thumb, view);
    } else if (one && isFlow(one)) {
      // A flow is changed in its viewer, not shaped like a section: its menu is only what can be done with it.
      sections.push([...link, ...(viewOnly ? [] : [{ label: "Play flow", run: () => playFlow(one) }, { label: "Open in viewer", run: () => setViewing({ at: Date.now(), section: one }) }])], view);
    } else if (viewOnly) {
      sections.push(link, code, view);
    } else if (menu.bare) {
      sections.push([{ label: "Paste here", run: () => void pasteHere(menu.client) }, { label: "Select all", keys: "⌘A", run: () => void clipNow.current.selectAll() }], view);
    } else {
      const canCopy = anySelected || !!picked;
      sections.push(
        link,
        [
          { label: "Copy", keys: "⌘C", run: () => void clipNow.current.copy(), off: !canCopy },
          { label: "Cut", keys: "⌘X", run: () => void clipNow.current.cut(), off: !anySelected },
          { label: "Paste here", run: () => void pasteHere(menu.client) },
          { label: "Duplicate", keys: "⌘D", run: () => void clipNow.current.duplicate(), off: !anySelected },
        ],
        code,
        [
          { label: "Bring to front", keys: "]", run: () => reorderSelected(true), off: !anySelected },
          { label: "Send to back", keys: "[", run: () => reorderSelected(false), off: !anySelected },
        ],
        [
          { label: "Wrap in frame", keys: "⌥⌘G", run: () => wrap(false), off: !anySelected },
          { label: "Ungroup", keys: "⇧⌘G", run: unwrap, off: !ungroupable().length },
          ...(one?.layout ? [{ label: "Remove auto layout", run: removeLayout }] : [{ label: "Add auto layout", keys: "⇧A", run: autoLayout, off: !anySelected }]),
        ],
        editComponent && one && !one.shape && !one.section && !one.set ? [{ label: "Make component", run: () => void makeComponent(one), off: editComponent.busy }] : [],
        // The piece is taken now, as the menu is drawn: by the time the item is pressed the selection may have moved on.
        (() => {
          const key = selectedNow.current;
          const piece = key ? pieceByKey(key) : undefined;
          const part = picked && picked.copyId === key ? picked.part : null;
          const nested = part ? (part.component?.name ?? part.inside) : null;
          const runs = !!key && copyOf.has(key) && (!piece || piece.kind === "state" || !!piece.fork);
          return [
            ...(runs ? [{ label: usingId === key ? "Stop interacting" : "Interact", keys: "⌘I", run: () => void toggleUsing.current() }] : []),
            ...(key && piece && (directOf(piece, cloud?.slug) || (piece.fork && piece.instance)) ? [{ label: "Detach instance", keys: "⌥⌘B", run: () => void detachInstance(key) }] : []),
            ...(key && piece && isMaster(piece) && !viewOnly && cloud?.slug && madeHere(key) ? [{ label: "Add variant", run: () => void makeVariant(key) }] : []),
            ...(editComponent && key && piece && isComponentPiece(key) && !piece.fork && !directOf(piece, cloud?.slug) ? [{ label: "Fork", run: () => forkPiece(piece), off: editComponent.busy }] : []),
            // A component a fork uses and doesn't own (drawn purple inside it): to change it, it is forked too, or the change would be the shared original's.
            ...(editComponent && piece && isMaster(piece) && nested && part?.loc && !part.loc.startsWith("src/components/forks/") ? [{ label: `Fork ${nested} too`, run: () => void editComponent.forkNested(piece.story, nested), off: editComponent.busy }] : []),
            ...(instances().length ? [{ label: "Reset instance", run: resetInstances, off: !instances().some((key) => changedInstance(pieceByKey(key)!)) }] : []),
          ];
        })(),
        [
          { label: first?.hidden ? "Show" : "Hide", keys: "⇧⌘H", run: () => flipSelected("hidden"), off: !anySelected },
          { label: first?.locked ? "Unlock" : "Lock", keys: "⇧⌘L", run: () => flipSelected("locked"), off: !anySelected },
        ],
        thumb,
        [{ label: "Delete", keys: "⌫", run: deleteSelected, off: !anySelected, danger: true }],
        view,
      );
    }
    return sections
      .filter((items) => items.length)
      .map((items, at) => (
        <div key={at} className={at ? "mt-1 flex flex-col border-t border-divider pt-1" : "flex flex-col"}>
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              disabled={item.off}
              onClick={() => {
                setMenu(null);
                item.run();
              }}
              className={`flex h-8 items-center justify-between rounded-[var(--r-control)] px-2 text-11 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] enabled:hover:bg-surface-inset disabled:text-foreground-subtle ${item.danger ? "text-destructive" : "text-foreground"}`}
            >
              {item.label}
              <span className="text-foreground-subtle">{item.keys}</span>
            </button>
          ))}
        </div>
      ));
  };

  // The sticky note tool: in the toolbar with the others, and by itself on a share link, where it is the one thing the toolbar offers besides moving.
  const stickyTool = (
    <StickyTool
      active={shaping === "sticky"}
      color={stickyColor}
      size={Math.min(240, Math.max(48, STICKY_SIZE * view.scale))}
      onActivate={() => pickShape("sticky")}
      onColor={(color) => {
        setStickyColor(color);
        pickShape("sticky", true);
      }}
      onDrop={dropSticky}
    />
  );

  // What is outlined as together: while a lasso is drawn, everything it touches, as it will be when let go of; otherwise the group selected.
  const marked = lasso ? touching(lasso) : bunch;

  return (
    <div
      ref={box}
      onDragOver={(event) => {
        if (!dropping(event)) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
      }}
      onDrop={drop}
      onPointerLeave={() => {
        lastPointer.current = null;
        setCursor(null);
      }}
      // With Space held a press is a pan, whatever it lands on: seen first, before a screen, a frame, a picked part's layer or a panel can take it.
      // (Controls other than screens keep their presses.)
      onPointerDownCapture={(event) => {
        const spaced = space.current || event.button === 1;
        const target = event.target as Element;
        if (!spaced || interactNow.current || (target.closest("button, input, textarea, select, a, [data-pin]") && !target.closest("[data-screen]"))) return;
        event.stopPropagation();
        setUsing(null);
        drag.current = { x: event.clientX, y: event.clientY, from: camera.target, moved: false, pan: true, spaced: true };
      }}
      onPointerDown={(event) => {
        // Nothing inside a screen that is being used reaches here (its page takes the press), so this is outside it.
        setUsing(null);
        // Around the screens a drag draws a box to select with; Space (or the middle button) pans instead. A canvas placing a comment keeps panning.
        const spaced = space.current || event.button === 1;
        const pan = spaced || placing;
        // Panning with Space is not a click on anything: what is selected stays selected.
        if (!spaced) {
          // A note that was selected is let go of by a press on the canvas around it.
          if (comments?.focus && comments.notes.some((note) => note.id === comments.focus?.id)) {
            comments.onFocus(null);
            // Tapped from the canvas as it was: that is where it goes back to. In note mode the press goes on to leave a note.
            if (comments.peeking) comments.onLeave();
          }
          setShape(null);
          setBunch((now) => (now.copies.length || now.frames.length ? { copies: [], frames: [] } : now));
        }
        drag.current = { x: event.clientX, y: event.clientY, from: camera.target, moved: false, pan, spaced, lasso: !pan && event.button === 0 };
        // A box being drawn is the canvas's until it is let go of, wherever that is: over a panel (which keeps its presses to itself) it would never end.
        if (drag.current.lasso) event.currentTarget.setPointerCapture(event.pointerId);
        // A drag on the canvas draws a box or pans; it never selects the screens' words. Only while pressed: Safari won't type into a field under `user-select: none`.
        if (!(event.target as Element).closest("input, textarea, [contenteditable]")) {
          const canvas = event.currentTarget;
          canvas.setAttribute("data-pressed", "");
          window.getSelection()?.removeAllRanges();
          // Let go of wherever it ends, in the canvas or not.
          const release = () => {
            canvas.removeAttribute("data-pressed");
            window.removeEventListener("pointerup", release);
            window.removeEventListener("pointercancel", release);
          };
          window.addEventListener("pointerup", release);
          window.addEventListener("pointercancel", release);
        }
      }}
      onPointerMove={(event) => {
        lastPointer.current = { x: event.clientX, y: event.clientY };
        if (altNow.current && !event.buttons) setCursor(worldOf(event.clientX, event.clientY));
        // An opened screen holds still: nothing under it is being moved.
        if (interactNow.current) return;
        const start = drag.current;
        if (!start || !(event.buttons & (start.pan ? 5 : 1))) return;
        const dx = event.clientX - start.x;
        const dy = event.clientY - start.y;
        if (!start.moved && Math.hypot(dx, dy) < 4) return;
        start.moved = true;
        if (start.lift) {
          const lift = start.lift;
          // Where the pointer is in the screen's own pixels, also when it has left the screen.
          const rect = box.current?.getBoundingClientRect();
          const spot = at(lift.copyId);
          if (rect) lift.last = { x: (event.clientX - rect.left - camera.target.x) / camera.target.scale / SCREEN_SCALE - spot.x / SCREEN_SCALE, y: (event.clientY - rect.top - camera.target.y) / camera.target.scale / SCREEN_SCALE - spot.y / SCREEN_SCALE };
          if (lift.state === "idle" && lift.last) {
            lift.state = "starting";
            void lift.page.dragStart(lift.selector, lift.last.x, lift.last.y).then((why) => {
              lift.state = why ? "refused" : "live";
              if (why) {
                picking?.onRefuse?.(why);
                return;
              }
              if (lift.last) lift.page.dragMove(lift.last.x, lift.last.y);
              if (lift.released) void endLift(lift);
            });
          } else if (lift.state === "live" && lift.last) lift.page.dragMove(lift.last.x, lift.last.y);
          return;
        }
        if (start.copyFrame) {
          // The frame's outline follows the pointer, held where it was pressed.
          const rect = box.current?.getBoundingClientRect();
          const { copyId } = start.copyFrame;
          if (rect) {
            const spot = toScreen(at(copyId).x, at(copyId).y);
            const [wide, tall] = [widthOf(copyId) * camera.target.scale, heightOf(copyId) * camera.target.scale];
            setPulling({ x: rect.left + spot.x + (event.clientX - start.x), y: rect.top + spot.y + (event.clientY - start.y), width: wide, height: tall, grip: { x: 0.5, y: 0.5 }, busy: false });
          }
          return;
        }
        if (start.pull) {
          // The outline is the element, held where it was pressed: the pointer keeps the same place on it as it moves.
          const picked = pullPicked.current;
          const rect = box.current?.getBoundingClientRect();
          if (picked && rect && start.pull) {
            const origin = onCanvas(start.pull.copyId, { x: picked.left, y: picked.top });
            const [wide, tall] = [picked.width * SCREEN_SCALE * camera.target.scale, picked.height * SCREEN_SCALE * camera.target.scale];
            const held = { x: start.x - (rect.left + origin.x), y: start.y - (rect.top + origin.y) };
            const next = { x: event.clientX - held.x, y: event.clientY - held.y, grip: { x: Math.min(1, Math.max(0, held.x / wide)), y: Math.min(1, Math.max(0, held.y / tall)) } };
            ghostAt.current = next;
            setPulling({ ...next, width: wide, height: tall, busy: false });
          } else {
            ghostAt.current = null;
            setPulling({ x: event.clientX - 60, y: event.clientY - 36, width: 120, height: 72, grip: { x: 0.5, y: 0.5 }, busy: false });
          }
          return;
        }
        if (start.dup) {
          // A piece on its own: the original stays where it is and the copy (an instance, for a fork) is what the pointer carries.
          if (start.screen && !start.group && !start.dup.frames.length && start.dup.keys.length === 1) {
            const [carried] = spawn(readHeld(start.dup), 0, 0, false).loose;
            if (carried) start.screen = carried;
          } else leaveCopy(start.dup);
          start.dup = undefined;
          start.copied = true;
        } else if (!start.copied && start.screen && start.canDup && event.altKey) {
          // Alt pressed during the drag: as if it had been held from the start. A piece on its own: it goes back where it was pressed, and the copy is what the pointer carries.
          // Otherwise a copy is left where it was pressed, which is not where it is now.
          if (!start.group && !start.canDup.frames.length && start.canDup.keys.length === 1) {
            const [carried] = spawn(readHeld(start.canDup), 0, 0, false).loose;
            if (carried) {
              const back = start.origin ?? { x: 0, y: 0 };
              const original = start.screen;
              setOffsets((now) => ({ ...now, [original]: back }));
              start.screen = carried;
            }
          } else {
            const away = start.group ? gone(start.group) : { x: 0, y: 0 };
            if (start.canDup.keys.length || start.canDup.frames.length) spawn(readHeld(start.canDup), -away.x, -away.y, false);
          }
          start.copied = true;
        }
        const { screen, origin } = start;
        if (screen && origin && !isFlowScreen(screen)) {
          // Moved with the pointer, in the canvas's own units; with Shift held, along whichever way it has gone further.
          let x = dx / start.from.scale;
          let y = dy / start.from.scale;
          if (event.shiftKey) {
            if (Math.abs(x) > Math.abs(y)) y = 0;
            else x = 0;
          }
          const free = event.metaKey || event.ctrlKey;
          if (start.group) {
            const { rect, skip } = groupRect(start.group, x, y);
            const nudge = lineUp(rect, skip, free);
            moveGroup(start.group, whole(x + nudge.dx), whole(y + nudge.dy));
          } else {
            const rest = placed.get(screen) ?? { x: 0, y: 0 };
            const nudge = lineUp({ id: screen, x: rest.x + origin.x + x, y: rest.y + LABEL_HEIGHT + origin.y + y, width: widthOf(screen), height: heightOf(screen) }, new Set([screen]), free);
            setSelected(screen);
            if (isPiece(screen)) aimAt(frameAt(rest.x + origin.x + x + nudge.dx + widthOf(screen) / 2, rest.y + LABEL_HEIGHT + origin.y + y + nudge.dy + heightOf(screen) / 2));
            if (!holdLayout.current) hold(new Set([screen]));
            setOffsets((now) => ({ ...now, [screen]: { x: whole(rest.x + origin.x + x + nudge.dx) - rest.x, y: whole(rest.y + LABEL_HEIGHT + origin.y + y + nudge.dy) - rest.y - LABEL_HEIGHT } }));
          }
          return;
        }
        if (start.lasso) {
          const rect = box.current!.getBoundingClientRect();
          setLasso({ x: start.x - rect.left, y: start.y - rect.top, x2: event.clientX - rect.left, y2: event.clientY - rect.top });
          return;
        }
        if (!start.pan) return;
        touch(true);
        camera.set({ ...start.from, x: start.from.x + dx, y: start.from.y + dy });
      }}
      onDoubleClick={(event) => {
        // Only the bare canvas zooms: a double-click on a screen, a frame, a name, a panel or anything else is that thing's own, and while placing a comment a click is a comment.
        if (placing || interactNow.current || !box.current || (event.target !== event.currentTarget && event.target !== worldEl.current)) return;
        const rect = box.current.getBoundingClientRect();
        zoomAt(event.clientX - rect.left, event.clientY - rect.top, DOUBLE_CLICK_ZOOM, true);
      }}
      onPointerUp={(event) => {
        const done = drag.current;
        clearGuides();
        if (done?.lift) {
          window.setTimeout(() => (drag.current = null), 0);
          if (done.moved) {
            done.lift.released = true;
            if (done.lift.state === "live") void endLift(done.lift);
          }
          return;
        }
        if (done?.copyFrame) {
          window.setTimeout(() => (drag.current = null), 0);
          setPulling(null);
          if (done.moved) void duplicateFrame(done.copyFrame.screenId);
          return;
        }
        if (done?.pull) {
          window.setTimeout(() => (drag.current = null), 0);
          if (done.moved) void finishPull(event.clientX, event.clientY, done.pull.fork);
          else setPulling(null);
          return;
        }
        if (done?.copied && done.screen && done.origin) noteDuplicate((offsets[done.screen]?.x ?? 0) - done.origin.x, (offsets[done.screen]?.y ?? 0) - done.origin.y);
        // Let go of a pan made with Space: not a tap, so nothing is selected or let go of.
        if (done?.spaced) {
          window.setTimeout(() => (drag.current = null), 0);
          return;
        }
        // Shift on a screen's name (a screen itself handles its own): the screen is added to the selection, or taken out of it.
        if (done?.screen && !done.moved && event.shiftKey) {
          toggleSelected(done.screen);
          window.setTimeout(() => (drag.current = null), 0);
          return;
        }
        if (done?.lasso && done.moved && box.current) {
          const rect = box.current.getBoundingClientRect();
          const found = touching({ x: done.x - rect.left, y: done.y - rect.top, x2: event.clientX - rect.left, y2: event.clientY - rect.top });
          const total = found.copies.length + found.frames.length;
          // One thing is the ordinary selection (its panel, its picking); several are a group, moved and deleted together.
          if (total === 1) {
            setSelected(found.copies[0] ?? null);
            setShape(found.frames[0] ?? null);
          } else {
            setSelected(null);
            setShape(null);
            setBunch(found);
          }
          setLasso(null);
          window.setTimeout(() => (drag.current = null), 0);
          return;
        }
        // A tap on the canvas around the screens lets go of an element selected to edit; a control or a pin pressed is not that.
        if (done && !done.moved && !done.screen && inspecting.current && !(event.target as Element).closest("button, [data-pin], textarea")) {
          setInspected(null);
          setEchoes([]);
          select(null);
        }
        if (done && !done.moved && !done.screen && picking?.target && !(event.target as Element).closest("button, [data-pin], textarea")) picking.onPick(null, null);
        setDropInto(null);
        // Let go of, what was held out of a layout goes back into it, where it now sits.
        if (holdLayout.current) {
          hold(null);
          setSettle((now) => now + 1);
        }
        // A placed component, text or image let go of over a frame is in it from then on, and out of it when let go of elsewhere. So is each one of a group
        // let go of together (but not one that went with its own frame, which moved with it).
        if (done?.moved && done.screen) {
          const ids = done.group ? Object.keys(done.group.copies) : [done.screen];
          const parents = new Map<string, string | undefined>();
          for (const key of ids) {
            if (!isPiece(key) || (done.group && parentOf(key) && done.group.frames[parentOf(key)!])) continue;
            const spot = at(key);
            parents.set(key, frameAt(spot.x + widthOf(key) / 2, spot.y + heightOf(key) / 2));
          }
          if (parents.size) setPieces((now) => now.map((piece) => {
            const key = copyKey("stage", piece.id);
            return parents.has(key) && piece.parent !== parents.get(key) ? { ...piece, parent: parents.get(key) } : piece;
          }));
        }
        if (done?.moved && done.screen && done.origin) {
        }
        // Letting go of a drag isn't a click on anything; a tap on a screen's name selects it.
        if (!drag.current?.moved) setSelected(drag.current?.screen ?? null);
        // And, to an engineer, the screen's name is the frame itself: the whole design, with nothing in it picked.
        if (inspect && done && !done.moved && done.screen && (event.target as Element).closest("[data-screen-name]")) {
          setInspected(null);
          setEchoes([]);
          select({ kind: "frame", screenId: screenOfCopy(done.screen) });
        } else if (viewOnly && picking && done && !done.moved && done.screen && (event.target as Element).closest("[data-screen-name]")) {
          // Looking at the code, with no handoff to say what a frame is: its name picks the page itself, so its properties are there to read and copy.
          void pickRoot(done.screen);
        }
        window.setTimeout(() => (drag.current = null), 0);
      }}
      // Shift is for selecting several: it must not also select the words between one press and the next.
      onMouseDown={(event) => event.shiftKey && event.preventDefault()}
      // The bare canvas has a menu too, to paste where the right button is pressed. What is on it opens its own, and the panels, cards and toolbar keep the browser's.
      onContextMenu={(event) => {
        if (placing || (event.target as Element).closest("[data-ui], [data-menu]")) return;
        openMenu(event, {});
      }}
      // Placing a comment or a note: the pointer says so, over everything, as it does while panning.
      style={{ ...TYPE_VARS, ...colourVars, ...(placing && !panning ? { cursor: comments?.noting ? NOTE_CURSOR : COMMENT_CURSOR } : {}), background: page && !page.hidden ? `color-mix(in srgb, ${page.color} ${Math.round((page.opacity ?? 1) * 100)}%, transparent)` : undefined }}
      className={`absolute inset-0 touch-none overflow-hidden data-[pressed]:select-none ${panning ? "cursor-grab active:cursor-grabbing [&_*]:!cursor-[inherit]" : placing ? "[&_*:not([data-ui],[data-ui]_*)]:!cursor-[inherit]" : ""}`}
    >
      {perfOn() ? (
        <CanvasPerfHud
          camera={camera}
          world={worldEl}
          limits={{ min: MIN_ZOOM, max: MAX_ZOOM }}
        />
      ) : null}
      {/* Nothing of the canvas (screens, their placeholders, frames, words) shows behind the loader: it all fades in together when it gives way. */}
      <div ref={worldEl} className={`absolute left-0 top-0 origin-top-left transition-opacity duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${revealed ? "" : "opacity-0"}`} style={{ visibility: size ? undefined : "hidden" }}>
        {(isolated ? [] : worldFrames).map(({ one, clip, hidden, locked }) => {
          const outline = dropInto === one.id ? "drop" : shape === one.id || marked.frames.includes(one.id) ? "selected" : undefined;
          return <FrameBox key={one.id} glide={glides(one.id)} one={one} clip={clip} hidden={hidden} locked={locked} outline={outline} scale={outline ? view.scale : 1} popping={popping === one.id} handlers={frameHandlers} hover={hover} camera={camera} />;
        })}
        {standIn ? (
          <div aria-hidden className="pointer-events-none absolute grid place-items-center rounded-[var(--r-device)] border border-border bg-surface-inset pulse-soft" style={{ left: standIn.x, top: standIn.y, width: standIn.width, height: standIn.height }}>
            <span className="block size-6" style={{ scale: 1 / view.scale }}>
              <span className="spin block size-full text-foreground-subtle">
                <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" className="block size-full">
                  <path d="M8 2.5a5.5 5.5 0 1 0 5.5 5.5" />
                </svg>
              </span>
            </span>
          </div>
        ) : null}
        {oneApp && !oneAppDone ? (
          <iframe
            ref={oneAppLayer}
            title="Screens"
            aria-hidden
            tabIndex={-1}
            src={screensAddress}
            // Inside the window, behind everything, and clear: a page out of the window is held still by the browser (its animations never play, so what comes in with one never does), and one that is hidden is too.
            style={{ left: 0, top: 0, width: oneAppSize.width, height: oneAppSize.height, opacity: 0, zIndex: -1 }}
            className="pointer-events-none fixed border-0"
          />
        ) : null}
        {size ? kept.map(({ id, screen, device: on, index }) => {
          // Its device is on; otherwise it is only being kept.
          const shown = copyOf.has(id) && inIsolation(id);
          const spot = shown ? at(id) : { x: 0, y: 0 };
          const words = pieceByKey(id);
          // A component of the studio's own, on its own canvas, is drawn here as itself, and not as a page of its own: see `ComponentBox`.
          const entry = directOf(words, cloud?.slug);
          if (words && entry) {
            const chosen = selected === id || marked.copies.includes(id);
            const outlined = chosen && picked?.copyId !== id && tapping !== id;
            const pointed = hoverLayer === id && !chosen;
            return (
              <ComponentBox
                key={id}
                glide={glides(id)}
                id={id}
                piece={words}
                entry={entry}
                label={devices.length > 1 ? `${screen.name} · ${on.name}` : screen.name}
                index={index}
                left={spot.x}
                top={spot.y}
                width={widthOf(id)}
                height={heightOf(id)}
                shown={shown}
                chosen={chosen}
                outline={outlined ? `${2 / view.scale}px solid ${pieceTone(id)}` : pointed ? `${1 / view.scale}px solid ${pieceTone(id)}` : undefined}
                unseen={(interact?.id === id && loadedId === screen.id) || stateOfKey(id, "hidden")}
                untouchable={stateOfKey(id, "hidden") || stateOfKey(id, "locked")}
                clip={clipOf(id, spot)}
                handlers={textHandlers}
              />
            );
          }
          // A text is drawn here, as words, and not as a page of its own: see `TextBox`.
          if (words?.kind === "text") {
            const chosen = selected === id || marked.copies.includes(id);
            const outlined = chosen && picked?.copyId !== id && tapping !== id;
            const underlined = hoverLayer === id && !chosen;
            return (
              <TextBox
                key={id}
                glide={glides(id)}
                id={id}
                piece={words}
                label={devices.length > 1 ? `${screen.name} · ${on.name}` : screen.name}
                index={index}
                left={spot.x}
                top={spot.y}
                width={widthOf(id)}
                height={heightOf(id)}
                shown={shown}
                arrived={arrived(id)}
                chosen={chosen}
                outline={outlined ? pieceTone(id) : undefined}
                underlined={underlined}
                scale={outlined || underlined ? view.scale : 1}
                unseen={(interact?.id === id && loadedId === screen.id) || writing === id || stateOfKey(id, "hidden")}
                untouchable={stateOfKey(id, "hidden") || stateOfKey(id, "locked")}
                clip={clipOf(id, spot)}
                handlers={textHandlers}
              />
            );
          }
          return (
            <button
              key={id}
              data-screen=""
              // Which layer this is, for what reads its drawing (Detach instance reads a component's copy).
              data-layer-key={id}
              // What the export names this screen's folder after (see `exportRoots`).
              data-screen-label={devices.length > 1 ? `${screen.name} · ${on.name}` : screen.name}
              type="button"
              onPointerDown={(event: React.PointerEvent) => grab(event, id)}
              onContextMenu={(event: React.MouseEvent) => openMenu(event, { copy: id })}
              // The element a tap would select is outlined under the pointer; not while anything is pressed (a screen being moved, the canvas panned).
              onPointerMove={(event: React.PointerEvent) => screenMove(event, id)}
              onPointerLeave={() => screenLeave(id)}
              onPointerUp={(event: React.PointerEvent) => screenUp(event, id)}
              aria-label={devices.length > 1 ? `${screen.name}, ${on.name}` : screen.name}
              aria-pressed={selected === id}
              onDoubleClick={(event: React.MouseEvent) => screenDouble(event, id)}
              style={{
                display: shown ? undefined : "none",
                left: spot.x,
                top: spot.y,
                width: widthOf(id),
                height: heightOf(id),
                // The frame's outline stays two pixels wide however far in or out you are, and is only for the frame itself: an element picked on it is outlined instead.
                outline: (selected === id || marked.copies.includes(id)) && picked?.copyId !== id && tapping !== id ? `${2 / view.scale}px solid ${pieceTone(id)}` : hoverLayer === id && pieceByKey(id)?.kind !== "text" ? `${1 / view.scale}px solid ${pieceTone(id)}` : undefined,
                outlineOffset: isPiece(id) ? 0 : 3 / view.scale,
                "--i": Math.min(index, 8),
                // A screen is there from the moment the canvas is laid out, as its placeholder; a component placed on the canvas is there at once, its page fading in over it.
                opacity: laidOut || isPiece(id) ? pieceByKey(id)?.opacity : 0,
                // How the layer looks: a colour behind it, corners (which cut it off, so what is in it follows them), drawn on its own box.
                ...(pieceByKey(id) ? { background: pieceByKey(id)!.fill, borderRadius: pieceByKey(id)!.radius || undefined, overflow: pieceByKey(id)!.radius ? "hidden" : undefined } : {}),
                // The text being typed is the field over it: the drawn one is out of sight meanwhile, or both would show.
                visibility: (interact?.id === id && loadedId === screen.id) || writing === id || stateOfKey(id, "hidden") ? "hidden" : undefined,
                pointerEvents: stateOfKey(id, "hidden") || stateOfKey(id, "locked") ? "none" : undefined,
                clipPath: clipOf(id, spot),
              } as React.CSSProperties}
              className={`absolute block text-left outline-none ${isPiece(id) ? "[&>span[aria-hidden]]:border-0 [&>span[aria-hidden]]:bg-transparent" : "overflow-hidden rounded-[calc(var(--r-device)*0.5)] bg-surface"} ${arrived(id) ? "" : "pointer-events-none"} ${glides(id) ? GLIDE : ""}`}
            >
              <ScreenSurface
                held={!probed || onOneApp(id, screen) || onBridge(id, screen)}
                pending={!!screen.pending}
                rank={() => nearView.current(id)}
                components={pieceComponent(id)}
                asCopies={asCopies}
                // A component made on the canvas, on the prototype's dev server: drawn from a copy (sharp at any zoom) that is read again whenever its code changes.
                follow={forkBase && pieceByKey(id)?.fork ? base.replace(/\/$/, "") : undefined}
                // One made on the canvas is plain markup: drawn from its file by the studio, with no page of it running (see `followMade`).
                made={cloud?.slug && pieceByKey(id)?.fork && pieceByKey(id)?.story ? { slug: cloud.slug, id: pieceByKey(id)!.story! } : undefined}
                // A flow's screen is copied at the height it has: pulled taller, it is read again at that height.
                copyHeight={pieceByKey(id)?.kind === "state" ? pageHeight(id) : 0}
                live={usingId === id || (!!inspect && inspectLive === id)}
                interactive={usingId === id}
                onLeave={() => setUsing(null)}
                registerCopy={(page) => {
                  stageWatch.current.get(id)?.();
                  stageWatch.current.delete(id);
                  if (page) {
                    copyPages.current.set(id, page);
                    if (isPiece(id)) requestAnimationFrame(() => applyFixed(id));
                    // A component made on the canvas is as big as its frame: its box follows it as it changes (more padding, longer words), while it is being
                    // edited too, not only once the code has it.
                    const stage = page.scope?.querySelector("[data-stage][data-studio-page]");
                    if (stage) {
                      // Made on the canvas (one made before this was kept learns it here, with every drawing and instance of it).
                      const drawing = pieceByKey(id);
                      const story = drawing?.story;
                      if (story && !drawing?.made) setPieces((all) => all.map((one) => (one.story === story && one.fork && !one.made ? { ...one, made: true } : one)));
                      // Its variants as its code has them (Claude may have added one, or taken one out): its set is made, or given a drawing for each, or loses one.
                      const values = variantsInCode(id);
                      if (story && drawing && drawing.fork && !drawing.instance && values) {
                        const drawn = drawingsOf(story).map(variantOf);
                        if (values.length !== drawn.length || values.some((value) => !drawn.includes(value)) || (values.length > 1 && !setOf(story))) drawSet(story, values, drawing);
                      }
                      // Measured again on the frame an edit is drawn on it (see `paintFrames`), whatever the edit changed; and, as a net for what changes it otherwise (a
                      // font arriving), whenever its top element's box does.
                      const measure = () => measurePiece(id);
                      const host = (page.scope as Document).body as Element | null;
                      host?.addEventListener("studio:painted", measure);
                      const watch = new ResizeObserver(measure);
                      if (stage.firstElementChild) watch.observe(stage.firstElementChild, { box: "border-box" });
                      stageWatch.current.set(id, () => {
                        watch.disconnect();
                        host?.removeEventListener("studio:painted", measure);
                      });
                    }
                  }
                  else copyPages.current.delete(id);
                  // The layers panel reads these pages, so it is told when one comes or goes.
                  requestAnimationFrame(() => setPagesSeen((n) => n + 1));
                }}
                known={pageHeights[id] !== undefined}
                onReady={() => {
                  setReadyIds((now) => (now.has(id) ? now : new Set(now).add(id)));
                  // The press that woke this screen for the handoff is made now that it is there.
                  const waiting = inspectWaiting.current;
                  const frame = frames.current.get(id);
                  const copy = copies.find((item) => item.id === id);
                  if (waiting?.id === id && frame && copy) {
                    inspectWaiting.current = null;
                    void inspectOn(copy, frame, waiting.x, waiting.y);
                  }
                  if (isPiece(id)) {
                    applyFixed(id);
                    measurePiece(id);
                    // A page on another address says its size when asked.
                    frames.current.get(id)?.contentWindow?.postMessage({ type: "studio:stage-size:ask" }, "*");
                  }
                  // Edits made before this page was there (its device switched on since) show on it too.
                  if (pickingNow.current?.busy) pickingNow.current.onPage();
                }}
                pageHeight={pageHeight(id)}
                onMeasured={(found) => setPageHeights((now) => (now[id] === found ? now : { ...now, [id]: found }))}
                register={(element) => {
                  if (element) return void frames.current.set(id, element);
                  frames.current.delete(id);
                  // Gone with its device: switched on again, it loads again, as a placeholder until it has.
                  setReadyIds((now) => without(now, id));
                }}
                src={srcOfScreen(screen, id)}
                scrolled={scrolledOf(id)}
                tap={scrolledOf(id) ? tapFrom(id)?.selector : undefined}
                device={on}
                replay={pieceByKey(id)?.kind === "state" ? pieceByKey(id)?.state?.steps : undefined}
                still={pieceByKey(id)?.kind === "state"}
                scroll={pieceByKey(id)?.kind === "state" ? pieceByKey(id)?.state?.scroll : undefined}
                onReplayed={(reached) => setUnreached((now) => (reached ? (now.has(id) ? without(now, id) : now) : now.has(id) ? now : new Set(now).add(id)))}
              />
              {fold && pageHeight(id) > on.height ? (
                <span aria-hidden style={{ top: on.height * SCREEN_SCALE }} className="pointer-events-none absolute inset-x-0 bottom-0 bg-surface opacity-50" />
              ) : null}
              {/* The line round a layer, over it and never in its way. A div: a placed layer's wrapper makes its direct spans clear. */}
              {pieceByKey(id)?.stroke ? <div aria-hidden className="pointer-events-none absolute inset-0" style={{ border: `${pieceByKey(id)!.strokeWidth ?? SCREEN_SCALE}px solid ${pieceByKey(id)!.stroke}`, borderRadius: pieceByKey(id)!.radius || undefined }} /> : null}
              {/* A text pointed at (and not selected) is marked by a line under it, at the baseline of its last line, not a box: the box is for when it is selected. A div, not a span: a placed layer's wrapper makes its direct spans clear. */}
              {hoverLayer === id && pieceByKey(id)?.kind === "text" && selected !== id && !bunch.copies.includes(id) ? (
                <div aria-hidden className="pointer-events-none absolute inset-x-0 bg-[var(--selection)]" style={{ top: heightOf(id) - (Number(pieceByKey(id)?.props.size) || 24) * 0.2 * SCREEN_SCALE, height: 1 / view.scale }} />
              ) : null}
              {/* A layer of the canvas's own over the page, so a swipe lands on the canvas and never on something that scrolls inside the screen, whatever address the page is on. */}
              {/* Not over the screen that is being used: that one takes the pointer itself. */}
              {usingId === id ? null : <span aria-hidden className="absolute inset-0" />}
            </button>
          );
        }) : null}
        {/* A flow screen's note, under it, at the size of the screen's own text: written on the canvas, read there. */}
        {revealed
          ? copies.map(({ id }) => {
              const piece = pieceByKey(id);
              if (piece?.kind !== "state" || stateOfKey(id, "hidden") || (!piece.story && noting !== id)) return null;
              const spot = at(id);
              const box = { left: spot.x, top: spot.y + heightOf(id) + FLOW_NOTE_GAP, width: widthOf(id), fontSize: NOTE_TEXT * SCREEN_SCALE, lineHeight: 1.5 } as React.CSSProperties;
              return noting === id ? (
                <textarea
                  key={`${id}-note`}
                  autoFocus
                  aria-label="Note"
                  placeholder="Add a note"
                  defaultValue={piece.story}
                  onFocus={(event) => event.currentTarget.setSelectionRange(event.currentTarget.value.length, event.currentTarget.value.length)}
                  onPointerDown={(event) => event.stopPropagation()}
                  onBlur={(event) => keepNote(id, event.currentTarget.value)}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === "Escape") {
                      event.currentTarget.value = piece.story;
                      event.currentTarget.blur();
                    }
                    if (event.key === "Enter" && (event.metaKey || event.ctrlKey)) event.currentTarget.blur();
                  }}
                  style={{ ...box, height: NOTE_ROOM, outline: `${1 / view.scale}px solid var(--selection)` }}
                  className="absolute m-0 block resize-none rounded-[var(--r-xs)] border-0 bg-surface p-1 text-foreground placeholder:text-foreground-muted"
                />
              ) : (
                <p key={`${id}-note`} style={box} className="pointer-events-none absolute m-0 select-none whitespace-pre-wrap break-words text-foreground-muted">
                  {piece.story}
                </p>
              );
            })
          : null}
        {writing && copyOf.has(writing) ? (
          <textarea
            key={writing}
            data-theme={pieceByKey(writing)?.props.theme === "dark" || pieceByKey(writing)?.props.theme === "light" ? String(pieceByKey(writing)?.props.theme) : undefined}
            autoFocus
            rows={1}
            wrap="off"
            aria-label="Text"
            defaultValue={String(pieces.find((piece) => copyKey("stage", piece.id) === writing)?.props.text ?? "")}
            ref={sizeField}
            onFocus={(event) => event.currentTarget.select()}
            onInput={(event) => sizeField(event.currentTarget)}
            onBlur={(event) => keepText(writing, event.currentTarget.value, { width: Math.ceil(event.currentTarget.offsetWidth) + 2, height: Math.ceil(event.currentTarget.offsetHeight) })}
            onKeyDown={(event) => {
              event.stopPropagation();
              if (event.key === "Escape" || (event.key === "Enter" && !event.shiftKey)) {
                event.preventDefault();
                event.currentTarget.blur();
              }
            }}
            onPointerDown={(event) => event.stopPropagation()}
            style={{ left: at(writing).x, top: at(writing).y, fontSize: Number(pieceByKey(writing)?.props.size) || 24, fontWeight: Number(pieceByKey(writing)?.props.weight) || 400, color: String(pieceByKey(writing)?.props.color ?? "#111111"), textAlign: (pieceByKey(writing)?.props.align as React.CSSProperties["textAlign"]) ?? "left", fontFamily: typeof pieceByKey(writing)?.props.fontFace === "string" && pieceByKey(writing)?.props.fontFace ? String(pieceByKey(writing)?.props.fontFace) : pieceByKey(writing)?.props.family === "diatype" ? "var(--font-diatype), \"ABC Diatype\", system-ui, sans-serif" : undefined, fontStyle: pieceByKey(writing)?.props.italic ? "italic" : undefined, lineHeight: (Number(pieceByKey(writing)?.props.lineHeight) || 130) / 100, letterSpacing: Number(pieceByKey(writing)?.props.letterSpacing) ? `${Number(pieceByKey(writing)?.props.letterSpacing) / 100}em` : 0, transform: `scale(${SCREEN_SCALE})`, transformOrigin: "top left", outline: `${2 / view.scale / SCREEN_SCALE}px solid var(--selection)`, borderRadius: 0 } as React.CSSProperties}
            className="absolute m-0 box-content block resize-none overflow-hidden whitespace-pre border-0 bg-transparent p-0 subpixel-antialiased font-[-apple-system,BlinkMacSystemFont,'Segoe_UI',system-ui,sans-serif] font-normal text-[#111]"
          />
        ) : null}
        {size && sheet && withSheet && !isolated ? <ComponentsFrame marks={sheet.marks} pages={Object.fromEntries(flow.screens.map((screen) => [screen.id, `${withParams(base, screen.params)}${Object.keys(screen.params).length ? "&" : "?"}${PREVIEW_QUERY}`]))} devices={devices} scale={SCREEN_SCALE} onSize={setSheetSize} left={flowWidth + GAP.x} /> : null}
      </div>

      {/*
        Sticky notes are drawn here, at the size they are on screen, and not inside the world that is scaled: a note in the world is a picture stretched, and soft in
        Safari however far in. Here its box, its words and its shadow are each set to the pixels they take, so they are as sharp as any text at every zoom.
      */}
      <StickiesLayer bunch={bunch} camera={camera} dropInto={dropInto} editingSticky={editingSticky} frameDown={frameDown} frameMove={frameMove} frameState={frameState} frameUp={frameUp} hover={hover} mine={mine} openMenu={openMenu} popping={popping} setEditingSticky={setEditingSticky} setHoverShape={setHoverShape} setShapes={setShapes} shape={shape} shapes={shapes} size={size} stickies={stickies} toScreen={toScreen} updateFrame={updateFrame} view={view} viewOnly={viewOnly} />

      {/* Isolated: says so, and is the way out. */}
      {isolated ? (
        <button
          type="button"
          onClick={leaveIsolation}
          className="pointer-events-auto fixed left-1/2 top-16 z-[var(--z-raised)] flex -translate-x-1/2 items-center gap-2 rounded-[var(--r-full)] border border-border bg-surface px-3 py-1.5 text-11 font-medium text-foreground shadow-floating transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-hover"
        >
          <span aria-hidden className="size-2 shrink-0 rounded-full bg-[var(--fork)]" />
          {basePiece?.label ?? "Fork"} on its own
          <span className="text-foreground-muted">Esc</span>
        </button>
      ) : null}
      {/* An element being pulled out: its outline follows the pointer, and once it is let go it pulses where it will be while it is taken out. */}
      {pulling ? (
        <span aria-hidden style={{ left: pulling.x, top: pulling.y, width: pulling.width, height: pulling.height }} className={`pointer-events-none fixed z-[var(--z-raised)] ${pulling.busy ? "pulse-soft" : ""}`}>
          {/* Lifted it grows round where it is held; let go of, it is put down, and the piece takes its place once it is made. */}
          <span
            style={{ transformOrigin: `${pulling.grip.x * 100}% ${pulling.grip.y * 100}%` }}
            className={`absolute inset-0 rounded-[var(--r-xs)] border-2 border-dashed border-[var(--fork)] bg-[var(--fork-muted)] shadow-floating ${pulling.busy ? "pull-drop" : "pull-lift"}`}
          />
        </span>
      ) : null}
      {/* While the pages load: a quiet loader in the middle, which gives way as they arrive. */}
      <CanvasLoader loadingScreens={loadingScreens} saying={saying} />

      {placing ? (
        <div
          onClick={(event) => void place(event)}
          onPointerMove={(event) => point({ x: event.clientX, y: event.clientY })}
          onPointerLeave={() => point(null)}
          className="absolute inset-0 cursor-crosshair"
        />
      ) : null}

      {/* Everything drawn over the screens fades in with them, and the pins with it. */}
      <div data-ready={revealed ? "" : undefined} className="fade-in pointer-events-none absolute inset-0">
      <CameraLayer follow level={(scale) => (labelled(scale) ? "1" : "0")} camera={camera} render={() => { const arrows = arrowsNow(); const measured = measuredNow(); return (<>
      {size ? (
        <>
          <svg aria-hidden width={size.width} height={size.height} className="pointer-events-none absolute inset-0 text-foreground-subtle">
            <defs>
              <marker id="flow-arrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="8" markerHeight="8" orient="auto-start-reverse">
                <path d="M1 1.5 9 5 1 8.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
              </marker>
            </defs>
            {(isolated ? [] : arrows).map((arrow) => (
              <path
                key={arrow.key}
                d={arrow.path}
                fill="none"
                stroke={arrow.active ? "var(--foreground)" : "currentColor"}
                strokeWidth="1.5"
                markerEnd="url(#flow-arrow)"
                style={{ color: arrow.active ? "var(--foreground)" : undefined }}
              />
            ))}
          </svg>

          {(isolated ? [] : arrows).map((arrow) =>
            arrow.label && labelled() ? (
              <span
                key={`${arrow.key}-label`}
                style={{ left: arrow.mid.x, top: arrow.mid.y }}
                className="[transform:scale(calc(1/var(--k,1)))] pointer-events-none absolute max-w-48 -translate-x-1/2 -translate-y-1/2 truncate rounded-[var(--r-full)] bg-surface px-2.5 py-1 text-11 text-foreground-muted"
              >
                {arrow.label}
              </span>
            ) : null,
          )}

          {guides.map((guide, index) => {
            const from = guide.axis === "x" ? toScreen(guide.at, guide.from) : toScreen(guide.from, guide.at);
            const to = guide.axis === "x" ? toScreen(guide.at, guide.to) : toScreen(guide.to, guide.at);
            return (
              <span
                key={`guide-${index}`}
                aria-hidden
                style={guide.axis === "x" ? { left: from.x - 0.5, top: from.y, width: 1, height: to.y - from.y } : { left: from.x, top: from.y - 0.5, width: to.x - from.x, height: 1 }}
                className="pointer-events-none absolute bg-[var(--guide)]"
              />
            );
          })}
          {measured?.pointed ? (
            <span
              aria-hidden
              style={{ left: toScreen(measured.pointed.x, measured.pointed.y).x, top: toScreen(measured.pointed.x, measured.pointed.y).y, width: measured.pointed.width * view.scale, height: measured.pointed.height * view.scale }}
              className="pointer-events-none absolute border border-[var(--guide)]"
            />
          ) : null}
          {[...(measured?.spans ?? []), ...gapSpans].map((span, index) => {
            const a = toScreen(span.x1, span.y1);
            const b = toScreen(span.x2, span.y2);
            const across = span.y1 === span.y2;
            const cap = "pointer-events-none absolute bg-[var(--guide)]";
            return (
              <Fragment key={`measure-${index}`}>
                <span aria-hidden style={across ? { left: a.x, top: a.y - 0.5, width: b.x - a.x, height: 1 } : { left: a.x - 0.5, top: a.y, width: 1, height: b.y - a.y }} className={cap} />
                <span aria-hidden style={across ? { left: a.x - 0.5, top: a.y - 4, width: 1, height: 8 } : { left: a.x - 4, top: a.y - 0.5, width: 8, height: 1 }} className={cap} />
                <span aria-hidden style={across ? { left: b.x - 0.5, top: b.y - 4, width: 1, height: 8 } : { left: b.x - 4, top: b.y - 0.5, width: 8, height: 1 }} className={cap} />
                <span
                  style={{ left: (a.x + b.x) / 2, top: (a.y + b.y) / 2 }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-[var(--r-sm)] bg-[var(--guide)] px-1.5 py-0.5 text-11 font-medium tabular-nums text-[var(--guide-foreground)]"
                >
                  {Math.round(span.length / SCREEN_SCALE)}
                </span>
              </Fragment>
            );
          })}
          {(isolated ? [] : shapes).map((one) => {
            // Only a top-level frame is named on the canvas; what is in one is named in the layers. A section is not a frame to name things by: what is in one stays top level.
            // A sticky note isn't named: it says what it says, and who by.
            if ((one.parent && !byId.get(one.parent)?.section) || one.shape === "sticky" || frameState(one.id, "hidden")) return null;
            if (!labelled() && renaming !== one.id) return null;
            const spot = toScreen(one.x, one.y);
            // Double-clicked, the name is a field, right where it is.
            if (renaming === one.id)
              return (
                <input
                  key={`${one.id}-name`}
                  autoFocus
                  aria-label="Frame name"
                  defaultValue={one.name}
                  onFocus={(event) => event.target.select()}
                  onPointerDown={(event) => event.stopPropagation()}
                  onBlur={(event) => {
                    const name = event.target.value.trim();
                    if (name && name !== one.name) renameLayer(one.id, name);
                    setRenaming(null);
                  }}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key === "Escape") {
                      event.currentTarget.value = one.name;
                      event.currentTarget.blur();
                    }
                  }}
                  style={{ left: spot.x, top: spot.y - 24, width: Math.max(96, Math.min(one.width * view.scale, 240)) }}
                  className="pointer-events-auto absolute h-5 rounded-[var(--r-xs)] bg-surface px-1 text-11 font-medium text-foreground outline-none ring-1 ring-[var(--selection)]"
                />
              );
            // A recorded flow's section is locked, and its name is not a handle: it is named, and Play and Focus are beside it, small, outside the section's top left.
            if (one.section && pieces.some((piece) => piece.parent === one.id && piece.kind === "state"))
              return (
                <div key={`${one.id}-name`} style={{ left: spot.x, top: spot.y - 32, maxWidth: Math.max(120, one.width * view.scale) }} className="[transform:scale(calc(1/var(--k,1)))] [transform-origin:0_100%] pointer-events-none absolute flex items-center gap-1">
                  <span
                    onPointerDown={(event) => frameDown(event, one)}
                    onPointerUp={frameUp}
                    onContextMenu={(event) => openMenu(event, { frame: one.id })}
                    onPointerEnter={() => setHoverShape(one.id)}
                    onPointerLeave={() => setHoverShape((now) => (now === one.id ? null : now))}
                    className={`min-w-0 select-none truncate rounded-[var(--r-lg)] bg-surface-inset px-2.5 py-1 text-11 font-medium leading-4 ${placing || framing ? "pointer-events-none" : "pointer-events-auto cursor-default"} ${shape === one.id || bunch.frames.includes(one.id) ? "text-foreground" : "text-foreground-muted"}`}
                  >
                    {one.name}
                  </span>
                  <div onPointerDown={(event) => event.stopPropagation()} className="pointer-events-auto flex shrink-0 items-center">
                    <IconButton label="Play flow" variant="ghost" size="sm" tooltipSide="above" onClick={() => playFlow(one)}>
                      <PlayIcon className="size-3" />
                    </IconButton>
                    <IconButton label="Focus flow" variant="ghost" size="sm" tooltipSide="above" onClick={() => setViewing({ at: Date.now(), section: one })}>
                      <ExpandIcon className="size-3" />
                    </IconButton>
                  </div>
                </div>
              );
            return (
              <Fragment key={`${one.id}-name`}>
              <span
                onPointerDown={(event) => frameDown(event, one)}
                onPointerMove={(event) => frameMove(event, one)}
                onPointerUp={frameUp}
                onContextMenu={(event) => openMenu(event, { frame: one.id })}
                // Pointing at the name is pointing at the frame: it is outlined as it is when its own body is pointed at.
                onPointerEnter={() => setHoverShape(one.id)}
                onPointerLeave={() => setHoverShape((now) => (now === one.id ? null : now))}
                onDoubleClick={() => !viewOnly && !one.locked && setRenaming(one.id)}
                style={{ left: spot.x, top: spot.y - (one.section ? 30 : 22), maxWidth: Math.max(60, one.width * view.scale) }}
                className={`[transform:scale(calc(1/var(--k,1)))] [transform-origin:0_100%] absolute select-none truncate text-11 font-medium ${one.section ? "rounded-[var(--r-lg)] bg-surface-inset px-2.5 py-1 leading-4" : ""} ${placing || framing || one.locked ? "pointer-events-none" : "pointer-events-auto cursor-default"} ${one.set ? "text-[var(--component)]" : shape === one.id || bunch.frames.includes(one.id) ? "text-foreground" : "text-foreground-muted"}`}
              >
                {one.name}
              </span>
              </Fragment>
            );
          })}
          {!viewOnly && !framing && !placing && !texting && !bunch.copies.length && !bunch.frames.length
            ? (() => {
                const frame = shape ? shapes.find((one) => one.id === shape) : undefined;
                // The size, under it: each side its number, and `Hug` or `Fill` after it where that is how it is sized.
                const sizeLabel = (area: Area, modes: ["fixed" | "hug" | "fill", "fixed" | "hug" | "fill"]) => modes.map((mode, at) => `${Math.round((at ? area.height : area.width) / SCREEN_SCALE)}${mode === "hug" ? " Hug" : mode === "fill" ? " Fill" : ""}`).join(" × ");
                if (frame && isFlow(frame)) return null;
                if (frame) return handlesFor(frame.id, false, frame, false, (handle) => fitFrame(frame.id, handle), sizeLabel(frame, frame.shape ? ["fixed", "fixed"] : [frameMode(frame, "width"), frameMode(frame, "height")]), undefined, frame.shape === "sticky");
                const sized = selected && !picked && pieces.find((piece) => copyKey("stage", piece.id) === selected);
                if (!sized || !copyOf.has(selected!)) return null;
                // A component made on the canvas is sized by its frame's own handles (in its code), not by a size the canvas would put over it.
                if (isMaster(sized) && madeHere(selected!)) return null;
                const spot = at(selected!);
                const area = resizeDraft ?? { x: spot.x, y: spot.y, width: widthOf(selected!), height: heightOf(selected!) };
                const filling = (side: "width" | "height") => sized.sizing?.[side] === "fill";
                const modes: ["fixed" | "hug" | "fill", "fixed" | "hug" | "fill"] =
                  sized.kind === "text"
                    ? [filling("width") ? "fill" : sized.props.w ? "fixed" : "hug", "hug"]
                    : sized.kind
                      ? [filling("width") ? "fill" : "fixed", filling("height") ? "fill" : "fixed"]
                      : [filling("width") ? "fill" : sized.fixedWidth ? "fixed" : "hug", filling("height") ? "fill" : sized.fixedHeight ? "fixed" : "hug"];
                return handlesFor(selected!, true, area, sized.kind === "text", sized.kind === "text" ? () => fitWords(selected!) : sized.kind === "state" ? () => expandScreen(selected!) : !sized.kind ? (handle) => hugComponent(selected!, handle) : undefined, sizeLabel(area, modes), sized.kind ? "var(--selection)" : sized.fork ? "var(--fork)" : "var(--component)");
              })()
            : null}
          {/* The prototype's own screens are named Screens once there are Flows beside them: the screens are what the prototype is, a flow is a path someone recorded through it. */}
          {revealed && shapes.some((one) => isFlow(one))
            ? (() => {
                const map = copies.filter(({ id }) => !isPiece(id) && placed.has(id));
                if (!map.length) return null;
                const spot = toScreen(Math.min(...map.map(({ id }) => at(id).x)), Math.min(...map.map(({ id }) => at(id).y)));
                return (
                  <span aria-hidden style={{ left: spot.x, top: spot.y - 56 }} className="pointer-events-none absolute select-none rounded-[var(--r-lg)] bg-surface-inset px-2.5 py-1 text-11 font-medium leading-4 text-foreground-muted">
                    Screens
                  </span>
                );
              })()
            : null}
          {/* A component, or the master of a fork, wears a mark where a frame has its name: filled, in violet or orange. Its instances don't, which is how the main is told. */}
          {copies.map(({ id }) => {
            const piece = pieceByKey(id);
            if (!revealed || !piece || piece.kind || piece.hidden || !inIsolation(id)) return null;
            const main = !piece.instance;
            const temporary = id.includes("~");
            const spot = toScreen(at(id).x, at(id).y);
            // Sixteen at most, so zooming in never makes it bigger; it follows the zoom out to ten, where it can still be read. The glyph is half of it.
            const size = Math.min(16, Math.max(10, 16 * view.scale));
            return (
              <Fragment key={`${id}-mark`}>
                {main ? (
                  <span
                    role="img"
                    aria-label={piece.fork && !piece.made ? "Fork" : "Component"}
                    style={{ left: spot.x, top: spot.y - 6 - size, width: size, height: size }}
                    className={`pointer-events-none absolute grid place-items-center rounded-[var(--r-xs)] text-[var(--mark-foreground)] ${piece.fork && !piece.made ? "bg-[var(--fork)]" : "bg-[var(--component)]"}`}
                  >
                    <span style={{ width: Math.round(size / 2), height: Math.round(size / 2) }} className="grid [&>svg]:size-full">
                      <ComponentIcon />
                    </span>
                  </span>
                ) : null}
                {/* Its name, beside the mark, where a frame has its own: a handle as a frame's is, and double-clicked a field. Isolated, the width is what is said instead. */}
                {!isolated && (labelled() || renaming === id)
                  ? (() => {
                      const left = spot.x + (main ? size + 4 : 0) + (piece.fork && !piece.made && !temporary ? size + 4 : 0);
                      if (renaming === id)
                        return (
                          <input
                            key={`${id}-name`}
                            autoFocus
                            aria-label="Component name"
                            defaultValue={piece.label}
                            onFocus={(event) => event.target.select()}
                            onPointerDown={(event) => event.stopPropagation()}
                            onBlur={(event) => {
                              const name = event.target.value.trim();
                              if (name && name !== piece.label) renameLayer(id, name);
                              setRenaming(null);
                            }}
                            onKeyDown={(event) => {
                              event.stopPropagation();
                              if (event.key === "Enter") event.currentTarget.blur();
                              if (event.key === "Escape") {
                                event.currentTarget.value = piece.label;
                                event.currentTarget.blur();
                              }
                            }}
                            style={{ left, top: spot.y - 24, width: Math.max(96, Math.min(widthOf(id) * view.scale, 240)) }}
                            className="pointer-events-auto absolute h-5 rounded-[var(--r-xs)] bg-surface px-1 text-11 font-medium text-foreground outline-none ring-1 ring-[var(--selection)]"
                          />
                        );
                      return (
                        <span
                          key={`${id}-name`}
                          onDoubleClick={() => !viewOnly && !piece.locked && setRenaming(id)}
                          onPointerDown={(event) => grab(event, id)}
                          onContextMenu={(event) => openMenu(event, { copy: id })}
                          onPointerEnter={(event) => !event.buttons && setHoverLayer(id)}
                          onPointerLeave={() => setHoverLayer((now) => (now === id ? null : now))}
                          style={{ left, top: spot.y - 6 - size, height: size, maxWidth: Math.max(60, widthOf(id) * view.scale - (left - spot.x)) }}
                          className={`absolute flex select-none items-center truncate text-11 font-medium ${placing || piece.locked ? "pointer-events-none" : "pointer-events-auto cursor-grab"} ${piece.fork && !piece.made ? "text-[var(--fork)]" : "text-[var(--component)]"}`}
                        >
                          <span className="truncate">{piece.label}</span>
                        </span>
                      );
                    })()
                  : null}
                {/* Isolated, each width says which it is. */}
                {isolated ? (
                  <span style={{ left: spot.x + (main ? size + 4 : 0) + (piece.fork && !temporary ? 2 * (size + 4) : 0), top: spot.y - 6 - size, height: size }} className="pointer-events-none absolute flex items-center text-11 tabular-nums text-foreground-muted">
                    {piece.width}
                  </span>
                ) : null}
                {/* A fork runs: this lets it be used, to open an accordion or press a tab, and then let go of to edit what that shows. Its own, so nothing else on the canvas stops being editable. */}
                {piece.fork && !piece.made && !temporary ? (
                  <button
                    type="button"
                    aria-label={usingId === id ? "Stop interacting" : "Interact"} title={usingId === id ? "Stop interacting (⌘I)" : "Interact (⌘I)"}
                    aria-pressed={usingId === id}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => {
                      setSelected(id);
                      setUsing(usingId === id ? null : id);
                    }}
                    style={{ left: spot.x + (main ? size + 4 : 0), top: spot.y - 6 - size, width: size, height: size }}
                    className={`pointer-events-auto absolute grid place-items-center rounded-[var(--r-xs)] border border-[var(--fork)] transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${usingId === id ? "bg-[var(--fork)] text-[var(--mark-foreground)]" : "text-[var(--fork)] hover:bg-[var(--fork-muted)]"}`}
                  >
                    <span style={{ width: Math.round(size / 2), height: Math.round(size / 2) }} className="grid [&>svg]:size-full">
                      {usingId === id ? <StopIcon /> : <PlayIcon />}
                    </span>
                  </button>
                ) : null}
                {/* Isolate: this one on its own, at every width it is built for. */}
                {piece.fork && !piece.made && !temporary ? (
                  <button
                    type="button"
                    aria-label={isolated ? "Leave isolation" : "Isolate"}
                    aria-pressed={!!isolated}
                    onPointerDown={(event) => event.stopPropagation()}
                    onClick={() => (isolated ? leaveIsolation() : enterIsolation(id))}
                    style={{ left: spot.x + (main ? size + 4 : 0) + size + 4, top: spot.y - 6 - size, width: size, height: size }}
                    className={`pointer-events-auto absolute grid place-items-center rounded-[var(--r-xs)] border border-[var(--fork)] transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${isolated ? "bg-[var(--fork)] text-[var(--mark-foreground)]" : "text-[var(--fork)] hover:bg-[var(--fork-muted)]"}`}
                  >
                    <span style={{ width: Math.round(size / 2), height: Math.round(size / 2) }} className="grid [&>svg]:size-full">
                      <IsolateIcon />
                    </span>
                  </button>
                ) : null}
              </Fragment>
            );
          })}
          {copies.map(({ id, screen, device: on }) => {
            // A placeholder has its name too.
            const stateScreen = pieceByKey(id)?.kind === "state";
            if (!revealed || (isPiece(id) && !stateScreen) || isolated) return null;
            if (!labelled() && renaming !== id) return null;
            const spot = toScreen(at(id).x, at(id).y);
            // A kept state's name is a field, right where it is, when it has just been kept or is double-clicked.
            if ((stateScreen || frameName(id, screen)) && renaming === id)
              return (
                <input
                  key={`${id}-name`}
                  autoFocus
                  aria-label="Screen name"
                  defaultValue={screen.name}
                  onFocus={(event) => event.target.select()}
                  onPointerDown={(event) => event.stopPropagation()}
                  onBlur={(event) => {
                    const name = event.target.value.trim();
                    if (name && name !== screen.name) {
                      if (stateScreen) renameLayer(id, name);
                      else void renameFrame(screen.id, name);
                    }
                    setRenaming(null);
                  }}
                  onKeyDown={(event) => {
                    event.stopPropagation();
                    if (event.key === "Enter") event.currentTarget.blur();
                    if (event.key === "Escape") {
                      event.currentTarget.value = screen.name;
                      event.currentTarget.blur();
                    }
                  }}
                  style={{ left: spot.x, top: spot.y - 24, width: Math.max(96, Math.min(widthOf(id) * view.scale, 240)) }}
                  className="pointer-events-auto absolute h-5 rounded-[var(--r-xs)] bg-surface px-1 text-11 font-medium text-foreground outline-none ring-1 ring-[var(--selection)]"
                />
              );
            // The name is a handle too: pressed, it selects its screen and moves it.
            return (
              <span
                key={`${id}-name`}
                data-screen-name
                onDoubleClick={() => (stateScreen || frameName(id, screen)) && !viewOnly && setRenaming(id)}
                onPointerDown={(event) => {
                  // ⌥ on the name of the prototype's frame: a copy of it in code, as a variant (⌥ on the page itself pulls an element out).
                  if (event.altKey && frameVariants && !viewOnly && !isPiece(id) && !screen.pending) {
                    event.stopPropagation();
                    event.preventDefault();
                    // Carried first and made when it is let go of, so it can be seen and dropped (or let go of where it started to leave it).
                    drag.current = { x: event.clientX, y: event.clientY, from: camera.target, moved: false, pan: false, copyFrame: { copyId: id, screenId: screen.id } };
                    return;
                  }
                  grab(event, id);
                }}
                onContextMenu={(event) => openMenu(event, { copy: id })}
                // Pointing at the name is pointing at the screen: it is outlined as it is when its row in the layers is pointed at.
                onPointerEnter={(event) => !event.buttons && setHoverLayer(id)}
                onPointerLeave={() => setHoverLayer((now) => (now === id ? null : now))}
                style={{ left: spot.x, top: spot.y - 22, maxWidth: Math.max(60, widthOf(id) * view.scale) }}
                className={`[transform:scale(calc(1/var(--k,1)))] [transform-origin:0_100%] absolute flex select-none items-center gap-1.5 text-11 font-medium ${placing ? "pointer-events-none" : "pointer-events-auto cursor-grab"} ${selected === id ? "text-foreground" : "text-foreground-muted"}`}
              >
                {/* With several devices on, each copy says which it is. */}
                <span className="truncate">{devices.length > 1 && !stateScreen ? `${screen.name} · ${on.name}` : screen.name}</span>
                {/* Which a screen is, when switched on in the prototype's name menu (a debugging aid): green is a copy (nothing running), red a page that is running. */}
                {kindLabels && !isComponentPiece(id) && pieceByKey(id)?.kind !== "text" ? (
                  <span className={`shrink-0 rounded-[var(--r-xs)] px-1 text-11 font-medium leading-4 ${copyPages.current.has(id) ? "bg-success text-success-foreground" : "bg-destructive text-destructive-foreground"}`}>
                    {copyPages.current.has(id) ? "Copy" : "Live"}
                  </span>
                ) : null}
                {/* As a fork's: the screen runs, to be used in place, and is let go of to pick from it again. */}
                <button
                  type="button"
                  aria-label={usingId === id ? "Stop interacting" : "Interact"} title={usingId === id ? "Stop interacting (⌘I)" : "Interact (⌘I)"}
                  aria-pressed={usingId === id}
                  onPointerDown={(event) => event.stopPropagation()}
                  onClick={() => {
                    setSelected(id);
                    setUsing(usingId === id ? null : id);
                  }}
                  className={`grid size-4 shrink-0 cursor-default place-items-center rounded-[var(--r-xs)] border border-border transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] ${usingId === id ? "bg-accent text-accent-foreground" : "text-foreground-muted hover:bg-surface-inset hover:text-foreground"}`}
                >
                  <span className="grid size-2 [&>svg]:size-full">{usingId === id ? <StopIcon /> : <PlayIcon />}</span>
                </button>
                {stateScreen && unreached.has(id) ? (
                  <span title="What it presses isn't on the page any more: use the screen it began from and keep the state again." className="shrink-0 text-11 font-normal text-destructive">
                    Couldn&apos;t reach this state
                  </span>
                ) : null}
                {ready?.(screen.id) ? (
                  <span role="img" aria-label="Ready for dev" title="Ready for dev" className="grid size-4 shrink-0 place-items-center rounded-[var(--r-xs)] bg-success text-success-foreground">
                    <CodeIcon className="size-3" />
                  </span>
                ) : null}
              </span>
            );
          })}
        </>
      ) : null}

      {size && comments && visible ? (
        <div className="absolute inset-0">
          {found
            .filter((item) => item.key !== "draft")
            .map((item) => {
              const comment = comments.list.find((entry) => entry.id === item.id);
              const point = onCanvas(item.copyId, item.spot);
              if (!comment) return null;
              return (
                <Pin
                  key={item.key}
                  comment={comment}
                  left={point.x}
                  top={point.y}
                  selected={comments.focus?.id === comment.id}
                  onClick={() => {
                    const opening = comments.focus?.id !== comment.id;
                    tapped.current = opening ? comment.id : null;
                    setPinOn(opening ? { id: comment.id, copyId: item.copyId } : null);
                    comments.onFocus(opening ? comment.id : null);
                  }}
                />
              );
            })}
          {(() => {
            // Each screen's notes go down its right side in the order of their dots, pushed down where they would overlap.
            const bottoms = new Map<string, number>();
            return found
              .flatMap((item) => {
                const note = comments.notes.find((entry) => entry.id === item.id);
                return note && item.key !== "draft" ? [{ item, note, point: onCanvas(item.copyId, item.spot) }] : [];
              })
              .sort((a, b) => a.point.y - b.point.y)
              .map(({ item, note, point }) => {
                const scale = noteScale(view.scale * SCREEN_SCALE);
                const open = longNotes.has(note.id);
                const top = Math.max(point.y - 16 * scale, (bottoms.get(item.copyId) ?? -Infinity) + 8 * scale);
                bottoms.set(item.copyId, top + noteHeight(note.text, open) * scale);
                return (
                  <NoteMark
                    key={item.key}
                    note={note}
                    from={point}
                    edge={toScreen(at(item.copyId).x + widthOf(item.copyId), 0).x}
                    top={top}
                    scale={scale}
                    expanded={open}
                    selected={comments.focus?.id === note.id}
                    onEdit={(text) => comments.onEditNote(note, text)}
                    onExpand={() => setLongNotes((now) => (open ? new Set([...now].filter((id) => id !== note.id)) : new Set(now).add(note.id)))}
                    onOpen={() => {
                      // Tapped again, it is let go of; otherwise it is selected, already in view, so the canvas stays as it is.
                      if (comments.focus?.id === note.id) return comments.onFocus(null);
                      tapped.current = note.id;
                      comments.onOpenNote(note);
                    }}
                  />
                );
              });
          })()}
          {draft && draftAt ? <DraftPin left={onCanvas(draftAt.copyId, draftAt.spot).x} top={onCanvas(draftAt.copyId, draftAt.spot).y} /> : null}
          {/* Not while a comment is being written: its pin marks the spot then. */}
          {placing && target && !draft ? outline("target", target.copyId, target.box) : null}
        </div>
      ) : null}
      {size && inspected && copyOf.has(inspected.copyId) ? (
        <div className="pointer-events-none absolute inset-0">
          {outline("inspected", inspected.copyId, inspected.box, true)}
          {echoes.filter((item) => item.key === inspected.id && copyOf.has(item.copyId)).map((item) => outline(`echo-${item.copyId}`, item.copyId, item.box, true))}
        </div>
      ) : null}
      {/* Where the version can be edited: the element under the pointer, and the one selected, marked the same way. */}
      {size && selecting ? (
        // Content has a colour of its own: everything outlined or typed in while writing copy takes it, as Design takes blue.
        <div className="absolute inset-0" style={writeOn ? ({ "--selection": "var(--content)", "--pin-target-edge": "var(--content)", "--selection-highlight": "var(--content-highlight)" } as React.CSSProperties) : undefined}>
          {writeOn && content && writeTyping && copyOf.has(writeTyping.copyId)
            ? (() => {
                const { box } = writeTyping.part;
                const corner = onCanvas(writeTyping.copyId, { x: box.left, y: box.top });
                const scale = SCREEN_SCALE * view.scale;
                return (
                  <TextInPlace
                    part={writeTyping.part}
                    frame={frames.current.get(writeTyping.copyId)}
                    scope={copyPages.current.get(writeTyping.copyId)?.scope}
                    left={corner.x}
                    top={corner.y}
                    width={box.width * scale}
                    height={box.height * scale}
                    scale={scale}
                    onDone={(text) => {
                      const done = writeTyping.where;
                      setWriteTyping(null);
                      if (text !== null) content.onType(done, text);
                    }}
                  />
                );
              })()
            : null}
          {picked && !writing ? outline("picked", picked.copyId, picked.part.box, !!(picked.part.component || picked.part.inside || isComponentPiece(picked.copyId))) : null}
          {/* A component made on the canvas is code that is drawn: what is picked in it is resized by its handles. */}
          {picked && !writing && !viewOnly && picking?.onStyles && pieceByKey(picked.copyId)?.fork && isMaster(pieceByKey(picked.copyId)) ? partHandles(picked.copyId, picked.part) : null}
          {alsoPicked.filter((item) => copyOf.has(item.copyId)).map((item) => outline(`also-${item.key}`, item.copyId, item.box, item.component))}
          {picked ? echoes.filter((item) => item.key === picked.part.selector && copyOf.has(item.copyId)).map((item) => outline(`echo-${item.copyId}`, item.copyId, item.box, !!(picked.part.component || picked.part.inside || isComponentPiece(picked.copyId)))) : null}
          {rowBox && !writing ? outline("row", rowBox.copyId, rowBox.box, rowBox.box.component) : null}
          {target && !writing ? outline("target", target.copyId, target.box, target.box.component) : null}
          {typing
            ? (() => {
                // Where the words are now, if the part being typed over is the one selected, which is kept up to date.
                const { box } = picked && picked.part.selector === typing.part.selector && picked.copyId === typing.copyId && typing.part.node === undefined ? picked.part : typing.part;
                const corner = onCanvas(typing.copyId, { x: box.left, y: box.top });
                const scale = SCREEN_SCALE * view.scale;
                return (
                  <TextInPlace
                    part={typing.part}
                    frame={frames.current.get(typing.copyId)}
                    scope={copyPages.current.get(typing.copyId)?.scope}
                    left={corner.x}
                    top={corner.y}
                    width={box.width * scale}
                    height={box.height * scale}
                    scale={scale}
                    // An instance's prop changes when the words are let go of, not at each letter: it draws the page again, and that would take the box being typed in with it.
                    onLive={(text) => (typing.prop || isComponentPiece(typing.copyId) ? undefined : picking?.onText(typing.part, text))}
                    onDone={(text) => {
                      setTyping(null);
                      const instanceOf = pieceByKey(typing.copyId);
                      if (text !== null && !typing.prop && instanceOf?.fork && instanceOf.instance && instanceOf.story && cloud?.slug && typing.part.loc) {
                        // An instance of a component made on the canvas: its words become one of the component's props (in its code), and this instance says its own.
                        // Meanwhile they are shown where they were typed; if they can't be a prop they stay that way, on this instance only.
                        const { copyId, part } = typing;
                        setPieceText(copyId, part.selector, text);
                        void exposeWords(cloud.slug, instanceOf.story, part.loc!, part.text ?? "").then((made) => {
                          if ("error" in made) return picking?.onRefuse?.(made.error);
                          setPieces((all) => all.map((one) => (copyKey("stage", one.id) !== copyId ? one : { ...one, props: { ...one.props, [made.name]: text }, texts: Object.fromEntries(Object.entries(one.texts ?? {}).filter(([selector]) => selector !== part.selector)) })));
                        });
                      } else if (text !== null) {
                        if (typing.prop) setPieceProp(typing.copyId, typing.prop, text);
                        else if (isComponentPiece(typing.copyId)) setPieceText(typing.copyId, typing.part.selector, text);
                        else picking?.onText(typing.part, text);
                      }
                    }}
                  />
                );
              })()
            : null}
        </div>
      ) : null}
      </>); }} />
      </div>

      <CommentsLayer camera={camera} comments={comments} copyOf={copyOf} draft={draft} draftAt={draftAt} inWindow={inWindow} onCanvas={onCanvas} openAt={openAt} openComment={openComment} retry={retry} setDraft={setDraft} setRetry={setRetry} setups={setups} visible={visible} />

      {/* One card at the top right: the zoom, play and share, and under them the properties of whatever is selected. */}
      <PropertiesCard componentProps={componentProps} alignSelected={alignSelected} at={at} bunch={bunch} cardWidth={cardWidth} cloud={cloud} copyOf={copyOf} detachInstance={detachInstance} docked={docked} editComponent={editComponent} exportBox={exportBox} fillWith={fillWith} forkPiece={forkPiece} frameSelected={frameSelected && !devSet} grouped={grouped} hasProperties={hasProperties} modePiece={modePiece} multi={multi} optionsOf={optionsOf} page={page} pieces={pieces} pinLayer={pinLayer} propsShown={propsShown} realBox={realBox} replaceImage={replaceImage} resizeCardRef={resizeCard} roomToFill={roomToFill} selected={selected} selectedPiece={selectedPiece} setCardWidth={setCardWidth} setOffsets={setOffsets} setPage={setPage} setPieces={setPieces} shape={shape} shapes={shapes} showVariant={showVariant} showsPage={showsPage} sideFull={sideFull} sidePanel={sidePanel} sizePiece={sizePiece} styleText={styleText} topRight={topRight} uiHidden={uiHidden} updateFrame={updateFrame} variants={variants} />


      {/* A screen opened to be used: it grows from where it stood into the middle of the canvas, over a blurred scrim, with Done above it. The selected screen's page is kept ready here, out of sight, so opening it shows no loading. */}
      <InteractOverlay base={base} closeInteract={closeInteract} controls={controls} copyOf={copyOf} copyToCanvas={copyToCanvas} fit={fit} inApp={inApp} interact={interact} loadedId={loadedId} picking={picking} previewControls={previewControls} previewFrame={previewFrame} previewOptions={previewOptions} scrolledDown={scrolledDown} setLoadedId={setLoadedId} setPreviewOptions={setPreviewOptions} setScrolledDown={setScrolledDown} shownId={shownId} size={size} standing={standing} stopWatching={stopWatching} viewOnly={viewOnly} zoom={zoom} />
      {deletingSet ? (
        <DialogForm
          title={`Delete “${deletingSet.name}”?`}
          description="The component is deleted: its variants and its instances go from the canvas, and its folder moves to the Trash."
          submitLabel="Delete"
          busyLabel="Deleting…"
          destructive
          onClose={() => setDeletingSet(null)}
          onSubmit={() => deleteComponent(deletingSet)}
        />
      ) : null}
      <DrawingPreviews addFrame={addFrame} addShape={addShape} addText={addText} finishPath={finishPath} framing={framing} lasso={lasso} penAt={penAt} penned={penned} pulledTo={pulledTo} setFraming={setFraming} setPenAt={setPenAt} setPenned={setPenned} setSketch={setSketch} shaping={shaping} sketch={sketch} texting={texting} />
      {/* One card at the top left: the version, closing the canvas and the layers button, and under them the layers when open. */}
      <LayersCard components={componentRows} stage={cloud?.slug ? { slug: cloud.slug, base: pushedBase ?? forkBase, built: !!pushedBase } : undefined} flows={flowRows} onOpenFlow={openFlow} renameAsk={renameAsk} docked={docked} hover={hover} hoverRow={hoverRow} layerRows={layerRows} layersOpen={layersOpen} layersWidth={layersWidth} moveLayer={moveLayer} renameLayer={renameLayer} resizeLayersRef={resizeLayers} selectLayer={async (row, shift) => {
        await selectLayer(row, shift);
        // A component's original, chosen by its row, is gone into as a tap on it does: its top element is picked, so its frame's own controls (padding, layout, size) are there.
        if (!shift && row.kind === "component" && isMaster(pieceByKey(row.id))) void enterFork(row.id);
      }} setFolded={setFolded} setLayersWidth={setLayersWidth} setUnfolded={setUnfolded} toggleLayer={toggleLayer} topLeft={topLeft} trees={trees} uiHidden={uiHidden} viewOnly={viewOnly} />
      {menu ? (
        <div
          ref={menuBox}
          data-menu=""
          data-ui=""
          // The canvas leaves a plain scroll over this to it: a long menu scrolls, and does not pan what is behind.
          data-scroll=""
          role="menu"
          // A press on the menu is not a press on the canvas: it would let go of the frame selected, and with it the items about that frame, before the click lands.
          onPointerDown={(event) => event.stopPropagation()}
          style={{ left: menu.x, top: menu.y, zIndex: "var(--z-sticky)" }}
          onContextMenu={(event) => event.preventDefault()}
          className="absolute flex w-56 flex-col overflow-y-auto overscroll-contain rounded-[var(--r-tile)] border border-border bg-surface-elevated p-1 shadow-floating [scrollbar-width:thin]"
        >
          {menuView()}
        </div>
      ) : null}
      {/* Always on: the tools, as in Figma. Pointer is the default; Frame opens the devices to start from, above it. */}
      {/* Saving and Saved are not shown; a canvas that cannot save is the one thing worth saying, where nothing covers it. */}
      {cloudStatus === "offline" ? (
        <p role="status" style={{ left: dock.left + 16 }} className="pointer-events-none absolute bottom-8 text-11 text-foreground">
          Offline, will retry
        </p>
      ) : null}
      <CanvasToolbar slug={cloud?.slug} adjustable={adjustable} adjustableOn={adjustableOn} bar={bar} base={base} bringIntoView={bringIntoView} comments={comments} deleteFlow={deleteFlow} deviceOfFlow={deviceOfFlow} flowOf={flowOf} framing={framing} framingKind={framingKind} interact={interact} isolated={isolated} keepState={keepState} moving={moving} optionsOpen={optionsOpen} pickFraming={pickFraming} pickShape={pickShape} pieces={pieces} placeDevice={placeDevice} placeFlow={placeFlow} placing={placing} prototypeControls={prototypeControls} recordable={recordable} recordedCount={recordedCount} setFraming={setFraming} setOptionsOpen={setOptionsOpen} setPenned={setPenned} setShape={setShape} setShaping={setShaping} setSketch={setSketch} setTexting={setTexting} setUsing={setUsing} setViewing={setViewing} shapeKind={shapeKind} shapes={shapes} shaping={shaping} stickies={stickies} stickyTool={stickyTool} texting={texting} tools={tools} uiHidden={uiHidden} usingId={usingId} viewOnly={viewOnly} viewToggle={viewToggle} viewing={viewing} />
      <ZoomMarquee framing={framing} marquee={marquee} setMarquee={setMarquee} zoomAt={zoomAt} zoomTo={zoomTo} zooming={zooming} />
    </div>
  );
}
