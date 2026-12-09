"use client";

import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, useMemo } from "react";
import { ChevronDownIcon, CodeIcon, ComponentIcon, ExpandIcon, IsolateIcon, PlayIcon, PointerIcon, StopIcon, TextIcon } from "@/components/shell/nav-icons";
import { zoomAbout } from "@/lib/canvas-camera";
import { dataUrlOf, encodeImage } from "@/lib/image";
import { detectLayout, type Layout } from "@/lib/canvas-layout";
import { copiedFill } from "@/lib/canvas-clipboard";
import { fillsOf, readCanvas, STICKY_COLORS, writeCanvas, type CanvasFrame, type CanvasPage, type CanvasShape, type ExportSetting, type Offsets, type Piece } from "@/lib/canvas-saved";
import { COMPONENT_DRAG_TYPE } from "./components-panel";
import { expectCopy, giveUpCopy, hasStyledCopy, readThroughBridge, seedCopy } from "@/lib/screen-copies";
import type { Snapshot } from "@/lib/dom-snapshot";
import { FlowsButton } from "./flow-routes";
import { FlowViewer } from "./flow-viewer";
import { copyShareLink } from "./share-menu";
import type { RecordedFlow } from "@/lib/recorded-flows";
import type { Mark } from "@/lib/handoff";
import type { SourceEl } from "@/lib/handoff-clip";
import { targetOf, type Selection } from "@/lib/handoff-selection";
import { controlOn, IconButton } from "@/components/ui/button";
import { ControlsPanel } from "@/components/prototype/controls-panel";
import { MotionPopover } from "@/components/motion";
import type { Spot } from "@/lib/anchor";
import { setupOf, type Anchor, type Comment } from "@/lib/comments";
import { copyKey, fitView, followShift, layoutFlow, screenOfCopy, spreadCopies, withParams, type Flow, type FlowScreen } from "@/lib/flow";
import { DEVICES, type Device, type InApp } from "@/lib/phone";
import { handoffPartBox, handoffSourceAt, pageOf, selectorBox, type FramePage } from "./frame-page";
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
import { exportLayer } from "@/lib/export-layer";
import { BunchPanel, FramePanel, MultiPanel, PiecePanel, type AlignMode, type MultiPatch, type MultiTarget, type TextStyle } from "./frame-panel";
import { type LayerRow } from "./layers-panel";
import { PagePanel } from "./page-panel";
import { STUDIO_CANVAS, STUDIO_COMPONENTS, stageOf } from "@/lib/design-system/components";
import { readInstance, settleLinks, toLayers } from "@/lib/detach-instance";
import { TYPE_SIZES } from "@/lib/design-system/type-scale";
import { typeStylesNow } from "@/lib/design-system/type-styles";
import { designSystemOf } from "@/lib/registry/actions";
import type { PropSpec } from "@/lib/registry/design-system";
import { createHoverStore } from "@/lib/hover-store";
import { StickyTool } from "./sticky-tool";
import { ToolGroup } from "./tool-group";
import { deviceIcons } from "./view-menu";
import { publishZoom } from "@/lib/canvas-zoom";
import { boxOfTexts } from "@/lib/section-box";
import { childrenIn, type PageTree } from "@/lib/page-tree";
import { useVariants, variantLabel } from "@/lib/use-variants";
import { usePinWatch } from "./use-pin-watch";
import { useStudioActions } from "@/lib/data/studio-store";
import { COMMENT_CURSOR, NOTE_CURSOR, SCREEN_SCALE, EDGE_GRIP, PROPERTIES_MIN, PROPERTIES_MAX, PROPERTIES_KEY, LAYERS_MIN, LAYERS_MAX, LAYERS_KEY, MENU_MARGIN, DUPLICATE_GAP, whole, STICKY_SIZE, GAP, LABEL_HEIGHT, DEVICE_GAP, FLOW_NOTE_GAP, NOTE_ROOM, NOTE_TEXT, flowSectionHeight, ISOLATE_WIDTHS, MIN_ZOOM, MAX_ZOOM, INSET, DOUBLE_CLICK_ZOOM, SETTLE_MS, INTERACT_MS, DOUBLE_TAP_MS } from "./canvas/constants";
import { FRAME_OPTIONS, SHAPE_OPTIONS } from "./canvas/tool-options";
import { isMaster, isPiece, pieceDevice, directOf, onVersion, pieceScreen, pictures, pictureOf, componentRoots, Box, GroupBase, Move, View, byIdOf, groupByParent, stateThrough, clipThrough, type Snap, type Area, type Chosen, type MenuItem } from "./canvas/helpers";
import { FrameHandlers, FrameBox, TextHandlers, NO_PAGE, TextBox, ComponentBox } from "./canvas/layer-boxes";
import { CameraLayer } from "./canvas/camera-layer";
import { ScreenSurface } from "./canvas/screen-frame";
import { StickiesLayer } from "./canvas/stickies-layer";
import { CanvasLoader } from "./canvas/canvas-loader";
import { CommentsLayer } from "./canvas/comments-layer";
import { InteractOverlay } from "./canvas/interact-overlay";
import { DrawingPreviews } from "./canvas/drawing-previews";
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
import { useArrangeKeys } from "./canvas/use-arrange-keys";
import { useFrameLayout } from "./canvas/use-frame-layout";
import { useFlows } from "./canvas/use-flows";
import { useDevPicking } from "./canvas/use-dev-picking";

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
  const drag = useRef<{ x: number; y: number; from: View; moved: boolean; pan: boolean; /** Pressed with Space (or the middle button): only moves the view, and leaves the selection as it is. */ spaced?: boolean; lasso?: boolean; screen?: string; origin?: { x: number; y: number }; group?: GroupBase; /** Pressed with Alt: a copy is left behind once it is dragged. */ dup?: Chosen; /** What a copy would be of, kept from the press: Alt pressed later, during the drag, makes it then. */ canDup?: Chosen; /** The copy has been left: how far this goes is what ⌘D then repeats. */ copied?: boolean; /** Pressed with Alt on an element of a screen: it is being pulled out onto the canvas. */ pull?: { copyId: string; /** Alt and Shift: made into a component of the project (a fork), not a snapshot. */ fork?: boolean }; /** Pressed on the picked element of a screen: it is being dragged among its siblings (the page draws it, see `drag-move.ts`). */ lift?: { copyId: string; selector: string; page: FramePage; state: "idle" | "starting" | "live" | "refused"; released: boolean; last: { x: number; y: number } | null } } | null>(null);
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
  // Alt held: measures from what is selected to what the pointer is over, as Figma's redlines do (see `measured` below). The pointer's place is kept
  // as it moves (in the canvas's own units), so pressing Alt with it still shows at once.
  const [alt, setAlt] = useState(false);
  const altNow = useRef(false);
  const lastPointer = useRef<{ x: number; y: number } | null>(null);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const worldOf = (clientX: number, clientY: number) => {
    const rect = box.current!.getBoundingClientRect();
    const now = camera.target;
    return { x: (clientX - rect.left - now.x) / now.scale, y: (clientY - rect.top - now.y) / now.scale };
  };
  useEffect(() => {
    const hold = (on: boolean) => {
      altNow.current = on;
      setAlt(on);
      if (on && lastPointer.current && box.current) setCursor(worldOf(lastPointer.current.x, lastPointer.current.y));
    };
    const down = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Alt" || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      // A canvas that is closed stays loaded out of sight: its keys are not for it then.
      if (box.current?.closest("[inert]")) return;
      if (!event.repeat) hold(true);
    };
    const up = (event: KeyboardEvent) => event.key === "Alt" && hold(false);
    const away = () => hold(false);
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    window.addEventListener("blur", away);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      window.removeEventListener("blur", away);
    };
    // `worldOf` only reads refs and the camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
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
  /** The page screen that is selected, if one is (a route the prototype has), for Delete to ask about. */
  const deletePageNow = useRef<((screen: { id: string; name: string }) => void) | undefined>(undefined);
  const pageNow = useRef<(() => { id: string; name: string } | null) | null>(null);
  const deleteGroupNow = useRef<(together: { copies: string[]; frames: string[] }) => void>(() => {});
  const movingShape = useRef<{ id: string; x: number; y: number; from: { x: number; y: number }; scale: number; group?: GroupBase; dup?: Chosen; /** What a copy would be of, kept from the press: Alt pressed later, during the drag, makes it then. */ canDup?: Chosen; copied?: boolean; moved?: boolean; /** Pressed with Shift while already selected: let go of without moving, it leaves the selection. */ shifted?: boolean } | null>(null);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.metaKey || event.ctrlKey || event.altKey || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "")) return;
      // A canvas that is closed stays loaded out of sight: its keys are not for it then.
      if (box.current?.closest("[inert]")) return;
      const tool = event.shiftKey && event.key.toLowerCase() === "l" ? "arrow" : event.shiftKey ? undefined : ({ r: "rectangle", o: "ellipse", l: "line", s: "sticky" } as Record<string, CanvasShape>)[event.key.toLowerCase()];
      if (tool && !event.repeat && (!viewOnly || (stickyNow.current.on && tool === "sticky"))) {
        shapeActs.current.pick(tool);
      } else if (event.key === "Enter" && shapingNow.current === "path") {
        shapeActs.current.finish(false);
      } else if (event.key.toLowerCase() === "v" && !event.repeat) {
        setShaping(null);
        setPenned([]);
        setSketch(null);
        setFraming(false);
        setTexting(false);
      } else if (event.key.toLowerCase() === "t" && !event.repeat && !viewOnly) {
        setShaping(null);
        setPenned([]);
        setShape(null);
        setSketch(null);
        setFraming(false);
        setTexting((on) => !on);
      } else if ((event.key.toLowerCase() === "f" || (event.shiftKey && event.key.toLowerCase() === "s")) && !event.repeat && !viewOnly) {
        const kind = event.key.toLowerCase() === "s" ? "section" : "frame";
        if (kind !== framingKindNow.current) setFramingKind(kind);
        setShaping(null);
        setPenned([]);
        setTexting(false);
        setShape(null);
        setSketch(null);
        setFraming((on) => (on && kind === framingKindNow.current ? false : true));
      } else if (event.key === "Backspace" || event.key === "Delete") {
        // Anything put on the canvas can go: a frame, or a placed component. The prototype's own screens stay.
        // An element picked inside something is not the thing: Delete takes that element out, and leaves what it was in.
        if (viewOnly && !(stickyNow.current.on && shapeNow.current && stickyNow.current.mine.has(shapeNow.current))) return;
        const taken = pickingNow.current;
        if (taken?.target) {
          event.preventDefault();
          taken.onRemove?.(taken.target);
          // It is gone: it is let go of, so another press of Delete is not for the same place (which by then is something else).
          taken.onPick(null, null);
          return;
        }
        const frame = shapeNow.current;
        const piece = selectedNow.current && isPiece(selectedNow.current) ? selectedNow.current : null;
        const together = bunchNow.current;
        const page = !frame && !piece && !viewOnly ? pageNow.current?.() : null;
        if (page) {
          event.preventDefault();
          deletePageNow.current?.(page);
          return;
        }
        if (!frame && !piece && !together.copies.length && !together.frames.length) return;
        event.preventDefault();
        if (!frame && !piece) {
          // A group: its frames (and what is in them) and placed components go; the prototype's own screens stay.
          deleteGroupNow.current(together);
        } else if (frame) {
          removeFrameNow.current(frame);
        } else if (piece) {
          setPieces((was) => was.filter((one) => copyKey("stage", one.id) !== piece));
          setOffsets((was) => Object.fromEntries(Object.entries(was).filter(([key]) => key !== piece)));
          setSelected(null);
        }
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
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
  // A frame of a device's size, in the middle of what is in view; the canvas draws a device at half its size, and a frame is the same, so it holds what is put in it at the right proportion.
  const placeDevice = (on: Device) => {
    if (!size) return;
    const now = camera.target;
    const [width, height] = [on.width * SCREEN_SCALE, on.height * SCREEN_SCALE];
    const centre = { x: (size.width / 2 - now.x) / now.scale, y: (size.height / 2 - now.y) / now.scale };
    const frame: CanvasFrame = { id: `frame-${Math.random().toString(36).slice(2, 8)}`, name: on.name, x: whole(centre.x - width / 2), y: whole(centre.y - height / 2), width, height, fill: "#ffffff" };
    setShapes((was) => [...was, frame]);
    setShape(frame.id);
    setSelected(null);
    setFraming(false);
  };
  // Where the stand-in frame is, kept from the moment the loading begins: a device's size, in the middle of what was in view.
  const standIn = useMemo(() => {
    if (!loadingFrame || !size) return null;
    const now = camera.target;
    const [width, height] = [devices[0].width * SCREEN_SCALE, devices[0].height * SCREEN_SCALE];
    const centre = { x: (size.width / 2 - now.x) / now.scale, y: (size.height / 2 - now.y) / now.scale };
    return { x: whole(centre.x - width / 2), y: whole(centre.y - height / 2), width, height };
    // Only when the loading starts: panning while it loads leaves it where it was put.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadingFrame]);
  const addFrame = (area: { x: number; y: number; x2: number; y2: number }) => {
    const now = camera.target;
    const section = framingKind === "section";
    const wide = Math.abs(area.x2 - area.x) >= 4 && Math.abs(area.y2 - area.y) >= 4;
    const x = whole((Math.min(area.x, area.x2) - now.x) / now.scale);
    const y = whole((Math.min(area.y, area.y2) - now.y) / now.scale);
    const frame: CanvasFrame = {
      id: `frame-${Math.random().toString(36).slice(2, 8)}`,
      name: `${section ? "Section" : "Frame"} ${shapes.filter((one) => !!one.section === section && !one.shape).length + 1}`,
      // Drawn inside a frame, it is in it, as in Figma: the frame the drawing was begun in. A section is always at the top level.
      parent: section ? undefined : frameAt((area.x - now.x) / now.scale, (area.y - now.y) / now.scale),
      ...(section ? { section: true } : {}),
      x,
      y,
      width: wide ? Math.max(whole(Math.abs(area.x2 - area.x) / now.scale), SCREEN_SCALE) : 100,
      height: wide ? Math.max(whole(Math.abs(area.y2 - area.y) / now.scale), SCREEN_SCALE) : 100,
      fill: section ? undefined : "#ffffff",
    };
    // Drawn over other layers, it takes them in (only by dragging it out: a click makes a frame of a size of its own, and takes nothing): whatever sits wholly inside it, at the level it was
    // drawn at (the frames and texts, images and components there, not a prototype's screens), is in it now, drawn above it, and carries what it holds with it.
    const inside = (box: { x: number; y: number; width: number; height: number }) =>
      box.x >= frame.x - 0.5 && box.y >= frame.y - 0.5 && box.x + box.width <= frame.x + frame.width + 0.5 && box.y + box.height <= frame.y + frame.height + 0.5;
    const taken = wide && !viewOnly;
    const keys = taken ? pieces.filter((piece) => piece.parent === frame.parent && piece.kind !== "state" && copyOf.has(copyKey("stage", piece.id)) && inside({ ...at(copyKey("stage", piece.id)), width: widthOf(copyKey("stage", piece.id)), height: heightOf(copyKey("stage", piece.id)) })).map((piece) => copyKey("stage", piece.id)) : [];
    const held = taken ? shapes.filter((one) => one.parent === frame.parent && inside(one)).map((one) => one.id) : [];
    const carried = new Set(held.flatMap((id) => [id, ...framesIn(id)]));
    setShapes((was) => [...was.filter((one) => !carried.has(one.id)), frame, ...was.filter((one) => carried.has(one.id)).map((one) => (held.includes(one.id) ? { ...one, parent: frame.id } : one))]);
    if (keys.length) setPieces((was) => was.map((piece) => (keys.includes(copyKey("stage", piece.id)) ? { ...piece, parent: frame.id } : piece)));
    setShape(frame.id);
    setSelected(null);
  };

  // Where the corner being dragged goes: with Shift held, as far along as it has gone either way (a square, a circle), or for a line the nearest 45 degrees.
  const pulledTo = (from: { x: number; y: number }, x: number, y: number, locked: boolean, line: boolean) => {
    if (!locked) return { x2: x, y2: y };
    const [dx, dy] = [x - from.x, y - from.y];
    if (line) {
      const step = Math.PI / 4;
      const angle = Math.round(Math.atan2(dy, dx) / step) * step;
      const length = Math.hypot(dx, dy);
      return { x2: from.x + length * Math.cos(angle), y2: from.y + length * Math.sin(angle) };
    }
    const size = Math.max(Math.abs(dx), Math.abs(dy));
    return { x2: from.x + (dx < 0 ? -size : size), y2: from.y + (dy < 0 ? -size : size) };
  };
  // The shape tools. Dragged out, a rectangle, ellipse or line is a frame with a shape; the pen's points are kept as fractions of the box round them, so the path scales when it is resized.
  const pickShape = (kind: CanvasShape, chosen = false) => {
    setShape(null);
    setSketch(null);
    setPenned([]);
    setFraming(false);
    setTexting(false);
    if (kind !== "path" && kind !== "sticky") setShapeKind(kind);
    setShaping((now) => (now === kind && !chosen ? null : kind));
  };
  const pickFraming = (kind: "frame" | "section", chosen = false) => {
    setShape(null);
    setSketch(null);
    setTexting(false);
    setShaping(null);
    setPenned([]);
    setFramingKind(kind);
    setFraming((on) => (on && kind === framingKind && !chosen ? false : true));
  };
  const shapeNames: Record<CanvasShape, string> = { rectangle: "Rectangle", ellipse: "Ellipse", line: "Line", arrow: "Arrow", polygon: "Polygon", star: "Star", path: "Path", sticky: "Sticky note" };
  /** The corners of a triangle, or of a five-pointed star, as fractions of the box they fill. */
  const cornersOf = (kind: "polygon" | "star"): [number, number][] =>
    kind === "polygon"
      ? [[0.5, 0], [1, 1], [0, 1]]
      : Array.from({ length: 10 }, (_, i) => {
          const [r, a] = [i % 2 ? 0.19 : 0.5, (i * Math.PI) / 5];
          return [0.5 + r * Math.sin(a), 0.5 - r * Math.cos(a)] as [number, number];
        });
  const putShape = (kind: CanvasShape, box: { x: number; y: number; width: number; height: number }, more: Partial<CanvasFrame> = {}) => {
    const id = `frame-${Math.random().toString(36).slice(2, 8)}`;
    if (stickies && kind === "sticky") markMine(id);
    const line = kind === "line" || kind === "arrow" || kind === "path";
    setShapes((was) => [
      ...was,
      {
        id,
        name: `${shapeNames[kind]} ${was.filter((one) => one.shape === kind).length + 1}`,
        ...box,
        shape: kind,
        // Inside the frame it lands in, which it then moves with.
        parent: stickies ? undefined : frameAt(box.x + box.width / 2, box.y + box.height / 2),
        fill: kind === "line" || kind === "arrow" ? undefined : "#d9d9d9",
        stroke: line ? "#111111" : undefined,
        strokeWidth: line ? 1 : undefined,
        ...more,
      },
    ]);
    setShape(id);
    setSelected(null);
    setShaping(null);
    return id;
  };
  // A note carried out of the bar and let go of over the canvas (not over the bar again): put down there, centred on the pointer, and typed on.
  const dropSticky = (color: string, clientX: number, clientY: number) => {
    const rect = box.current?.getBoundingClientRect();
    if (!rect || clientX < rect.left || clientX > rect.right || clientY < rect.top || clientY > rect.bottom) return;
    if (document.elementFromPoint(clientX, clientY)?.closest('[role="toolbar"]')) return;
    const at = worldOf(clientX, clientY);
    setStickyColor(color);
    setEditingSticky(putShape("sticky", { x: at.x - STICKY_SIZE / 2, y: at.y - STICKY_SIZE / 2, width: STICKY_SIZE, height: STICKY_SIZE }, { fill: color, radius: 4, text: "", author: user.name || undefined, base: STICKY_SIZE }));
  };
  const addShape = (kind: CanvasShape, area: { x: number; y: number; x2: number; y2: number }) => {
    const now = camera.target;
    const dragged = Math.abs(area.x2 - area.x) >= 4 || Math.abs(area.y2 - area.y) >= 4;
    const x = whole((Math.min(area.x, area.x2) - now.x) / now.scale);
    const y = whole((Math.min(area.y, area.y2) - now.y) / now.scale);
    const straight = kind === "line" || kind === "arrow";
    const [width, height] = dragged ? [whole(Math.abs(area.x2 - area.x) / now.scale), whole(Math.abs(area.y2 - area.y) / now.scale)] : straight ? [100, 0] : kind === "sticky" ? [STICKY_SIZE, STICKY_SIZE] : [100, 100];
    if (kind === "sticky") {
      // A sticky note is in the colour in hand, and is typed on at once.
      // A square, as big as the drag was in its larger direction; that is its base.
      const side = dragged ? Math.max(width, height) : STICKY_SIZE;
      setEditingSticky(putShape(kind, { x, y, width: side, height: side }, { fill: stickyColor, radius: 4, text: "", author: user.name || undefined, base: side }));
      return;
    }
    putShape(kind, { x, y, width, height }, straight ? { flip: dragged && area.x2 > area.x !== area.y2 > area.y } : kind === "polygon" || kind === "star" ? { points: cornersOf(kind), closed: true } : {});
  };
  const finishPath = (closed: boolean) => {
    const points = penned;
    setPenned([]);
    setPenAt(null);
    if (points.length < 2) return setShaping(null);
    const now = camera.target;
    const world = points.map((point) => ({ x: (point.x - now.x) / now.scale, y: (point.y - now.y) / now.scale }));
    const [left, top] = [Math.min(...world.map((point) => point.x)), Math.min(...world.map((point) => point.y))];
    const [width, height] = [Math.max(Math.max(...world.map((point) => point.x)) - left, 1), Math.max(Math.max(...world.map((point) => point.y)) - top, 1)];
    putShape("path", { x: left, y: top, width, height }, { points: world.map((point) => [(point.x - left) / width, (point.y - top) / height] as [number, number]), closed, fill: closed ? "#d9d9d9" : undefined });
  };
  const shapeActs = useRef({ pick: pickShape, finish: finishPath });
  useEffect(() => {
    shapeActs.current = { pick: pickShape, finish: finishPath };
  });

  // Pressing a frame, on its body or its name, selects it and (dragged) moves it, with the others if it is one of several selected.
  // A recorded flow's section: it can be selected and moved as a whole (its screens with it), but its shape is not worked on here and nothing in it is moved alone; the viewer is where a flow is changed.
  const isFlow = (one: CanvasFrame | undefined) => !!one?.section && pieces.some((piece) => piece.parent === one.id && piece.kind === "state");
  // A screen of a recorded flow: selected, played, noted and pulled taller by its bottom edge, and nothing else (the viewer is where a flow is changed).
  const isFlowScreen = (key: string) => {
    const piece = pieceByKey(key);
    return piece?.kind === "state" && isFlow(shapes.find((one) => one.id === piece.parent));
  };
  const frameDown = (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => {
    // With Space held a press pans, wherever it is: the canvas hears it.
    if (space.current || event.button === 1) return;
    event.stopPropagation();
    // Shift on a frame not yet selected adds it; on one that is, a drag moves it (Shift keeps the move to one axis) and a click takes it out.
    const chosen = shape === one.id || bunch.frames.includes(one.id);
    if (event.shiftKey && !chosen) return toggleSelected(undefined, one.id);
    event.currentTarget.setPointerCapture(event.pointerId);
    const together = bunch.frames.includes(one.id);
    if (!together) {
      setBunch((now) => (now.copies.length || now.frames.length ? { copies: [], frames: [] } : now));
      setShape(one.id);
      setSelected(null);
      // What was picked inside a screen or piece (an element, its panel) is let go of: the frame is the selection now.
      if (pickingNow.current?.target) pickingNow.current.onPick(null, null);
      letGoInspect.current();
    }
    // What a copy would be of is kept even without Alt: pressed during the drag, it is made then, as if it had been held from the start. A flow is moved, not copied.
    const canDup = !viewOnly && !isFlow(one) ? (together ? selectedPieces() : { keys: childrenOf(one.id), frames: [one.id, ...framesIn(one.id)] }) : undefined;
    movingShape.current = { id: one.id, x: event.clientX, y: event.clientY, from: { x: one.x, y: one.y }, scale: camera.target.scale, group: together ? groupBase() : undefined, dup: event.altKey ? canDup : undefined, canDup, shifted: event.shiftKey };
  };
  const frameMove = (event: React.PointerEvent<HTMLElement>, one: CanvasFrame) => {
    const move = movingShape.current;
    if (!move || move.id !== one.id) return;
    if (!move.moved && Math.hypot(event.clientX - move.x, event.clientY - move.y) >= 4) move.moved = true;
    // A frame in an auto layout is carried by the pointer while it is dragged, and goes back in (or on, into another) when it is let go of.
    if (move.moved) holdLayout.current = true;
    if (move.dup && move.moved) {
      leaveCopy(move.dup);
      move.dup = undefined;
      move.copied = true;
    } else if (move.moved && !move.copied && move.canDup && event.altKey) {
      // Alt pressed during the drag: the copy is left where it was pressed, which is not where it is now.
      const away = move.group ? gone(move.group) : { x: (shapes.find((item) => item.id === one.id)?.x ?? move.from.x) - move.from.x, y: (shapes.find((item) => item.id === one.id)?.y ?? move.from.y) - move.from.y };
      if (move.canDup.keys.length || move.canDup.frames.length) spawn(readHeld(move.canDup), -away.x, -away.y, false);
      move.copied = true;
    }
    let dx = (event.clientX - move.x) / move.scale;
    let dy = (event.clientY - move.y) / move.scale;
    if (event.shiftKey) {
      if (Math.abs(dx) > Math.abs(dy)) dy = 0;
      else dx = 0;
    }
    const free = event.metaKey || event.ctrlKey;
    if (move.group) {
      const { rect, skip } = groupRect(move.group, dx, dy);
      const nudge = lineUp(rect, skip, free);
      moveGroup(move.group, whole(dx + nudge.dx), whole(dy + nudge.dy));
    } else {
      const skip = new Set([`frame:${one.id}`, ...childrenOf(one.id), ...framesIn(one.id).map((id) => `frame:${id}`)]);
      const nudge = lineUp({ id: `frame:${one.id}`, x: move.from.x + dx, y: move.from.y + dy, width: one.width, height: one.height }, skip, free);
      const [x, y] = [whole(move.from.x + dx + nudge.dx), whole(move.from.y + dy + nudge.dy)];
      updateFrame(one.id, { x, y });
      if (move.moved) aimAt(frameTarget(one.id, x + one.width / 2, y + one.height / 2));
    }
  };
  const frameUp = () => {
    const move = movingShape.current;
    movingShape.current = null;
    clearGuides();
    // A copy left by an Alt drag: how far it went is what ⌘D repeats.
    const dragged = move?.copied ? shapes.find((item) => item.id === move.id) : undefined;
    if (move && dragged) noteDuplicate(dragged.x - move.from.x, dragged.y - move.from.y);
    if (holdLayout.current) {
      holdLayout.current = false;
      setSettle((now) => now + 1);
    }
    setDropInto(null);
    if (move?.shifted && !move.moved) toggleSelected(undefined, move.id);
    // Frames let go of together: each one that was not carried in another of them is in the frame it is over now (never one of those moving with it).
    if (move?.moved && move.group) {
      const together = new Set(Object.keys(move.group.frames));
      const carried = new Set([...together].flatMap((id) => framesIn(id)));
      const changes = new Map<string, string | undefined>();
      for (const id of together) {
        const item = shapes.find((one) => one.id === id);
        if (!item || (item.parent && together.has(item.parent))) continue;
        const [cx, cy] = [item.x + item.width / 2, item.y + item.height / 2];
        const parent = [...shapes].reverse().find((one) => !one.shape && !together.has(one.id) && !carried.has(one.id) && cx >= one.x && cx <= one.x + one.width && cy >= one.y && cy <= one.y + one.height)?.id;
        if (parent !== item.parent) changes.set(id, parent);
      }
      if (changes.size) {
        const moving = new Set([...changes.keys(), ...[...changes.keys()].flatMap((id) => framesIn(id))]);
        setShapes((now) => [...now.filter((item) => !moving.has(item.id)), ...now.filter((item) => moving.has(item.id)).map((item) => (changes.has(item.id) ? { ...item, parent: changes.get(item.id) } : item))]);
      }
      return;
    }
    // A frame let go of over another is in it from then on, and out of it when let go of elsewhere; drawn above it, with what is in it.
    const one = move?.moved && !move.group ? shapes.find((item) => item.id === move.id) : undefined;
    if (!one) return;
    const parent = frameTarget(one.id, one.x + one.width / 2, one.y + one.height / 2);
    if (parent === one.parent) return;
    const moving = new Set([one.id, ...framesIn(one.id)]);
    setShapes((now) => [...now.filter((item) => !moving.has(item.id)), ...now.filter((item) => moving.has(item.id)).map((item) => (item.id === one.id ? { ...item, parent } : item))]);
  };
  // Resizing from the eight handles on a selected frame or image, as in Figma: a corner keeps its opposite one still, an edge moves only itself, Shift keeps
  // the proportions (from a corner) and Alt grows it from the middle. A frame follows the pointer; an image shows its new box and takes it on letting go.
  const resizeFrom = useRef<{ id: string; image: boolean; handle: [number, number]; px: number; py: number; start: Area; base: number } | null>(null);
  const { applyFixed, childrenOf, endResize, fitComponent, fitFrame, fitText, fitWords, framesIn, hugComponent, measureDirect, moveResize, popping, resizeDraft, startResize } = useFrameResize({ at, camera, clearGuides, cloud, copyOf, copyPages, everythingBut, frames, framesByParent, heightOf, pieceByKey, pieces, placed, refit, resizeFrom, setGuides, setOffsets, setPieces, setShapes, shapes, textEls, view, widthOf });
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
  const styleText = (id: string, patch: Partial<TextStyle>) =>
    setPieces((all) =>
      all.map((piece) => {
        if (copyKey("stage", piece.id) !== id) return piece;
        const props: Record<string, unknown> = { ...piece.props, ...patch };
        if ("size" in patch && !("sizeVar" in patch)) delete props.sizeVar;
        if ("lineHeight" in patch) delete props.leadingVar;
        if ("letterSpacing" in patch) delete props.trackingVar;
        // Changing any one thing about the type is no longer the style; choosing a style (`typeStyle` comes with it) is.
        if (!("typeStyle" in patch) && ("size" in patch || "weight" in patch || "lineHeight" in patch || "letterSpacing" in patch)) delete props.typeStyle;
        if ("typeStyle" in patch && !patch.typeStyle) delete props.typeStyle;
        // Off is not kept: the text is as it was before.
        for (const key of ["decoration", "textShadow"] as const) if (key in patch && !patch[key]) delete props[key];
        if ("italic" in patch && !patch.italic) delete props.italic;
        return { ...piece, props };
      }),
    );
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
  // The arrow keys move what is selected (a frame takes what is in it): by a pixel, or by eight with Shift held. Not what is locked.
  const nudge = (dx: number, dy: number) => {
    const together = bunchNow.current;
    const many = together.copies.length + together.frames.length > 0;
    const chosen = many ? together.frames : shapeNow.current ? [shapeNow.current] : [];
    const top = chosen.filter((id) => !chosen.some((other) => other !== id && framesIn(other).includes(id)) && !frameState(id, "locked"));
    const inside = new Set(top.flatMap((id) => childrenOf(id)));
    const keys = (many ? together.copies : selectedNow.current ? [selectedNow.current] : []).filter((key) => copyOf.has(key) && !inside.has(key) && !stateOfKey(key, "locked") && !isFlowScreen(key));
    if (!keys.length && !top.length) return false;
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
  const pieceTone = (id: string) => (pieceByKey(id)?.fork ? "var(--fork)" : isComponentPiece(id) ? "var(--component)" : "var(--selection)");
  const stateOfKey = (key: string, what: "hidden" | "locked") => {
    const piece = pieceByKey(key);
    return !!piece && (!!piece[what] || frameState(piece.parent, what));
  };
  const [renaming, setRenaming] = useState<string | null>(null);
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
  // Copying, cutting, pasting and duplicating what is on the canvas: placed components, text and images, and frames with what is in them.
  // The prototype's own screens stay as they are.
  const held = useRef<{ pieces: { piece: Piece; offset: { x: number; y: number } }[]; frames: CanvasFrame[] } | null>(null);
  const pastes = useRef(0);
  /** What is selected that can be copied: the group, the frame, or the piece. */
  const selectedPieces = (): Chosen => {
    const keys = new Set<string>();
    const frames = new Set<string>();
    if (bunch.copies.length || bunch.frames.length) {
      bunch.copies.filter(isPiece).forEach((key) => keys.add(key));
      bunch.frames.forEach((id) => frames.add(id));
    } else if (shape) frames.add(shape);
    else if (selected && isPiece(selected)) keys.add(selected);
    for (const id of [...frames]) framesIn(id).forEach((nested) => frames.add(nested));
    for (const id of frames) childrenOf(id).forEach((key) => keys.add(key));
    return { keys: [...keys], frames: [...frames] };
  };
  const readHeld = (sel: Chosen) => ({
    pieces: pieces.filter((piece) => sel.keys.includes(copyKey("stage", piece.id))).map((piece) => ({ piece, offset: offsets[copyKey("stage", piece.id)] ?? { x: 0, y: 0 } })),
    frames: shapes.filter((one) => sel.frames.includes(one.id)),
  });
  const rand = (prefix: string) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;
  /** Puts a copy of what was read down, `dx` and `dy` along; with `rehome`, what is not in a frame of its own goes into the frame it lands over. Returns what the copies are. */
  const spawn = (data: NonNullable<typeof held.current>, dx: number, dy: number, rehome: boolean) => {
    const frameIds = new Map(data.frames.map((one) => [one.id, rand("frame")]));
    const madeFrames = data.frames.map((one) => ({ ...one, id: frameIds.get(one.id)!, parent: one.parent && frameIds.has(one.parent) ? frameIds.get(one.parent) : rehome ? undefined : one.parent, x: one.x + dx, y: one.y + dy }));
    const made = data.pieces.map(({ piece, offset }) => {
      const spot = { x: offset.x + dx, y: offset.y + dy };
      const inOwn = piece.parent ? frameIds.get(piece.parent) : undefined;
      const parent = inOwn ?? (rehome ? frameAt(spot.x + (piece.width * SCREEN_SCALE) / 2, spot.y + LABEL_HEIGHT + (piece.height * SCREEN_SCALE) / 2) : piece.parent);
      return { piece: { ...piece, id: rand("piece"), props: { ...piece.props }, parent, ...(isMaster(piece) ? { instance: true } : {}) }, spot, own: !!inOwn };
    });
    setPieces((now) => [...now, ...made.map((one) => one.piece)]);
    setOffsets((now) => ({ ...now, ...Object.fromEntries(made.map((one) => [copyKey("stage", one.piece.id), one.spot])) }));
    setShapes((now) => [...now, ...madeFrames]);
    return { loose: made.filter((one) => !one.own).map((one) => copyKey("stage", one.piece.id)), frames: data.frames.flatMap((one, at) => (one.parent && frameIds.has(one.parent) ? [] : [madeFrames[at].id])) };
  };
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
  // Detach instance (⌥⌘B): a component drawn on the canvas as itself is taken apart into the layers it is made of (see `lib/detach-instance.ts`): a frame for each element,
  // as grouped as the code is, with its words as text and its icons as pictures, each of which can be picked and changed. It goes where the component was, in the frame it was in.
  const detachInstance = async (key: string) => {
    const piece = pieceByKey(key);
    const root = textEls.current.get(key)?.firstElementChild;
    if (viewOnly || !piece || !directOf(piece, cloud?.slug) || !(root instanceof HTMLElement)) return;
    const { tree, theme } = await readInstance(root);
    const made = toLayers(tree, at(key), { scale: SCREEN_SCALE, parent: piece.parent, name: piece.label, theme, id: rand, picture: storeDataUrl });
    setShapes((was) => [...was, ...made.frames]);
    setPieces((was) => [...was.filter((one) => copyKey("stage", one.id) !== key), ...made.pieces.map((one) => one.piece)]);
    setOffsets((was) => {
      const next = { ...was };
      delete next[key];
      for (const one of made.pieces) next[copyKey("stage", one.piece.id)] = { x: one.x, y: one.y - LABEL_HEIGHT };
      return next;
    });
    setBunch({ copies: [], frames: [] });
    setSelected(null);
    setShape(made.root);
  };
  /** A copy left where the original is, for when the original is dragged away with Alt held. */
  const leaveCopy = (sel: Chosen) => {
    if (sel.keys.length || sel.frames.length) spawn(readHeld(sel), 0, 0, false);
  };
  // An element picked inside a screen (or a state) is what ⌘C takes, and ⌘V pulls it out onto the canvas the way an Alt drag does: as a fork of its own, put down in the
  // middle of the view. Layers are copied as before. Whichever was copied last is what ⌘V puts down.
  const heldPart = useRef<{ copyId: string; part: Part } | null>(null);
  const lastCopied = useRef<"layers" | "part">("layers");
  const copyChosen = (): Chosen | null => {
    if (picked && !viewOnly) {
      heldPart.current = { copyId: picked.copyId, part: picked.part };
      lastCopied.current = "part";
      pastes.current = 0;
      void navigator.clipboard?.writeText("studio layers").catch(() => {});
      return { keys: [], frames: [] };
    }
    return copyLayers();
  };
  const copyLayers = () => {
    const sel = selectedPieces();
    if (!sel.keys.length && !sel.frames.length) return null;
    held.current = readHeld(sel);
    heldPart.current = null;
    lastCopied.current = "layers";
    pastes.current = 0;
    // The system clipboard stops holding a fill that was copied before, so ⌘V puts down what was copied last.
    void navigator.clipboard?.writeText("studio layers").catch(() => {});
    return sel;
  };
  const cutChosen = () => {
    const sel = copyLayers();
    if (!sel || sel.keys.some(isFlowScreen)) return false;
    deleteGroupNow.current({ copies: sel.keys, frames: sel.frames });
    setSelected(null);
    setShape(null);
    return true;
  };
  /** What was just put down becomes the selection: the one thing, or the group of them. */
  const chooseMade = (made: ReturnType<typeof spawn>) => {
    if (pickingNow.current?.target) pickingNow.current.onPick(null, null);
    letGoInspect.current();
    if (made.frames.length === 1 && !made.loose.length) {
      setBunch({ copies: [], frames: [] });
      setSelected(null);
      setShape(made.frames[0]);
    } else if (made.loose.length === 1 && !made.frames.length) {
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setSelected(made.loose[0]);
    } else {
      setShape(null);
      setSelected(null);
      setBunch({ copies: made.loose, frames: made.frames });
    }
  };
  // The element copied, pulled out as if it had been dragged: taken from its screen's page as it is now and put down in the middle of the view, each paste a little further along.
  const pastePart = () => {
    const taken = heldPart.current;
    if (!taken || !box.current || !copyOf.has(taken.copyId)) return false;
    const rect = box.current.getBoundingClientRect();
    pastes.current += 1;
    const step = 24 * (pastes.current - 1);
    pullFind.current = Promise.resolve({ part: taken.part, copyId: taken.copyId, page: pageFor(taken.copyId) ?? undefined });
    ghostAt.current = null;
    void finishPull(rect.left + rect.width / 2 + step, rect.top + rect.height / 2 + step);
    return true;
  };
  // "Paste here" in the menu: what was copied put down with its top left where the right button was pressed. Layers keep how they sit with each other; an element is pulled out
  // as in `pastePart`, held by its top left as an Alt drag holds it by the place it was taken from.
  const pasteAt = (client: { x: number; y: number }) => {
    if (lastCopied.current === "part" && heldPart.current) {
      const taken = heldPart.current;
      if (!copyOf.has(taken.copyId)) return false;
      pullFind.current = Promise.resolve({ part: taken.part, copyId: taken.copyId, page: pageFor(taken.copyId) ?? undefined });
      ghostAt.current = { x: client.x, y: client.y, grip: { x: 0, y: 0 } };
      void finishPull(client.x, client.y);
      return true;
    }
    const data = held.current;
    if (!data) return false;
    const world = worldAt(client.x, client.y);
    // A layer's top is where its box starts, below the name a screen carries: `LABEL_HEIGHT` on from the offset it is kept at.
    const left = Math.min(...data.pieces.map(({ offset }) => offset.x), ...data.frames.map((one) => one.x));
    const top = Math.min(...data.pieces.map(({ offset }) => offset.y + LABEL_HEIGHT), ...data.frames.map((one) => one.y));
    chooseMade(spawn(data, world.x - left, world.y - top, true));
    return true;
  };
  const pasteHeld = () => {
    if (lastCopied.current === "part" && heldPart.current) return pastePart();
    const data = held.current;
    if (!data) return false;
    // Each paste lands a little further along, so copies don't sit unseen on each other.
    pastes.current += 1;
    const step = 16 * pastes.current;
    chooseMade(spawn(data, step, step, true));
    return true;
  };
  // ⌘D: a copy of what is selected, put where it can be seen at once. Where an Alt drag last put a copy from its original (or the last ⌘D did), the next goes the
  // same way, so a row of them is a press each; with none, it goes beside the original, a gap to its right. The copy is selected, so pressing again carries on from it.
  const lastDuplicate = useRef<{ dx: number; dy: number } | null>(null);
  const noteDuplicate = (dx: number, dy: number) => {
    if (Math.hypot(dx, dy) >= 1) lastDuplicate.current = { dx, dy };
  };
  const duplicateChosen = () => {
    const sel = selectedPieces();
    if ((!sel.keys.length && !sel.frames.length) || sel.keys.some(isFlowScreen)) return false;
    const [lefts, rights] = [
      [...sel.keys.map((key) => at(key).x), ...shapes.filter((one) => sel.frames.includes(one.id)).map((one) => one.x)],
      [...sel.keys.map((key) => at(key).x + widthOf(key)), ...shapes.filter((one) => sel.frames.includes(one.id)).map((one) => one.x + one.width)],
    ];
    const beside = { dx: Math.max(...rights) - Math.min(...lefts) + DUPLICATE_GAP, dy: 0 };
    const { dx, dy } = lastDuplicate.current ?? beside;
    // It stays in the frame the original is in (and so in its layout, where it has one).
    chooseMade(spawn(readHeld(sel), dx, dy, false));
    return true;
  };
  // ⌘A: everything at the level in focus. That is the frame the selection is in (when all of it is in the one), or the canvas itself when nothing is selected
  // or the selection is spread over several levels: the layers directly in it (and, on the canvas, the prototype's screens), not the hidden or locked ones.
  const selectAllHere = () => {
    if (viewOnly || pickingNow.current?.target) return false;
    const inFocus = bunch.copies.length || bunch.frames.length
      ? [...bunch.copies.map((key) => pieceByKey(key)?.parent), ...bunch.frames.map((id) => shapes.find((one) => one.id === id)?.parent)]
      : shape
        ? [shapes.find((one) => one.id === shape)?.parent]
        : selected
          ? [pieceByKey(selected)?.parent]
          : [];
    const parents = new Set(inFocus);
    const level = parents.size === 1 ? [...parents][0] : undefined;
    const frames = shapes.filter((one) => one.parent === level && !frameState(one.id, "hidden") && !frameState(one.id, "locked")).map((one) => one.id);
    const copies = [
      ...pieces.map((piece) => copyKey("stage", piece.id)).filter((key) => pieceByKey(key)?.parent === level && copyOf.has(key) && !stateOfKey(key, "hidden") && !stateOfKey(key, "locked")),
      ...(level === undefined && !isolated ? kept.filter((one) => !isPiece(one.id) && copyOf.has(one.id)).map((one) => one.id) : []),
    ];
    if (frames.length || copies.length) chooseMade({ loose: copies, frames });
    return true;
  };
  // Enter on a selected component: its words are typed over, found at the middle of it. The same as a double-click on them, by the keyboard, so it does not
  // depend on where the pointer lands or how quickly it is pressed twice.
  const typeIntoSelected = () => {
    const id = selected;
    if (viewOnly || !id || !isComponentPiece(id) || !box.current || !copyOf.has(id)) return false;
    const rect = box.current.getBoundingClientRect();
    const now = camera.target;
    const spot = at(id);
    void type(rect.left + now.x + (spot.x + widthOf(id) / 2) * now.scale, rect.top + now.y + (spot.y + heightOf(id) / 2) * now.scale);
    return true;
  };
  const enterNow = useRef(typeIntoSelected);
  useEffect(() => {
    enterNow.current = typeIntoSelected;
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (event.key !== "Enter" || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey || event.repeat || target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT", "BUTTON"].includes(target?.tagName ?? "") || box.current?.closest("[inert]")) return;
      if (enterNow.current()) event.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const clipNow = useRef({ copy: copyChosen, cut: cutChosen, paste: pasteHeld, duplicate: duplicateChosen, selectAll: selectAllHere });
  useEffect(() => {
    clipNow.current = { copy: copyChosen, cut: cutChosen, paste: pasteHeld, duplicate: duplicateChosen, selectAll: selectAllHere };
  });
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey || viewOnly) return;
      const target = event.target as HTMLElement | null;
      if (target?.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(target?.tagName ?? "") || box.current?.closest("[inert]")) return;
      if (event.code === "KeyC" && clipNow.current.copy()) event.preventDefault();
      else if (event.code === "KeyX" && clipNow.current.cut()) event.preventDefault();
      else if (event.code === "KeyV" && clipNow.current.paste()) event.preventDefault();
      else if (event.code === "KeyA" && clipNow.current.selectAll()) event.preventDefault();
      // Always the canvas's: the browser would bookmark the page.
      else if (event.code === "KeyD") {
        event.preventDefault();
        clipNow.current.duplicate();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [viewOnly]);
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
  const [pulling, setPulling] = useState<{ x: number; y: number; width: number; height: number; /** Where on it the pointer holds it, 0 to 1 across and down: what it grows round. */ grip: { x: number; y: number }; busy: boolean } | null>(null);
  const findPulled = async (copyId: string, clientX: number, clientY: number) => {
    const found = pointIn(clientX, clientY);
    if (!found || found.copy.id !== copyId) return { part: null, copyId };
    const inside = picked && picked.copyId === copyId ? picked.part.box : null;
    const chosen = inside && found.x >= inside.left && found.x <= inside.left + inside.width && found.y >= inside.top && found.y <= inside.top + inside.height ? picked!.part : null;
    return { part: chosen ?? (await found.page.partAt(found.x, found.y, false)), copyId, page: found.page };
  };
  /**
   * Let go of a pull, by default: the element is taken as it looks (see `readInstance`) and put on the canvas as layers of its own: a frame for each element, its words as
   * text, its pictures kept with the canvas. No code is written and nothing is forked, so it works for anything on the page, production's own parts too; it is a picture of
   * the element to work on here, not a link back to its code. The top left goes where the element was held (or the middle of it, where it was pasted).
   */
  const snapshotPulled = async (part: Part, page: FramePage | undefined, clientX: number, clientY: number) => {
    const held = ghostAt.current;
    const [width, height] = [Math.max(part.box.width, 8) * SCREEN_SCALE, Math.max(part.box.height, 8) * SCREEN_SCALE];
    const size = { width: width * camera.target.scale, height: height * camera.target.scale };
    setPulling({ x: held?.x ?? clientX - size.width / 2, y: held?.y ?? clientY - size.height / 2, ...size, grip: held?.grip ?? { x: 0.5, y: 0.5 }, busy: true });
    const read = page ? await page.snapshot(part.selector).catch(() => null) : null;
    setPulling(null);
    if (!read) return picking?.onRefuse?.("That part couldn't be read off the page. Restart the project's server if it is a live one, then try again.");
    const where = held ? worldAt(held.x, held.y) : worldAt(clientX - size.width / 2, clientY - size.height / 2);
    const name = part.tag === "svg" || !part.tag ? "Element" : part.tag.toLowerCase();
    const made = toLayers(settleLinks(read.tree), where, { scale: SCREEN_SCALE, parent: frameAt(where.x + width / 2, where.y + height / 2), name, id: rand, picture: storeDataUrl });
    setShapes((was) => [...was, ...made.frames]);
    setPieces((was) => [...was, ...made.pieces.map((one) => one.piece)]);
    setOffsets((was) => ({ ...was, ...Object.fromEntries(made.pieces.map((one) => [copyKey("stage", one.piece.id), { x: one.x, y: one.y - LABEL_HEIGHT }])) }));
    setBunch({ copies: [], frames: [] });
    setSelected(null);
    setShape(made.root);
  };
  /** Let go of a pull: the element is taken out (a moment, with the place it will be pulsing), and put down where the pointer is, as a fork. */
  const finishPull = async (clientX: number, clientY: number, fork = false) => {
    const found = await pullFind.current;
    pullFind.current = null;
    if (!found?.part) return;
    if (!fork) return void snapshotPulled(found.part, found.page, clientX, clientY);
    if (!editComponent) return;
    const part = found.part;
    // What the page has it as now: the component it is the top of, if it is, and the ones that drew it, each with what it was given.
    const captured = part && found.page ? await found.page.capture(part.selector) : null;
    if (!part || (!part.loc && !captured?.top && !captured?.markup)) {
      editComponent.problem("Restart the project's server, then try again: it tags its elements as it starts. (An element of production's own code can't be taken out: fork its component instead.)");
      return;
    }
    const [width, height] = [Math.max(Math.round(part.box.width), 48), Math.max(Math.round(part.box.height), 32)];
    // It pulses where it was let go, and the piece takes that place: the element's own top left, as it was held.
    const held = ghostAt.current;
    const size = { width: width * SCREEN_SCALE * camera.target.scale, height: height * SCREEN_SCALE * camera.target.scale };
    setPulling({ x: held?.x ?? clientX - size.width / 2, y: held?.y ?? clientY - size.height / 2, ...size, grip: held?.grip ?? { x: 0.5, y: 0.5 }, busy: true });
    // The top of a component the page uses is taken as that use: the one it is, where there are several.
    const made = await editComponent.extract({ loc: part.loc, top: captured?.top ?? undefined, owners: captured?.owners, markup: captured?.markup });
    setPulling(null);
    if (!made) return;
    const piece: Piece = { id: newId(), story: made.id, label: made.label, component: made.label, fork: made.label, ...(made.existing || made.shared ? { instance: true } : {}), props: {}, width, height };
    piece.dropped = { width, height };
    putDown(piece, held ? worldAt(held.x, held.y) : worldAt(clientX, clientY), !held);
  };
  /** Let go of an element being dragged among its siblings: the move it makes goes to the edits, or why it can't be made. */
  const endLift = async (lift: NonNullable<NonNullable<typeof drag.current>["lift"]>) => {
    const dropped = await lift.page.dragEnd();
    if (!dropped) return;
    if ("why" in dropped) picking?.onRefuse?.(dropped.why);
    else picking?.onMove?.(dropped);
  };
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
    // A press on the element that is picked in this screen drags that element among its siblings, not the screen.
    if (!event.altKey && !viewOnly && picking?.onMove && picked && picked.copyId === id) {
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
    drag.current = { x: event.clientX, y: event.clientY, from: camera.target, moved: false, pan: false, screen: id, origin: offsets[id] ?? { x: 0, y: 0 }, group: alone ? undefined : groupBase(), dup: event.altKey ? canDup : undefined, canDup };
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
    drag.current = null;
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
      void pickHolding(id, pick(event.clientX, event.clientY, event.metaKey || event.ctrlKey));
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
    const stage = frames.current.get(id)?.contentDocument?.querySelector("[data-stage]");
    const rect = stage?.getBoundingClientRect();
    if (!stage || !rect) return;
    // What is inside counts too: a fixed or absolute element (a site header) takes no room in the stage, but is as big as it is where it sits.
    let [right, bottom] = [rect.right, rect.bottom];
    for (const inner of stage.querySelectorAll("*")) {
      const box = inner.getBoundingClientRect();
      if (box.width && box.height) [right, bottom] = [Math.max(right, box.right), Math.max(bottom, box.bottom)];
    }
    const [wide, tall] = [Math.min(right - rect.left, 4000), Math.min(bottom - rect.top, 4000)];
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

  // Group (⌥⌘G) and Auto layout (⇧A): what is selected goes into a new frame, round it. Auto layout also reads how those things are
  // arranged (side by side or stacked, how far apart, how they line up) and keeps them that way. Components, texts and images for now.
  // What a group or an auto layout is made of: the selected pieces and frames (not those already inside a selected frame, which go with it).
  const layersSelected = () => {
    const now = bunchNow.current;
    const many = now.copies.length || now.frames.length;
    const chosen = many ? now.frames : shapeNow.current ? [shapeNow.current] : [];
    const frames = chosen.filter((id) => !chosen.some((other) => other !== id && framesIn(other).includes(id)));
    const inside = new Set(frames.flatMap((id) => childrenOf(id)));
    const keys = (many ? now.copies : selectedNow.current ? [selectedNow.current] : []).filter((key) => isPiece(key) && copyOf.has(key) && !inside.has(key));
    return { keys, frames };
  };
  const realBox = (key: string) => ({ id: key, x: at(key).x / SCREEN_SCALE, y: at(key).y / SCREEN_SCALE, width: widthOf(key) / SCREEN_SCALE, height: heightOf(key) / SCREEN_SCALE });
  const wrap = (withLayout: boolean) => {
    const { keys: every, frames: held } = layersSelected();
    const keys = every.filter((key) => !isFlowScreen(key));
    if ((!keys.length && !held.length) || viewOnly) return;
    const framed = shapes.filter((one) => held.includes(one.id));
    const boxes = [...keys.map((key) => ({ id: key, x: at(key).x, y: at(key).y, width: widthOf(key), height: heightOf(key) })), ...framed.map((one) => ({ id: `frame:${one.id}`, x: one.x, y: one.y, width: one.width, height: one.height }))];
    const left = Math.min(...boxes.map((box) => box.x));
    const top = Math.min(...boxes.map((box) => box.y));
    const right = Math.max(...boxes.map((box) => box.x + box.width));
    const bottom = Math.max(...boxes.map((box) => box.y + box.height));
    const id = `frame-${Math.random().toString(36).slice(2, 8)}`;
    const layout = withLayout ? detectLayout(boxes.map((box) => ({ ...box, x: box.x / SCREEN_SCALE, y: box.y / SCREEN_SCALE, width: box.width / SCREEN_SCALE, height: box.height / SCREEN_SCALE }))) : undefined;
    // The new frame goes where they were: in the frame they all share, when they do.
    const homes = new Set([...keys.map((key) => pieceByKey(key)?.parent), ...framed.map((one) => one.parent)]);
    const parent = homes.size === 1 ? [...homes][0] : undefined;
    const carried = new Set(held.flatMap((one) => [one, ...framesIn(one)]));
    setShapes((was) => [
      ...was.filter((one) => !carried.has(one.id)),
      { id, parent, name: withLayout ? "Auto layout" : "Group", x: left, y: top, width: right - left, height: bottom - top, fill: "transparent", layout },
      // What went in is drawn above it.
      ...was.filter((one) => carried.has(one.id)).map((one) => (held.includes(one.id) ? { ...one, parent: id } : one)),
    ]);
    setPieces((was) => was.map((piece) => (keys.includes(copyKey("stage", piece.id)) ? { ...piece, parent: id } : piece)));
    setBunch({ copies: [], frames: [] });
    setSelected(null);
    setShape(id);
    setMenu(null);
  };
  // Add auto layout (⇧A), as in Figma: a frame selected on its own is the thing that gets the layout (read from how what is in it already sits, or a column when it is
  // empty); anything else (several things, or one that is not a frame) is put in a new frame that has it.
  const autoLayout = () => {
    if (viewOnly) return;
    const { keys, frames: held } = layersSelected();
    const one = !keys.length && held.length === 1 ? shapes.find((item) => item.id === held[0]) : undefined;
    if (!one || one.shape) return wrap(true);
    if (one.layout) return setMenu(null);
    const inside = [
      ...pieces.filter((piece) => piece.parent === one.id && copyOf.has(copyKey("stage", piece.id))).map((piece) => ({ id: piece.id, x: at(copyKey("stage", piece.id)).x, y: at(copyKey("stage", piece.id)).y, width: widthOf(copyKey("stage", piece.id)), height: heightOf(copyKey("stage", piece.id)) })),
      ...shapes.filter((item) => item.parent === one.id).map((item) => ({ id: `frame:${item.id}`, x: item.x, y: item.y, width: item.width, height: item.height })),
    ].map((box) => ({ ...box, x: box.x / SCREEN_SCALE, y: box.y / SCREEN_SCALE, width: box.width / SCREEN_SCALE, height: box.height / SCREEN_SCALE }));
    const layout: Layout = inside.length ? detectLayout(inside) : { direction: "column", gap: 0, align: "start", padding: 0 };
    setShapes((was) => was.map((item) => (item.id === one.id ? { ...item, layout } : item)));
    setSettle((now) => now + 1);
    setMenu(null);
  };
  // Ungroup (⇧⌘G): the selected groups and frames go, and what was in them is where they were in, as it was drawn: it does not move. What is freed is selected.
  const ungroupable = () => {
    const now = bunchNow.current;
    const many = now.copies.length || now.frames.length;
    return (many ? now.frames : shapeNow.current ? [shapeNow.current] : []).filter((id) => {
      const found = shapes.find((one) => one.id === id);
      return !!found && !found.shape;
    });
  };
  const unwrap = () => {
    const chosen = ungroupable();
    if (!chosen.length || viewOnly) return;
    const gone = new Set(chosen);
    const homeOf = new Map(shapes.filter((one) => gone.has(one.id)).map((one) => [one.id, one.parent]));
    // The frame it is in now, past any that are going too.
    const lift = (parent: string | undefined) => {
      let at = parent;
      while (at && gone.has(at)) at = homeOf.get(at);
      return at;
    };
    const keys = pieces.filter((piece) => piece.parent && gone.has(piece.parent)).map((piece) => copyKey("stage", piece.id));
    const frames = shapes.filter((one) => !gone.has(one.id) && one.parent && gone.has(one.parent)).map((one) => one.id);
    setPieces((was) => was.map((piece) => (piece.parent && gone.has(piece.parent) ? { ...piece, parent: lift(piece.parent) } : piece)));
    setShapes((was) => was.filter((one) => !gone.has(one.id)).map((one) => (one.parent && gone.has(one.parent) ? { ...one, parent: lift(one.parent) } : one)));
    setMenu(null);
    if (keys.length || frames.length) chooseMade({ loose: keys, frames });
    else {
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setSelected(null);
    }
  };
  // Reset instance: a component put back as it was dropped: its props, the words typed over in it, its size, how it looks. Where it is stays.
  const instances = () => (bunchNow.current.copies.length ? bunchNow.current.copies : selectedNow.current ? [selectedNow.current] : []).filter((key) => isComponentPiece(key) && copyOf.has(key));
  const changedInstance = (piece: Piece) =>
    Object.keys(piece.props).length > 0 || !!piece.texts || !!piece.fixedWidth || !!piece.fixedHeight || !!piece.sizing || piece.radius !== undefined || piece.opacity !== undefined || !!piece.fill || !!piece.stroke || (!!piece.dropped && (piece.dropped.width !== piece.width || piece.dropped.height !== piece.height));
  // Fork: this instance becomes the project's own copy of the component, an ordinary layer there is nothing to hold back from changing.
  // The others of the same component stay as they were.
  const forkPiece = (piece: Piece) => {
    if (!editComponent || editComponent.busy) return;
    const from = piece.component ?? piece.label;
    void editComponent.fork(piece.story).then((made) => {
      if (made) setPieces((all) => all.map((one) => (one.id === piece.id ? { ...one, fork: from, label: `${from} fork` } : one)));
    });
  };
  const resetInstances = () => {
    const keys = instances();
    if (!keys.length || viewOnly) return;
    setPieces((was) =>
      was.map((piece) =>
        keys.includes(copyKey("stage", piece.id))
          ? { ...piece, props: {}, texts: undefined, fixedWidth: undefined, fixedHeight: undefined, sizing: undefined, radius: undefined, opacity: undefined, fill: undefined, stroke: undefined, strokeWidth: undefined, ...(piece.dropped ?? {}) }
          : piece,
      ),
    );
    setMenu(null);
  };
  // Hidden or locked, what is selected: each layer flips on its own, so a mixed selection all ends up the same way after two presses.
  const flipSelected = (what: "hidden" | "locked") => {
    const { keys: every, frames: held } = layersSelected();
    const keys = every.filter((key) => !isFlowScreen(key));
    if (viewOnly || (!keys.length && !held.length)) return;
    setShapes((now) => now.map((one) => (held.includes(one.id) ? { ...one, [what]: !one[what] } : one)));
    setPieces((now) => now.map((piece) => (keys.includes(copyKey("stage", piece.id)) ? { ...piece, [what]: !piece[what] } : piece)));
  };
  // What is drawn later is on top: to the front is to the end of its list, to the back the start of it.
  const reorderSelected = (front: boolean) => {
    const { keys: every, frames: held } = layersSelected();
    const keys = every.filter((key) => !isFlowScreen(key));
    if (viewOnly || (!keys.length && !held.length)) return;
    const order = <T,>(list: T[], moving: (item: T) => boolean) => [...(front ? list.filter((one) => !moving(one)) : list.filter(moving)), ...(front ? list.filter(moving) : list.filter((one) => !moving(one)))];
    if (held.length) setShapes((now) => order(now, (one) => held.includes(one.id)));
    if (keys.length) setPieces((now) => order(now, (piece) => keys.includes(copyKey("stage", piece.id))));
  };
  // Takes the layout off a frame that has one: what is in it stays where it is drawn.
  const removeLayout = () => {
    const { frames: held } = layersSelected();
    if (viewOnly || !held.length) return;
    setShapes((now) => now.map((one) => (held.includes(one.id) && one.layout ? { ...one, layout: undefined } : one)));
    setSettle((value) => value + 1);
  };
  const deleteSelected = () => {
    const { keys: all, frames: every } = layersSelected();
    const keys = all.filter((key) => !isFlowScreen(key));
    // A flow's section is taken off in the viewer, with its screens.
    const held = every.filter((id) => !isFlow(shapes.find((one) => one.id === id)));
    if (viewOnly || (!keys.length && !held.length)) return;
    deleteGroupNow.current({ copies: keys, frames: held });
    setSelected(null);
    setShape(null);
  };
  const wrapNow = useRef(wrap);
  const unwrapNow = useRef(unwrap);
  const detachNow = useRef<() => void>(() => {});
  const autoLayoutNow = useRef(autoLayout);
  const actsNow = useRef({ flipSelected, reorderSelected });
  const {  } = useArrangeKeys({ actsNow, autoLayout, autoLayoutNow, box, detachInstance, detachNow, flipSelected, reorderSelected, selectedNow, unwrap, unwrapNow, wrap, wrapNow });
  // The menu under the right button: on what is pressed, which is selected first unless it is already part of the selection.
  const [menu, setMenu] = useState<{ x: number; y: number; client: { x: number; y: number }; paste: boolean; bare: boolean } | null>(null);
  const { notify } = useStudioActions();
  // A link copied for an engineer's agent: made while the tap is still the tap (Safari only lets a page write the clipboard straight from one), so the clipboard is handed a promise of it.
  // The menu stays in view: where it was opened unless that would take it past an edge of what can be seen of the canvas (the window, and the part of it the canvas has), and as tall as the
  // room there is, scrolling when its sections are taller. Placed after it is drawn, and again as its size changes (what is picked arrives a moment later and adds to it).
  const menuBox = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const element = menuBox.current;
    const canvas = box.current;
    if (!menu || !element || !canvas) return undefined;
    const place = () => {
      const room = canvas.getBoundingClientRect();
      const [left, top] = [Math.max(room.left, 0) + MENU_MARGIN, Math.max(room.top, 0) + MENU_MARGIN];
      const [right, bottom] = [Math.min(room.right, window.innerWidth) - MENU_MARGIN, Math.min(room.bottom, window.innerHeight) - MENU_MARGIN];
      element.style.maxHeight = `${Math.max(bottom - top, 80)}px`;
      const [width, height] = [element.offsetWidth, element.offsetHeight];
      const at = { x: Math.min(Math.max(room.left + menu.x, left), Math.max(left, right - width)), y: Math.min(Math.max(room.top + menu.y, top), Math.max(top, bottom - height)) };
      element.style.left = `${at.x - room.left}px`;
      element.style.top = `${at.y - room.top}px`;
    };
    place();
    const watching = new ResizeObserver(place);
    watching.observe(element);
    return () => watching.disconnect();
  }, [menu]);
  const nearNotes = useRef<string[]>([]);
  const copyLink = (loc: string) => {
    if (!agentLink) return;
    const link = agentLink(loc, nearNotes.current);
    const copied =
      typeof ClipboardItem === "undefined"
        ? link.then((text) => navigator.clipboard.writeText(text))
        : navigator.clipboard.write([new ClipboardItem({ "text/plain": link.then((text) => new Blob([text], { type: "text/plain" })) })]);
    copied.then(
      () => notify("Copied the link for an agent"),
      () => notify("Couldn't copy the link", true),
    );
  };
  // A link to one screen or flow: this page, on its canvas, with the layer to go to.
  const copyDeepLink = (id: string) => {
    // A share link, so it opens without the password or a name: pinned to this version, on its canvas, at the layer. On a share page the address already is one.
    if (!viewOnly && cloud) return copyShareLink(cloud.slug, notify, "Copied the link", { key: cloud.version, focus: id });
    const url = new URL(window.location.href);
    url.searchParams.set("canvas", "1");
    url.searchParams.set("focus", id);
    url.searchParams.delete("find");
    url.hash = viewOnly ? "#canvas" : "";
    void copyWords(url.toString(), "Copied the link");
  };
  const copyWords = (text: string, done: string) => navigator.clipboard.writeText(text).then(() => notify(done), () => notify("Couldn't copy", true));
  const openMenu = (event: React.MouseEvent, on: { copy?: string; frame?: string }) => {
    event.preventDefault();
    event.stopPropagation();
    // Looking at the code (Dev, or a share page): nothing is changed from the menu, but what is pressed is picked so it can be copied from it.
    if (viewOnly) {
      const rect = box.current!.getBoundingClientRect();
      if (picking && !on.frame) void pick(event.clientX, event.clientY, true);
      return setMenu({ x: event.clientX - rect.left, y: event.clientY - rect.top, client: { x: event.clientX, y: event.clientY }, paste: false, bare: !on.copy && !on.frame });
    }
    const now = bunchNow.current;
    if (!(on.copy && now.copies.includes(on.copy)) && !(on.frame && now.frames.includes(on.frame))) {
      setBunch({ copies: [], frames: [] });
      setSelected(on.copy ?? null);
      setShape(on.frame ?? null);
    }
    const rect = box.current!.getBoundingClientRect();
    // On the bare canvas there is nothing selected to act on: the menu is only for putting down what was copied.
    const paste = lastCopied.current === "part" ? !!heldPart.current : !!held.current;
    setMenu({ x: event.clientX - rect.left, y: event.clientY - rect.top, client: { x: event.clientX, y: event.clientY }, paste, bare: !on.copy && !on.frame });
  };
  useEffect(() => {
    if (!menu) return undefined;
    const close = (event: Event) => {
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !(event.target as Element).closest("[data-menu]")) setMenu(null);
    };
    window.addEventListener("pointerdown", close, true);
    window.addEventListener("keydown", close, true);
    return () => {
      window.removeEventListener("pointerdown", close, true);
      window.removeEventListener("keydown", close, true);
    };
  }, [menu]);
  // A frame with a layout keeps what is in it laid out: in the order it sits in, spaced and lined up as the layout says, and the
  // frame as big as that. Not while something is being dragged (it follows the pointer), and again when it is let go.
  const holdLayout = useRef(false);
  // Each pinned layer's distances to its frame's edges, and the frame as it was when they were read; what it was last sent to, until it gets there.
  const pinMemo = useRef(new Map<string, { parent: { x: number; y: number; width: number; height: number }; left: number; right: number; top: number; bottom: number; cx: number; cy: number; sent?: { x: number; y: number; width: number; height: number; at: number } }>());
  const { frameMode, setSettle } = useFrameLayout({ at, byId, childrenOf, copyOf, fitComponent, fitText, framesByParent, framesIn, heightOf, holdLayout, offsets, pieceByKey, pieces, pinMemo, realBox, setOffsets, setPieces, setShapes, shapes, widthOf });

  // The layers: frames with what is in them, then what is on its own, then the prototype's screens. Folded frames are kept here.
  const [folded, setFolded] = useState<ReadonlySet<string>>(new Set());
  // A screen's elements, and each of them, are folded until opened (or until one in them is selected).
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(new Set());
  const layerRows = (): LayerRow[] => {
    const rows: LayerRow[] = [];
    const frameIds = new Set(shapes.map((one) => one.id));
    const piecesByFrame = groupByParent(pieces.filter((piece) => copyOf.has(copyKey("stage", piece.id))));
    // The elements of a page, from where its real content starts (`start`: -1 for the whole page), each folded until opened.
    const nodeRows = (id: string, tree: PageTree, start: number, depth: number, pickedIx: number) => {
      const add = (ix: number, level: number) => {
        const kids = childrenIn(tree, ix);
        const here = unfolded.has(`node:${id}:${tree.selector[ix]}`);
        rows.push({ id: `${id}:${ix}`, kind: "node", name: tree.name[ix], depth: level, expandable: kids.length > 0, open: here, selected: ix === pickedIx, copy: id, ix, ...(tree.component?.[ix] ? { component: true } : {}) });
        if (here) for (const kid of kids.slice(0, 200)) add(kid, level + 1);
      };
      for (const root of childrenIn(tree, start)) add(root, depth);
    };
    // A component's page is the stage with the component in it: the layers start inside whatever wrappers hold nothing else (as picking does), so the stage is never seen.
    const contentStart = (tree: PageTree) => {
      let at = -1;
      for (let kids = childrenIn(tree, at); kids.length === 1; kids = childrenIn(tree, at)) at = kids[0];
      return at;
    };
    const pieceRows = (piece: Piece, depth: number) => {
      const id = copyKey("stage", piece.id);
      const text = String(piece.props.text ?? "").replace(/\s+/g, " ").trim();
      const row: LayerRow = { id, kind: piece.kind === "state" ? "screen" : (piece.kind ?? "component"), name: piece.kind === "text" ? text || "Text" : piece.label, depth, own: true, hovered: hoverLayer === id, hidden: piece.hidden, locked: piece.locked, selected: selected === id || bunch.copies.includes(id), ...(piece.fork ? { fork: true } : {}), ...(isMaster(piece) ? { master: true } : {}) };
      if (piece.kind && piece.kind !== "state") return void rows.push(row);
      const tree = trees[id];
      const pickedHere = picked?.copyId === id ? picked.part.selector : null;
      const pickedIx = tree && pickedHere ? tree.selector.indexOf(pickedHere) : -1;
      const open = unfolded.has(`screen:${id}`);
      // A fork is code, and all of it is its own: its layers begin at its top element (the `<section>` of a section), not inside the wrappers that hold one thing.
      const start = piece.kind === "state" ? -1 : tree ? (isMaster(piece) && tree.stage !== undefined ? tree.stage : contentStart(tree)) : -1;
      // What is picked below the component's root is what is selected, not the component; the root itself (or a wrapper above it) is the component.
      let below = false;
      if (tree && pickedIx >= 0) {
        below = true;
        for (let at = start; at >= 0; at = tree.parent[at]) if (at === pickedIx) below = false;
      }
      rows.push({ ...row, selected: row.selected && !below, expandable: !tree || childrenIn(tree, start).length > 0, open });
      if (open && tree) nodeRows(id, tree, start, depth + 1, pickedIx);
    };
    // Frames, with the frames and pieces in them beneath, however deep.
    const frameRows = (frame: CanvasFrame, depth: number) => {
      const kids = [...(piecesByFrame.get(frame.id) ?? [])].reverse();
      const inner = [...(framesByParent.get(frame.id) ?? [])].reverse();
      const open = !folded.has(frame.id);
      rows.push({ id: frame.id, kind: "frame", shape: frame.shape, name: frame.name, depth, own: true, hidden: frame.hidden, locked: frame.locked, expandable: kids.length + inner.length > 0, open, selected: shape === frame.id || bunch.frames.includes(frame.id) });
      if (!open) return;
      for (const one of inner) frameRows(one, depth + 1);
      for (const piece of kids) pieceRows(piece, depth + 1);
    };
    if (!isolated) for (const frame of [...shapes].reverse()) if (!frame.parent || !frameIds.has(frame.parent)) frameRows(frame, 0);
    for (const piece of isolated ? [basePiece, ...isoPieces].filter((one): one is Piece => !!one) : [...pieces].reverse()) if ((isolated || !piece.parent || !frameIds.has(piece.parent)) && copyOf.has(copyKey("stage", piece.id))) pieceRows(piece, 0);
    for (const one of kept) {
      if (isPiece(one.id) || !copyOf.has(one.id) || isolated) continue;
      const tree = trees[one.id];
      const pickedHere = picked?.copyId === one.id ? picked.part.selector : null;
      const pickedIx = tree && pickedHere ? tree.selector.indexOf(pickedHere) : -1;
      const open = unfolded.has(`screen:${one.id}`);
      rows.push({ id: one.id, kind: "screen", name: devices.length > 1 ? `${one.screen.name} · ${one.device.name}` : one.screen.name, depth: 0, expandable: true, open, selected: (selected === one.id || bunch.copies.includes(one.id)) && pickedIx < 0, device: one.device.id });
      if (open && tree) nodeRows(one.id, tree, -1, 1, pickedIx);
    }
    // What is inside a selected layer is tinted too, more lightly, as part of the selection.
    let inside = -1;
    for (const row of rows) {
      if (inside >= 0 && row.depth > inside) row.within = true;
      else inside = row.selected ? row.depth : -1;
    }
    // Everything under a component (its root row, or a component dropped on the canvas) is the component's, so it is tinted as one.
    let held = -1;
    for (const row of rows) {
      if (held >= 0 && row.depth > held) row.inside = true;
      else held = (row.kind === "component" && !row.master) || row.component ? row.depth : -1;
    }
    return rows;
  };
  const pageFor = (id: string) => {
    const frame = frames.current.get(id);
    return copyPages.current.get(id) ?? (frame ? pageOf(frame) : isDrawn(id) ? NO_PAGE : null);
  };
  // A selected component's own props (what it was drawn with, read from the page), so they can be changed from its panel.
  const [rootProps, setRootProps] = useState<{ id: string; name: string; values: Record<string, string | number | boolean> } | null>(null);
  // A component drawn directly has no page to ask: its props are its baseline with what was changed laid over (the plain ones, which is what a field can show).
  const selectedEntry = selected ? directOf(pieceByKey(selected), cloud?.slug) : undefined;
  const directProps =
    selected && selectedEntry
      ? {
          id: selected,
          name: STUDIO_COMPONENTS.find((one) => one.id === selectedEntry.id)?.label ?? selectedEntry.id,
          values: Object.fromEntries(Object.entries({ ...selectedEntry.props, ...pieceByKey(selected)?.props }).filter(([key, value]) => key !== "theme" && ["string", "number", "boolean"].includes(typeof value))) as Record<string, string | number | boolean>,
        }
      : null;
  const propsShown = directProps ?? rootProps;
  // On the studio's own canvas, what each prop of the selected component can be (the options of a `variant`, say), read from the component's own file.
  const [propSpecs, setPropSpecs] = useState<{ name: string; specs: PropSpec[] } | null>(null);
  const specsOf = propsShown?.name;
  useEffect(() => {
    if (cloud?.slug !== STUDIO_CANVAS || !specsOf) return undefined;
    let stale = false;
    void designSystemOf(STUDIO_CANVAS, specsOf).then((result) => {
      if (!stale && result.ok) setPropSpecs({ name: specsOf, specs: result.value.props });
    });
    return () => {
      stale = true;
    };
  }, [cloud?.slug, specsOf]);
  const optionsOf = (key: string) => {
    const spec = propSpecs && propSpecs.name === propsShown?.name ? propSpecs.specs.find((one) => one.name === key) : undefined;
    return spec?.kind === "options" ? spec.options : undefined;
  };
  const propsComponent = selected && isPiece(selected) && !picked && pieceByKey(selected) && !pieceByKey(selected)!.kind && !isMaster(pieceByKey(selected)) ? selected : null;
  const propsKey = JSON.stringify(pieceByKey(propsComponent ?? "")?.props ?? null);
  useEffect(() => {
    if (!propsComponent) return undefined;
    let stale = false;
    // A moment for the page to have drawn (it may have just loaded again with new props).
    const timer = window.setTimeout(async () => {
      const page = pageFor(propsComponent);
      const tree = await page?.tree();
      if (!page || !tree) return;
      for (let at = 0; at < Math.min(tree.selector.length, 8); at++) {
        const part = await page.partOf(tree.selector[at], pieceComponent(propsComponent));
        if (stale) return;
        if (part?.component) return setRootProps({ id: propsComponent, name: part.component.name, values: part.component.props });
      }
      setRootProps(null);
    }, 350);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [propsComponent, propsKey, pagesSeen]);
  // The layers' trees, read from each screen that is open (and again when a page loads or comes), one page at a time.
  const [trees, setTrees] = useState<Record<string, PageTree>>({});
  const openScreens = kept.filter((one) => (!pieceByKey(one.id)?.kind || pieceByKey(one.id)?.kind === "state") && (unfolded.has(`screen:${one.id}`) || picked?.copyId === one.id)).map((one) => one.id).join(" ");
  useEffect(() => {
    let stale = false;
    const timers: number[] = [];
    // A live page may not be there yet: it is asked again a few times.
    const read = (id: string, tries: number) => {
      void pageFor(id)
        ?.tree()
        .then((tree) => {
          if (stale) return;
          if (tree?.parent.length) setTrees((now) => ({ ...now, [id]: tree }));
          else if (tries > 0) timers.push(window.setTimeout(() => read(id, tries - 1), 600));
        });
    };
    for (const id of openScreens ? openScreens.split(" ") : []) read(id, 8);
    return () => {
      stale = true;
      timers.forEach((timer) => window.clearTimeout(timer));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openScreens, pagesSeen]);
  // An element picked on the canvas is shown: what leads to it is opened, once, and can be closed again by hand.
  const pickedSelector = picked?.part.selector;
  const pickedScreen = picked?.copyId;
  const pickedTree = pickedScreen ? trees[pickedScreen] : undefined;
  useEffect(() => {
    if (!pickedScreen || !pickedSelector || !pickedTree) return undefined;
    const frame = requestAnimationFrame(() => {
      const keys = [`screen:${pickedScreen}`];
      for (let at = pickedTree.parent[pickedTree.selector.indexOf(pickedSelector)]; at !== undefined && at >= 0; at = pickedTree.parent[at]) keys.push(`node:${pickedScreen}:${pickedTree.selector[at]}`);
      setUnfolded((now) => (keys.every((key) => now.has(key)) ? now : new Set([...now, ...keys])));
    });
    return () => cancelAnimationFrame(frame);
  }, [pickedScreen, pickedSelector, pickedTree]);
  // The pointer over a row outlines what it stands for on the canvas, as hovering that would.
  const [rowBox, setRowBox] = useState<{ copyId: string; box: Box } | null>(null);
  const rowAsk = useRef(0);
  const hoverRow = (row: LayerRow | null) => {
    rowAsk.current++;
    const ask = rowAsk.current;
    setHoverShape(row?.kind === "frame" ? row.id : null);
    setHoverLayer(row && row.kind !== "frame" && row.kind !== "node" ? row.id : null);
    const selector = row?.kind === "node" && row.copy !== undefined && row.ix !== undefined ? trees[row.copy]?.selector[row.ix] : undefined;
    const page = row?.copy ? pageFor(row.copy) : null;
    if (!row?.copy || !selector || !page) return setRowBox(null);
    void page.boxOf(selector).then((box) => ask === rowAsk.current && setRowBox(box ? { copyId: row.copy!, box: row.component || row.inside ? { ...box, component: true } : box } : null));
  };
  const selectLayer = async (row: LayerRow, shift: boolean) => {
    if (row.kind === "node" && row.copy !== undefined && row.ix !== undefined && isComponentPiece(row.copy)) {
      // An element inside a component instance is shown in the layers, but what is selected is the instance: its elements are not edited as a page (that would change every instance).
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setPickedOn(null);
      if (pickingNow.current?.target) pickingNow.current.onPick(null, null);
      letGoInspect.current();
      setSelected(row.copy);
      return;
    }
    if (row.kind === "node" && row.copy !== undefined && row.ix !== undefined) {
      // An element of a screen: picked as a tap on it would, for the edit panel.
      const page = pageFor(row.copy);
      const selector = trees[row.copy]?.selector[row.ix];
      const part = page && selector ? await page.partOf(selector) : null;
      const copy = copyOf.get(row.copy);
      if (!page || !part || !copy) return;
      setBunch({ copies: [], frames: [] });
      setShape(null);
      setSelected(row.copy);
      setPickedOn({ selector: part.selector, copyId: row.copy });
      setEchoes([]);
      void echo(copy, part.selector, (frame) => selectorBox(frame, part.selector));
      // As a tap on it would: a live screen is handed over as its frame, a copy as its document.
      const frame = frames.current.get(row.copy) ?? null;
      picking?.onPick(frame, part, frame ? null : page.scope);
      return;
    }
    if (shift) return row.kind === "frame" ? toggleSelected(undefined, row.id) : toggleSelected(row.id);
    setBunch({ copies: [], frames: [] });
    if (pickingNow.current?.target) pickingNow.current.onPick(null, null);
    letGoInspect.current();
    setSelected(row.kind === "frame" ? null : row.id);
    setShape(row.kind === "frame" ? row.id : null);
  };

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
  // An element's box in its screen's own pixels, outlined on the canvas as it is now.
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
  // Any other working copy runs on a dev server the studio can't look into: a few hidden frames read its screens through the prototype's bridge, in turn, instead of every screen being a live app at once.
  // The one-app page makes the screens of the flow; recorded screens (addresses of their own) are still read through the bridge.
  const bridgeOn = probed && base.endsWith("/v0-0");
  const oneAppLayer = useRef<HTMLIFrameElement>(null);
  const [oneAppDone, setOneAppDone] = useState(false);
  const srcOfScreen = (screen: FlowScreen) => `${withParams(screen.url ?? base, screen.params)}${Object.keys(screen.params).length ? "&" : "?"}${PREVIEW_QUERY}`;
  const onOneApp = (id: string, screen: FlowScreen) => oneApp && !screen.url && !isPiece(id) && copyOf.has(id) && inIsolation(id);
  // A kept or recorded state of a screen is read like any other, its presses (if it has any) played inside the page by its own bridge.
  const onBridge = (id: string, screen: FlowScreen) => bridgeOn && asCopies && (isPiece(id) ? pieceByKey(id)?.kind === "state" : !oneApp && !screen.url) && copyOf.has(id) && inIsolation(id);
  const bridgeScreens = kept.filter(({ id, screen }) => onBridge(id, screen)).map(({ id, screen, device: on }) => ({ id, src: srcOfScreen(screen), width: on.width, viewport: on.height, height: pieceByKey(id)?.kind === "state" ? pageHeight(id) : 0, steps: pieceByKey(id)?.state?.steps }));
  const bridgeSet = JSON.stringify(bridgeScreens.map((one) => [one.id, one.src, one.width, one.height]));
  const bridgeLatest = useRef(bridgeScreens);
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
    for (const one of bridgeLatest.current) readThroughBridge({ src: one.src, width: one.width, height: one.height, steps: one.steps, viewport: one.viewport, to: base.replace(/\/$/, ""), rank: nearView.current(one.id) });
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
          win.postMessage({ type: "studio:snapshot:ask", id: one.id }, "*");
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
  const hasProperties = !!selectedPiece || grouped || frameSelected;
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
    const link: MenuItem[] = [...(linkId ? [{ label: "Copy link", run: () => copyDeepLink(linkId) }] : []), ...(noteKey ? [{ label: pieceByKey(noteKey)?.story ? "Edit note" : "Add note", run: () => setNoting(noteKey) }] : [])];

    const flowScreen = keys.length === 1 && !held.length && isFlowScreen(keys[0]) ? keys[0] : undefined;
    if (flowScreen) {
      // A flow's screen is not shaped or moved: its menu is only what can be done with it.
      sections.push([...link, ...(viewOnly ? [] : [{ label: usingId === flowScreen ? "Stop interacting" : "Interact", keys: "⌘I", run: () => void toggleUsing.current() }])], view);
    } else if (one && isFlow(one)) {
      // A flow is changed in its viewer, not shaped like a section: its menu is only what can be done with it.
      sections.push([...link, ...(viewOnly ? [] : [{ label: "Play flow", run: () => playFlow(one) }, { label: "Open in viewer", run: () => setViewing({ at: Date.now(), section: one }) }])], view);
    } else if (viewOnly) {
      sections.push(link, code, view);
    } else if (menu.bare) {
      sections.push([{ label: "Paste here", run: () => pasteAt(menu.client), off: !menu.paste }, { label: "Select all", keys: "⌘A", run: () => void clipNow.current.selectAll() }], view);
    } else {
      const canCopy = anySelected || !!picked;
      sections.push(
        link,
        [
          { label: "Copy", keys: "⌘C", run: () => void clipNow.current.copy(), off: !canCopy },
          { label: "Cut", keys: "⌘X", run: () => void clipNow.current.cut(), off: !anySelected },
          { label: "Paste here", run: () => pasteAt(menu.client), off: !menu.paste },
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
        // The piece is taken now, as the menu is drawn: by the time the item is pressed the selection may have moved on.
        (() => {
          const key = selectedNow.current;
          const piece = key ? pieceByKey(key) : undefined;
          const part = picked && picked.copyId === key ? picked.part : null;
          const nested = part ? (part.component?.name ?? part.inside) : null;
          const runs = !!key && copyOf.has(key) && (!piece || piece.kind === "state" || !!piece.fork);
          return [
            ...(runs ? [{ label: usingId === key ? "Stop interacting" : "Interact", keys: "⌘I", run: () => void toggleUsing.current() }] : []),
            ...(key && piece && directOf(piece, cloud?.slug) ? [{ label: "Detach instance", keys: "⌥⌘B", run: () => void detachInstance(key) }] : []),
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
            holdLayout.current = true;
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
          holdLayout.current = false;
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
      style={{ ...(placing && !panning ? { cursor: comments?.noting ? NOTE_CURSOR : COMMENT_CURSOR } : {}), background: page && !page.hidden ? `color-mix(in srgb, ${page.color} ${Math.round((page.opacity ?? 1) * 100)}%, transparent)` : undefined }}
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
          return <FrameBox key={one.id} one={one} clip={clip} hidden={hidden} locked={locked} outline={outline} scale={outline ? view.scale : 1} popping={popping === one.id} handlers={frameHandlers} hover={hover} camera={camera} />;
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
              className={`absolute block text-left outline-none ${isPiece(id) ? "[&>span[aria-hidden]]:border-0 [&>span[aria-hidden]]:bg-transparent" : "overflow-hidden rounded-[calc(var(--r-device)*0.5)] bg-surface"} ${arrived(id) ? "" : "pointer-events-none"}`}
            >
              <ScreenSurface
                held={!probed || onOneApp(id, screen) || onBridge(id, screen)}
                rank={() => nearView.current(id)}
                components={pieceComponent(id)}
                asCopies={asCopies}
                // A flow's screen is copied at the height it has: pulled taller, it is read again at that height.
                copyHeight={pieceByKey(id)?.kind === "state" ? pageHeight(id) : 0}
                live={usingId === id || (!!inspect && inspectLive === id)}
                interactive={usingId === id}
                onLeave={() => setUsing(null)}
                registerCopy={(page) => {
                  if (page) {
                    copyPages.current.set(id, page);
                    if (isPiece(id)) requestAnimationFrame(() => applyFixed(id));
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
                src={`${withParams(screen.url ?? base, screen.params)}${Object.keys(screen.params).length ? "&" : "?"}${PREVIEW_QUERY}`}
                device={on}
                replay={pieceByKey(id)?.kind === "state" ? pieceByKey(id)?.state?.steps : undefined}
                still={pieceByKey(id)?.kind === "state"}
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
                className={`[transform:scale(calc(1/var(--k,1)))] [transform-origin:0_100%] absolute select-none truncate text-11 font-medium ${one.section ? "rounded-[var(--r-lg)] bg-surface-inset px-2.5 py-1 leading-4" : ""} ${placing || framing || one.locked ? "pointer-events-none" : "pointer-events-auto cursor-default"} ${shape === one.id || bunch.frames.includes(one.id) ? "text-foreground" : "text-foreground-muted"}`}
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
                    aria-label={piece.fork ? "Fork" : "Component"}
                    style={{ left: spot.x, top: spot.y - 6 - size, width: size, height: size }}
                    className={`pointer-events-none absolute grid place-items-center rounded-[var(--r-xs)] text-[var(--mark-foreground)] ${piece.fork ? "bg-[var(--fork)]" : "bg-[var(--component)]"}`}
                  >
                    <span style={{ width: Math.round(size / 2), height: Math.round(size / 2) }} className="grid [&>svg]:size-full">
                      <ComponentIcon />
                    </span>
                  </span>
                ) : null}
                {/* Isolated, each width says which it is. */}
                {isolated ? (
                  <span style={{ left: spot.x + (main ? size + 4 : 0) + (piece.fork && !temporary ? 2 * (size + 4) : 0), top: spot.y - 6 - size, height: size }} className="pointer-events-none absolute flex items-center text-11 tabular-nums text-foreground-muted">
                    {piece.width}
                  </span>
                ) : null}
                {/* A fork runs: this lets it be used, to open an accordion or press a tab, and then let go of to edit what that shows. Its own, so nothing else on the canvas stops being editable. */}
                {piece.fork && !temporary ? (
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
                {piece.fork && !temporary ? (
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
            if (stateScreen && renaming === id)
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
                    if (name && name !== screen.name) renameLayer(id, name);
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
                onDoubleClick={() => stateScreen && !viewOnly && setRenaming(id)}
                onPointerDown={(event) => grab(event, id)}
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
                      if (text !== null) {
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
                resizeCard.current = { x: event.clientX, width: cardWidth };
              }}
              onPointerMove={(event) => {
                const start = resizeCard.current;
                if (start) setCardWidth(Math.min(PROPERTIES_MAX, Math.max(PROPERTIES_MIN, Math.round(start.width + start.x - event.clientX))));
              }}
              onPointerUp={() => {
                resizeCard.current = null;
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
                const filling = !!frame?.layout;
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
              onAlign={frame ? alignSelected : undefined}
              pin={frame && !frame.layout ? { x: piece.pin?.x ?? "none", y: piece.pin?.y ?? "none", onChange: (axis, value) => pinLayer(selected, axis, value) } : undefined}
              look={{ radius: piece.radius, opacity: piece.opacity, fill: piece.fill, stroke: piece.stroke, strokeWidth: piece.strokeWidth, lockRatio: piece.lockRatio }}
              onLook={(patch) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, ...patch } : one)))}
              fork={piece.fork}
              instance={!!piece.instance}
              component={!piece.kind && !isMaster(piece) ? { onFork: editComponent && !piece.fork && !directOf(piece, cloud?.slug) ? () => forkPiece(piece) : undefined, onDetach: directOf(piece, cloud?.slug) ? () => void detachInstance(selected) : undefined, forking: editComponent?.busy, props: propsShown?.id === selected ? Object.entries(propsShown.values).map(([key, value]) => ({ key, value, changed: key in piece.props, options: optionsOf(key) })) : [], onProp: (key, value) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, props: { ...one.props, [key]: value } } : one))), variants: variants.map((one) => ({ id: one.id, label: variantLabel(one.name) })), current: piece.story, changed: Object.keys(piece.props).length > 0, onVariant: (story) => showVariant(selected, story), onReset: () => showVariant(selected, piece.story) } : undefined}
              image={piece.kind === "image" ? { fit: piece.props.fit === "fit" || piece.props.fit === "stretch" ? piece.props.fit : "fill", onFit: (fit) => setPieces((all) => all.map((one) => (copyKey("stage", one.id) === selected ? { ...one, props: { ...one.props, fit } } : one))), onReplace: (file) => replaceImage(selected, file) } : undefined}
              text={piece.kind === "text" ? { size: Number(piece.props.size) || 24, typeStyle: typeof piece.props.typeStyle === "string" ? piece.props.typeStyle : undefined, sizeVar: typeof piece.props.sizeVar === "string" ? piece.props.sizeVar : undefined, weight: Number(piece.props.weight) || 400, color: String(piece.props.color ?? "#111111"), align: (piece.props.align as TextStyle["align"]) ?? "left", italic: !!piece.props.italic, decoration: typeof piece.props.decoration === "string" && piece.props.decoration ? piece.props.decoration : undefined, textShadow: typeof piece.props.textShadow === "string" && piece.props.textShadow ? piece.props.textShadow : undefined, family: piece.props.family ? String(piece.props.family) : undefined, lineHeight: Number(piece.props.lineHeight) || undefined, letterSpacing: Number(piece.props.letterSpacing) || undefined } : undefined}
              onText={(patch) => styleText(selected, patch)}
              typeStyles={cloud?.slug === STUDIO_CANVAS ? typeStylesNow() : undefined}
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
              }} onAutoLayout={(direction) => { const boxes = [...pieces.filter((piece) => piece.parent === shape && copyOf.has(copyKey("stage", piece.id))).map((piece) => realBox(copyKey("stage", piece.id))), ...shapes.filter((one) => one.parent === shape).map((one) => ({ id: one.id, x: one.x / SCREEN_SCALE, y: one.y / SCREEN_SCALE, width: one.width / SCREEN_SCALE, height: one.height / SCREEN_SCALE }))]; updateFrame(shape!, { layout: { ...detectLayout(boxes), ...(direction ? { direction } : {}) } }); }} />
        </div>
      ) : null}
            </div>
          </div>
        </div>
      </div>


      {/* A screen opened to be used: it grows from where it stood into the middle of the canvas, over a blurred scrim, with Done above it. The selected screen's page is kept ready here, out of sight, so opening it shows no loading. */}
      <InteractOverlay base={base} closeInteract={closeInteract} controls={controls} copyOf={copyOf} copyToCanvas={copyToCanvas} fit={fit} inApp={inApp} interact={interact} loadedId={loadedId} picking={picking} previewControls={previewControls} previewFrame={previewFrame} previewOptions={previewOptions} scrolledDown={scrolledDown} setLoadedId={setLoadedId} setPreviewOptions={setPreviewOptions} setScrolledDown={setScrolledDown} shownId={shownId} size={size} standing={standing} stopWatching={stopWatching} viewOnly={viewOnly} zoom={zoom} />
      <DrawingPreviews addFrame={addFrame} addShape={addShape} addText={addText} finishPath={finishPath} framing={framing} lasso={lasso} penAt={penAt} penned={penned} pulledTo={pulledTo} setFraming={setFraming} setPenAt={setPenAt} setPenned={setPenned} setSketch={setSketch} shaping={shaping} sketch={sketch} texting={texting} />
      {/* One card at the top left: the version, closing the canvas and the layers button, and under them the layers when open. */}
      <LayersCard docked={docked} hover={hover} hoverRow={hoverRow} layerRows={layerRows} layersOpen={layersOpen} layersWidth={layersWidth} moveLayer={moveLayer} renameLayer={renameLayer} resizeLayersRef={resizeLayers} selectLayer={selectLayer} setFolded={setFolded} setLayersWidth={setLayersWidth} setUnfolded={setUnfolded} toggleLayer={toggleLayer} topLeft={topLeft} trees={trees} uiHidden={uiHidden} viewOnly={viewOnly} />
      {menu ? (
        <div
          ref={menuBox}
          data-menu=""
          data-ui=""
          // The canvas leaves a plain scroll over this to it: a long menu scrolls, and does not pan what is behind.
          data-scroll=""
          role="menu"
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
        {viewing ? <FlowViewer key={viewing.at} open flow={viewing.section ? flowOf(viewing.section) : null} prototype={base} device={deviceOfFlow(viewing.section)} devices={DEVICES} onClose={() => setViewing(null)} onSave={(made, on) => { placeFlow(made, viewing.section ?? undefined, on); setViewing(null); }} onDelete={viewing.section && !viewOnly ? () => { deleteFlow(viewing.section!); setViewing(null); } : undefined} /> : null}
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
            </>
          ) : null}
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
      <ZoomMarquee framing={framing} marquee={marquee} setMarquee={setMarquee} zoomAt={zoomAt} zoomTo={zoomTo} zooming={zooming} />
    </div>
  );
}
