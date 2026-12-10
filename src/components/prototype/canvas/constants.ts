/** A pointer from a drawing, its point at `x y`; the usual crosshair where drawings aren't used. */
export const drawnCursor = (svg: string, x: number, y: number) => `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${x} ${y}, crosshair`;

/** Placing a comment: a speech bubble, its tail where the comment lands. */
export const COMMENT_CURSOR = drawnCursor("<svg xmlns='http://www.w3.org/2000/svg' width='28' height='28' viewBox='0 0 28 28'><path d='M3 25V9a6 6 0 0 1 6-6h10a6 6 0 0 1 6 6v6a6 6 0 0 1-6 6H8z' fill='#111' stroke='#fff' stroke-width='2' stroke-linejoin='round'/></svg>", 3, 25);

/** Placing a note for the developers: a dot with its dotted line out to a box, the dot where the note lands. */
export const NOTE_CURSOR = drawnCursor("<svg xmlns='http://www.w3.org/2000/svg' width='32' height='28' viewBox='0 0 32 28'><path d='M8 14h6' stroke='#fff' stroke-width='4'/><path d='M8 14h6' stroke='#111' stroke-width='1.5' stroke-dasharray='2 2'/><rect x='14' y='6' width='15' height='16' rx='3' fill='#111' stroke='#fff' stroke-width='2'/><circle cx='5' cy='14' r='3.5' fill='#111' stroke='#fff' stroke-width='2'/></svg>", 5, 14);

/** How big a screen is drawn on the canvas, as a share of the phone's real size. */
export const SCREEN_SCALE = 0.5;

/** How thick the invisible strip along each edge is, in screen pixels: the width of the handle it replaces, and how far a corner's own handle reaches along it. */
export const EDGE_GRIP = 8;

/** The properties card's width: where it opens, and the most it can be dragged to (mirrors `--properties-min-width` and `--properties-max-width` in tokens.css). Kept per browser. */
export const PROPERTIES_MIN = 230;

export const PROPERTIES_MAX = 400;

export const PROPERTIES_KEY = "canvas-properties-width";

/** The docked layers panel's least and most (mirrors `--layers-min-width` and `--layers-max-width` in tokens.css). Kept per browser. */
export const LAYERS_MIN = 230;

export const LAYERS_MAX = 400;

export const LAYERS_KEY = "canvas-layers-width";

/** How far from the edge of what can be seen the right-click menu stays. */
export const MENU_MARGIN = 8;

/** Where a duplicate with nothing to go by is put: this far (canvas units) to the right of the original. */
export const DUPLICATE_GAP = 16;

/** The nearest whole pixel as the panel shows it (the canvas draws at half size, so that is a multiple of half a unit): what a drag lands on, as Figma does. Typing a number in the panel is not rounded. */
export const whole = (value: number) => Math.round(value / SCREEN_SCALE) * SCREEN_SCALE;

/** How near, in screen pixels, a moved thing has to be to line up with another before it snaps. */
export const SNAP_PX = 4;

/** Resizing snaps from a little further off than moving does: an edge is hard to put exactly on another's. */
export const RESIZE_SNAP_PX = 7;

/** Where the stage prototype is served: the empty page that draws one real component of the website, given its story. */
export const STAGE_URL = "/p/stage/v0-0";

export const LAYER = "/canvas-layer.html";

/** A sticky note is this big (in the canvas's own units) when it is put down, and square; its other shape is a quarter wider (5 to 4), with the same least height. */
export const STICKY_SIZE = 120;

export const STICKY_WIDE = 1.25;

/** Pulled out sideways, a note keeps its shape until the pull passes the middle of the way between its two shapes, and then goes to the other at once. */
export const STICKY_POP = (1 + STICKY_WIDE) / 2;

export const GAP = { x: 140, y: 90 };

export const LABEL_HEIGHT = 26;

/** The least a frame or image is resized to, in the canvas's own units. */
export const MIN_SIZE = 8;

/** The clear space between one device's copy of a screen and the next device's, beside it: less than between screens, so a screen's copies read as a group. */
export const DEVICE_GAP = 48;

/** A flow screen's note, under it: the space before it, the room kept for it, and its text's size (as it would be on the phone) in the canvas's own units. */
export const FLOW_NOTE_GAP = 16;

export const NOTE_ROOM = 96;

export const NOTE_TEXT = 16;

/** A flow's section is as tall as its tallest screen with its note (`tall`, in the canvas's own units), with the label above and padding round. */
export const flowSectionHeight = (screens: { tall: number; noted: boolean }[]) => LABEL_HEIGHT + Math.max(...screens.map((one) => one.tall + (one.noted ? FLOW_NOTE_GAP + NOTE_ROOM : 0))) + DEVICE_GAP * 2;

/** The widths a component is shown at when it is isolated: the three the developers build for (team-conventions): mobile (the base), `md:` and `lg:`. */
export const ISOLATE_WIDTHS = [390, 768, 1024];

/**
 * The canvas draws a screen at half its size (SCREEN_SCALE), so the zoom the person is told is that scale times a half: 100% is real size, a 390 wide phone 390
 * pixels across, as the dimensions say. These two are the canvas's own scale, so 400% at most is 8 here.
 */
export const MIN_ZOOM = 0.08;

/** Frames and screens are named, and their controls shown, only from this zoom in: further out they are a smudge that gets in the way. */
export const LABEL_MIN_ZOOM = 0.25;

export const MAX_ZOOM = 8;

/** Room kept clear around what is fitted: the top is where the toolbar sits over the canvas. */
export const INSET = { top: 104, side: 56 };

/** How much a double-click zooms in. */
export const DOUBLE_CLICK_ZOOM = 1.6;

/** A click with Z held. */
export const CLICK_ZOOM = 1.5;

/** How long the room has to stay the same size to count as settled. */
export const SETTLE_MS = 80;

/** The room an opened screen keeps clear: a strip along the top for its buttons, and a margin elsewhere (none on a phone, where it fills the view). */
export const INTERACT = { top: 52, margin: 24 };

/** How long a screen takes to grow into the middle and back, matching `--dur-deliberate`. */
export const INTERACT_MS = 460;

/** A page is measured this long after it loads, and again later, since it may still be settling. */
export const MEASURE_AT_MS = [600, 1800];

/** Two taps on one screen within this long are a double tap. */
export const DOUBLE_TAP_MS = 320;

/** A page counts as ready this long after it loads: measured, and its own entrance animations played out of sight. */
export const READY_AFTER_LOAD_MS = 700;

/** Below this zoom the copies are drawn without their blurs: see where `flat` is set. */
export const FLAT_BELOW = 1;

/** The longest the canvas waits behind its loader for its screens: after it, it is shown with whatever has arrived. */
export const REVEAL_AT_MOST_MS = 2000;

/** What the loader says while the pages load; one is picked each time the canvas opens. */
export const LOADING_LINES = ["Making magic…", "Abracadabra…", "Conjuring your screens…", "A little bit of magic…"];

/** A screen counts as ready after this long even if its page is still loading, so one slow page can't hold the canvas back. */
export const GIVE_UP_MS = 6000;

/** The tallest a page is drawn, so one that grows with its window can't grow without end. */
export const MAX_PAGE = 12000;

/** A prototype's thumbnail, as the studio takes it (see `local-preview.ts`): a phone's shape (390 by 844), 480 pixels wide. */
export const THUMB_ASPECT = 844 / 390;
export const THUMB_PIXELS = 480;
