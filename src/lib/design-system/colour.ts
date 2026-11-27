/**
 * The colour page of the design system, as layers for the canvas: read from `tokens.css` and `theme.css` and drawn as Figma would draw
 * it, a frame per swatch with its name and value beneath. Pure (text in, layers out), so it runs in Node (scripts/check-design-system.mjs).
 *
 * Every layer's id starts with `ds-`: what is generated can be replaced whenever the tokens change without touching what people added around it.
 * Sizes are in real pixels here; the canvas draws a frame's box at half (SCREEN_SCALE) and keeps a text's own size, so boxes are halved on the way out.
 */

type Rgba = [number, number, number, number];

const SCALE = 0.5;
/** The canvas puts a name's worth of room above a piece (LABEL_HEIGHT in flow-canvas.tsx): a piece's offset is that much above where its box begins. */
const PIECE_LABEL = 26;

// ---- Reading the CSS -------------------------------------------------------------------------------------------------------------------

type Tokens = Map<string, string>;

function declarations(css: string, selector: (text: string) => boolean): Tokens {
  const found: Tokens = new Map();
  const text = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const [, head, body] of text.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    if (!selector(head.trim())) continue;
    for (const line of body.split(";")) {
      const at = line.indexOf(":");
      const name = line.slice(0, at).trim();
      if (at > 0 && name.startsWith("--")) found.set(name, line.slice(at + 1).trim().replace(/\s+/g, " "));
    }
  }
  return found;
}

/** The light theme (`:root`), the dark one laid over it, and which names are primitives (tokens.css) and which are roles (theme.css). */
export function readThemes(tokensCss: string, themeCss: string) {
  const primitives = declarations(tokensCss, (s) => s === ":root");
  // The light theme is `:root` (and any element with `data-theme="light"`), the dark one `[data-theme="dark"]` (on the page, or on any element).
  const roles = declarations(themeCss, (s) => /^:root\s*(,\s*\[data-theme="light"\])?$/.test(s));
  const light = new Map([...primitives, ...roles]);
  const dark = new Map([...light, ...declarations(themeCss, (s) => /^(:root)?\[data-theme="dark"\]$/.test(s))]);
  return { light, dark, primitiveNames: [...primitives.keys()], roleNames: [...roles.keys()] };
}

// ---- Colour -----------------------------------------------------------------------------------------------------------------------------

function parseColour(text: string): Rgba | null {
  const value = text.trim().toLowerCase();
  if (value === "transparent") return [0, 0, 0, 0];
  const hex = value.match(/^#([0-9a-f]{3}|[0-9a-f]{6})$/);
  if (hex) {
    const full = hex[1].length === 3 ? [...hex[1]].map((c) => c + c).join("") : hex[1];
    return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16) / 255).concat(1) as Rgba;
  }
  const rgb = value.match(/^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[/,]\s*([\d.]+%?))?\s*\)$/);
  if (rgb) {
    const alpha = rgb[4] === undefined ? 1 : rgb[4].endsWith("%") ? parseFloat(rgb[4]) / 100 : parseFloat(rgb[4]);
    return [Number(rgb[1]) / 255, Number(rgb[2]) / 255, Number(rgb[3]) / 255, alpha];
  }
  return null;
}

const toLinear = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const fromLinear = (c: number) => (c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055);

function toOklab([r, g, b]: Rgba): [number, number, number] {
  const [lr, lg, lb] = [toLinear(r), toLinear(g), toLinear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

function fromOklab([L, a, b]: [number, number, number], alpha: number): Rgba {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const linear = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s];
  return [...linear.map((c) => Math.min(1, Math.max(0, fromLinear(c)))), alpha] as Rgba;
}

/** CSS's `color-mix(in oklab, …)`: mixed in oklab with the colours premultiplied by their alpha, so mixing into `transparent` leaves the colour with less opacity. */
function mix(a: Rgba, pa: number, b: Rgba, pb: number): Rgba {
  const total = pa + pb;
  const [wa, wb] = [(pa / total) * a[3], (pb / total) * b[3]];
  const alpha = wa + wb;
  if (alpha === 0) return [0, 0, 0, 0];
  const [la, lb] = [toOklab(a), toOklab(b)];
  const lab = la.map((value, at) => (value * wa + lb[at] * wb) / alpha) as [number, number, number];
  // Mixing two colours whose weights don't add to 100% scales the result's opacity, as CSS does.
  return fromOklab(lab, alpha * Math.min(1, total));
}

/** Splits at the commas that are not inside brackets. */
function topLevel(text: string) {
  const parts: string[] = [];
  let depth = 0;
  let from = 0;
  for (let at = 0; at < text.length; at++) {
    if (text[at] === "(") depth++;
    else if (text[at] === ")") depth--;
    else if (text[at] === "," && depth === 0) {
      parts.push(text.slice(from, at).trim());
      from = at + 1;
    }
  }
  parts.push(text.slice(from).trim());
  return parts;
}

/** A value with every `var(--x)` replaced by what it stands for, all the way down. */
function expand(value: string, tokens: Tokens, depth = 0): string {
  if (depth > 12) return value;
  return value.replace(/var\((--[\w-]+)\s*(?:,[^)]*)?\)/g, (whole, name: string) => {
    const raw = tokens.get(name);
    return raw === undefined ? whole : expand(raw, tokens, depth + 1);
  });
}

function evaluate(value: string): Rgba | null {
  const text = value.trim();
  const inner = text.match(/^color-mix\(([\s\S]*)\)$/);
  if (!inner) return parseColour(text);
  const [space, ...args] = topLevel(inner[1]);
  if (!/^in oklab$/i.test(space) || args.length !== 2) return null;
  const read = (arg: string) => {
    const percent = arg.match(/^([\s\S]*\S)\s+([\d.]+)%$/);
    return { colour: evaluate(percent ? percent[1] : arg), percent: percent ? parseFloat(percent[2]) : undefined };
  };
  const [first, second] = [read(args[0]), read(args[1])];
  if (!first.colour || !second.colour) return null;
  const pa = first.percent ?? (second.percent === undefined ? 50 : 100 - second.percent);
  const pb = second.percent ?? 100 - pa;
  return mix(first.colour, pa, second.colour, pb);
}

const hex2 = (n: number) => Math.round(n * 255).toString(16).padStart(2, "0");
const hexOf = (c: Rgba) => `#${hex2(c[0])}${hex2(c[1])}${hex2(c[2])}`;
const cssOf = (c: Rgba) => (c[3] >= 0.999 ? hexOf(c) : `rgba(${Math.round(c[0] * 255)}, ${Math.round(c[1] * 255)}, ${Math.round(c[2] * 255)}, ${Math.round(c[3] * 1000) / 1000})`);
const labelOf = (c: Rgba) => (c[3] >= 0.999 ? hexOf(c).toUpperCase() : c[3] === 0 ? "Transparent" : `${hexOf(c).toUpperCase()} ${Math.round(c[3] * 100)}%`);

export type Swatch = {
  /** `--paper-100` */
  name: string;
  /** What the canvas draws, as a CSS colour. */
  css: string;
  /** What is written under it. */
  label: string;
  /** The token it points at, when it is one. */
  from?: string;
  alpha: number;
};

/** A token as a colour, or null when it isn't one (a length, a gradient, a shadow). */
export function swatchOf(name: string, tokens: Tokens): Swatch | null {
  const raw = tokens.get(name);
  if (raw === undefined) return null;
  const colour = evaluate(expand(raw, tokens));
  if (!colour) return null;
  const pointer = raw.match(/^var\((--[\w-]+)\)$/);
  return { name, css: cssOf(colour), label: labelOf(colour), from: pointer?.[1].slice(2), alpha: colour[3] };
}

// ---- Layers -----------------------------------------------------------------------------------------------------------------------------

export type DsFrame = { id: string; name: string; x: number; y: number; width: number; height: number; fill: string; radius?: number; stroke?: string; strokeWidth?: number; parent?: string; hidden?: boolean; locked?: boolean };
/** A layer that is words (`kind: "text"`), or a real component of the studio (`story` is its id, `component` its name), which the canvas draws from the studio's own stage. */
export type DsPiece = { id: string; kind?: "text"; story: string; label: string; component?: string; parent?: string; props: Record<string, unknown>; width: number; height: number };
export type Sheet = { frames: DsFrame[]; pieces: DsPiece[]; offsets: Record<string, { x: number; y: number }>; /** Every colour drawn, by token name. */ drawn: string[]; /** How far right (real pixels) it reaches. */ width: number };
/** What is said of each colour: what it is for (`says`, from colour-uses.ts), and how many times the components use it (`uses`). */
export type Usage = { says: Record<string, string>; uses: Record<string, number> };

const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

/**
 * Lays layers out in real pixels. Each text on the canvas is a page of its own (an iframe), so words are never one layer per label: a column of
 * labels is one layer whose line height is the rows' pitch, and each line lands beside its swatch.
 */
export class Page {
  frames: DsFrame[] = [];
  pieces: DsPiece[] = [];
  offsets: Sheet["offsets"] = {};
  ink: string;
  muted: string;
  paper: string;
  line: string;
  private count = 0;
  prefix: string;
  /** Where its page begins, in real pixels. */
  ox: number;
  oy: number;
  constructor(ink: string, muted: string, paper: string, line: string, prefix = "ds-colour", origin = { x: 0, y: 0 }) {
    this.prefix = prefix;
    this.ox = origin.x;
    this.oy = origin.y;
    this.ink = ink;
    this.muted = muted;
    this.paper = paper;
    this.line = line;
  }

  frame(name: string, x: number, y: number, width: number, height: number, fill: string, options: { radius?: number; stroke?: string; parent?: string } = {}) {
    const id = `${this.prefix}-${++this.count}-${slug(name)}`;
    this.frames.push({ id, name, x: (x + this.ox) * SCALE, y: (y + this.oy) * SCALE, width: width * SCALE, height: height * SCALE, fill, radius: options.radius, stroke: options.stroke, strokeWidth: options.stroke ? SCALE : undefined, parent: options.parent });
    return id;
  }

  /** Words at a place: `x`, `y` are where the box begins. With a `pitch`, every line is that tall (its words in the middle of it). */
  text(text: string, x: number, y: number, width: number, size: number, options: { weight?: number; color?: string; parent?: string; pitch?: number; align?: "right" | "center"; family?: "diatype"; /** As a percentage of the size: -2 is a tracking of -2%. */ letterSpacing?: number; /** A typography style the words are linked to: its size, weight, line height and spacing are then the style's, however these numbers say. */ typeStyle?: string } = {}) {
    const id = `${this.prefix}-${++this.count}-text`;
    const line = options.pitch ?? size * 1.3;
    const lineHeight = options.pitch ? Math.round((options.pitch / size) * 100) : undefined;
    this.pieces.push({
      id,
      kind: "text",
      story: "",
      label: text.split("\n")[0] || "Text",
      parent: options.parent,
      props: { text, size, weight: options.weight ?? 400, color: options.color ?? this.ink, w: width, ...(lineHeight ? { lineHeight } : {}), ...(options.align ? { align: options.align } : {}), ...(options.family ? { family: options.family } : {}), ...(options.letterSpacing ? { letterSpacing: options.letterSpacing } : {}), ...(options.typeStyle ? { typeStyle: options.typeStyle } : {}) },
      width,
      height: Math.ceil(text.split("\n").length * line),
    });
    this.offsets[`stage/${id}`] = { x: (x + this.ox) * SCALE, y: (y + this.oy) * SCALE - PIECE_LABEL };
    return id;
  }

  /** A real component at a place: its `id` on the stage, the props to lay over its baseline, and about how big it comes out (the canvas measures the real size). */
  component(id: string, label: string, props: Record<string, unknown>, x: number, y: number, size: { width: number; height: number }, parent?: string) {
    const piece = `${this.prefix}-${++this.count}-${slug(label)}`;
    this.pieces.push({ id: piece, story: id, label, component: label, parent, props, width: size.width, height: size.height });
    this.offsets[`stage/${piece}`] = { x: (x + this.ox) * SCALE, y: (y + this.oy) * SCALE - PIECE_LABEL };
    return piece;
  }

  /** A swatch; a see-through colour is drawn over a backing, so what it lets through can be seen. */
  swatch(swatch: Swatch, x: number, y: number, width: number, height: number, parent: string, backing?: string) {
    if (backing) this.frame(`${swatch.name} backing`, x, y, width, height, backing, { radius: 6, stroke: this.line, parent });
    return this.frame(swatch.name, x, y, width, height, swatch.css, { radius: 6, stroke: backing ? undefined : this.line, parent });
  }
}

const PAD = 24;
const SWATCH_W = 96;
const HEADING = 18;
const COUNT_W = 48;
/** The longest a use may be, so it stays on one line in its column (the check fails for a longer one). */
export const USE_MAX = 52;
const USE_W = 344;

/** The primitives, in families, each the names that start the same way. */
const PRIMITIVES: { name: string; prefix: RegExp; backing?: (name: string) => "light" | "dark" }[] = [
  { name: "Paper", prefix: /^--paper-/ },
  { name: "Ink", prefix: /^--ink-/ },
  { name: "Alpha", prefix: /^--alpha-/, backing: (name) => (name.includes("paper") ? "dark" : "light") },
  { name: "Signals", prefix: /^--signal-/ },
  { name: "Accents", prefix: /^--(violet|orange|green|blue|rose)-/ },
  { name: "Tones", prefix: /^--tone-/ },
  { name: "Faces", prefix: /^--avatar-/ },
  { name: "Phone preview", prefix: /^--instagram/ },
];

/** The roles, in sections: the interface's own, then those that belong to one feature. The first section to claim a token keeps it. */
const SEMANTIC: { part: "semantic" | "features"; name: string; match: RegExp }[] = [
  { part: "semantic", name: "Surfaces", match: /^--(background|backdrop|surface|menu-hover|control-hover|tile)/ },
  { part: "semantic", name: "Text", match: /^--foreground/ },
  { part: "semantic", name: "Lines", match: /^--(border|divider|focus-ring|scrim|pin-stroke)/ },
  { part: "semantic", name: "Accent and status", match: /^--(accent|destructive|like|success|review)/ },
  { part: "features", name: "Canvas", match: /^--(selection|pin-target|dev|guide|component|fork|mark-foreground|sheet)/ },
  { part: "features", name: "Tones", match: /^--tone-/ },
  { part: "features", name: "Terminal", match: /^--terminal/ },
  { part: "features", name: "QR codes", match: /^--qr-/ },
  { part: "features", name: "Phone preview", match: /^--inapp/ },
  { part: "features", name: "Other", match: /^--/ },
];

export function colourSheet(tokensCss: string, themeCss: string, usage: Usage): Sheet {
  const { light, dark, primitiveNames, roleNames } = readThemes(tokensCss, themeCss);
  const ink = swatchOf("--ink-900", light)?.css ?? "#121211";
  const muted = swatchOf("--ink-500", light)?.css ?? "#6e6c67";
  const paper = swatchOf("--paper-50", light)?.css ?? "#ffffff";
  const line = swatchOf("--border", light)?.css ?? "rgba(18, 18, 17, 0.12)";
  const page = new Page(ink, muted, paper, line);
  const backings = { light: paper, dark: ink };
  const drawn: string[] = [];
  const useOf = (name: string) => usage.says[name] ?? "";
  // How many roles point at a primitive, and how many components use it directly.
  const rolesOf = (name: string) => (themeCss.match(new RegExp(`var\\(${name}\\)`, "g")) ?? []).length;

  // ---- Page title, and the three parts side by side.
  const PRIMITIVE_W = PAD + SWATCH_W + 12 + 148 + 12 + USE_W + 8 + COUNT_W + PAD;
  const ROLE_W = PAD + 248 + (SWATCH_W + 8 + 112 + 16) * 2 + USE_W + 8 + COUNT_W + PAD;
  const GAP = 24;
  const PARTS = 160;
  const primitivesAt = 0;
  const semanticAt = PRIMITIVE_W * 2 + GAP + PARTS;
  const featuresAt = semanticAt + ROLE_W + PARTS;
  const top = 96;
  const listTop = top + 88;
  page.text("Colour", 0, 0, 400, 40, { weight: 500 });
  const part = (x: number, title: string, note: string) => {
    page.text(title, x, top, 600, 24, { weight: 500 });
    page.text(note, x, top + 36, 700, 13, { color: muted });
  };
  part(primitivesAt, "Primitives", "Raw colours. Roles point at these.");
  part(semanticAt, "Semantic", "What the interface uses, in light and in dark.");
  part(featuresAt, "Features", "Colours that belong to one feature each.");

  // ---- Primitives: a family at a time, two columns, each as tall as it needs.
  const families = PRIMITIVES.map((group) => ({ group, swatches: primitiveNames.filter((name) => group.prefix.test(name)).flatMap((name) => swatchOf(name, light) ?? []) })).filter((family) => family.swatches.length);
  const ROW = 48;
  const columnEnd = [listTop, listTop];
  for (const { group, swatches } of families) {
    const column = columnEnd[0] <= columnEnd[1] ? 0 : 1;
    const x = primitivesAt + column * (PRIMITIVE_W + GAP);
    const y = columnEnd[column];
    const height = PAD + HEADING + 16 + swatches.length * ROW + PAD - 8;
    const section = page.frame(group.name, x, y, PRIMITIVE_W, height, paper, { radius: 16, stroke: line });
    page.text(group.name, x + PAD, y + PAD, 240, 14, { weight: 500, parent: section });
    page.text("Used", x + PRIMITIVE_W - PAD - COUNT_W, y + PAD + 2, COUNT_W, 11, { color: muted, parent: section, align: "right" });
    const rowsTop = y + PAD + HEADING + 16;
    const labelAt = x + PAD + SWATCH_W + 12;
    swatches.forEach((swatch, at) => {
      const backing = group.backing?.(swatch.name);
      page.swatch(swatch, x + PAD, rowsTop + at * ROW + 8, SWATCH_W, ROW - 16, section, backing ? backings[backing] : undefined);
      drawn.push(swatch.name);
    });
    // Names, values, uses and counts are a layer each, a line to a row.
    page.text(swatches.map((swatch) => swatch.name).join("\n"), labelAt, rowsTop - 7, 148, 11, { parent: section, pitch: ROW });
    page.text(swatches.map((swatch) => swatch.label).join("\n"), labelAt, rowsTop + 7, 148, 11, { parent: section, pitch: ROW, color: muted });
    page.text(swatches.map((swatch) => useOf(swatch.name)).join("\n"), labelAt + 148 + 12, rowsTop, USE_W, 11, { parent: section, pitch: ROW });
    page.text(swatches.map((swatch) => String(rolesOf(swatch.name) + (usage.uses[swatch.name] ?? 0))).join("\n"), x + PRIMITIVE_W - PAD - COUNT_W, rowsTop, COUNT_W, 11, { parent: section, pitch: ROW, color: muted, align: "right" });
    columnEnd[column] = y + height + GAP;
  }

  // ---- Roles: a section at a time, in one column for the interface's own and one for the features'.
  const NAME_W = 248;
  const VALUE_W = 112;
  const ROLE_ROW = 56;
  const lightAt = PAD + NAME_W;
  const darkAt = lightAt + SWATCH_W + 8 + VALUE_W + 16;
  const useAt = darkAt + SWATCH_W + 8 + VALUE_W + 16;
  const claimed = new Set<string>();
  const ends = { semantic: listTop, features: listTop };
  for (const group of SEMANTIC) {
    const names = roleNames.filter((name) => !claimed.has(name) && group.match.test(name) && swatchOf(name, light));
    names.forEach((name) => claimed.add(name));
    if (!names.length) continue;
    const x = group.part === "semantic" ? semanticAt : featuresAt;
    const y = ends[group.part];
    const height = PAD + HEADING + 16 + names.length * ROLE_ROW + PAD - 8;
    const section = page.frame(`${group.part === "semantic" ? "Semantic" : "Features"} ${group.name}`, x, y, ROLE_W, height, paper, { radius: 16, stroke: line });
    page.text(group.name, x + PAD, y + PAD, 300, 14, { weight: 500, parent: section });
    page.text("Light", x + lightAt, y + PAD + 2, 96, 11, { color: muted, parent: section });
    page.text("Dark", x + darkAt, y + PAD + 2, 96, 11, { color: muted, parent: section });
    page.text("Uses", x + ROLE_W - PAD - COUNT_W, y + PAD + 2, COUNT_W, 11, { color: muted, parent: section, align: "right" });
    const rowsTop = y + PAD + HEADING + 16;
    page.text(names.join("\n"), x + PAD, rowsTop, NAME_W - 16, 12, { parent: section, pitch: ROLE_ROW });
    for (const [theme, at] of [[light, lightAt], [dark, darkAt]] as const) {
      const swatches = names.map((name) => swatchOf(name, theme)!);
      swatches.forEach((swatch, row) => {
        const backing = swatch.alpha < 1 ? (at === darkAt ? backings.dark : backings.light) : undefined;
        page.swatch(swatch, x + at, rowsTop + row * ROLE_ROW + 8, SWATCH_W, ROLE_ROW - 16, section, backing);
      });
      // A line for the value and one for what it points at, so each row is two lines.
      page.text(swatches.map((swatch) => `${swatch.label}\n${swatch.from ?? ""}`).join("\n"), x + at + SWATCH_W + 8, rowsTop, VALUE_W, 11, { parent: section, pitch: ROLE_ROW / 2, color: muted });
    }
    page.text(names.map((name) => useOf(name)).join("\n"), x + useAt, rowsTop, USE_W, 11, { parent: section, pitch: ROLE_ROW });
    page.text(names.map((name) => String(usage.uses[name] ?? 0)).join("\n"), x + ROLE_W - PAD - COUNT_W, rowsTop, COUNT_W, 11, { parent: section, pitch: ROLE_ROW, color: muted, align: "right" });
    drawn.push(...names);
    ends[group.part] = y + height + GAP;
  }
  return { frames: page.frames, pieces: page.pieces, offsets: page.offsets, drawn, width: featuresAt + ROLE_W };
}

/** What a save sends to put the sheet on a canvas: every layer set, and the stacking order, parents under what they hold. */
export function sheetPatch(sheet: Sheet, existing: { frames: { id: string }[]; pieces: { id: string }[] }) {
  const set = <T extends { id: string }>(layers: T[]) => Object.fromEntries(layers.map((layer) => [layer.id, layer]));
  const gone = (old: { id: string }[], now: { id: string }[]) => old.map((item) => item.id).filter((id) => id.startsWith("ds-") && !now.some((item) => item.id === id));
  const [oldFrames, oldPieces] = [gone(existing.frames, sheet.frames), gone(existing.pieces, sheet.pieces)];
  return {
    frames: { set: set(sheet.frames), ...(oldFrames.length ? { remove: oldFrames } : {}), order: sheet.frames.map((frame) => frame.id) },
    pieces: { set: set(sheet.pieces), ...(oldPieces.length ? { remove: oldPieces } : {}), order: sheet.pieces.map((piece) => piece.id) },
    offsets: { set: sheet.offsets, ...(oldPieces.length ? { remove: oldPieces.map((id) => `stage/${id}`) } : {}) },
  };
}

/** Pages drawn side by side are one canvas: their layers together, in order. */
export function mergeSheets(...sheets: Sheet[]): Sheet {
  return {
    frames: sheets.flatMap((sheet) => sheet.frames),
    pieces: sheets.flatMap((sheet) => sheet.pieces),
    offsets: Object.assign({}, ...sheets.map((sheet) => sheet.offsets)),
    drawn: sheets.flatMap((sheet) => sheet.drawn),
    width: Math.max(...sheets.map((sheet) => sheet.width)),
  };
}
