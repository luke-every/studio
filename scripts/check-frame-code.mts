// Checks that a drawn frame is written as the code the team writes: `npx tsx scripts/check-frame-code.mts`.
import assert from "node:assert/strict";
import { frameMarkup } from "../src/lib/frame-code.ts";
import type { CanvasFrame, Piece } from "../src/lib/canvas-saved.ts";
import { restyle } from "../src/lib/tailwind-classes.ts";

const scale = 2;
const card: CanvasFrame = {
  id: "card", name: "Card", x: 0, y: 0, width: 640, height: 400, fill: "#ffffff", radius: 32, hidden: false, locked: false,
  sizing: { width: "fixed", height: "hug" },
  layout: { direction: "column", gap: 16, align: "start", padding: 24 },
} as CanvasFrame;
const button: CanvasFrame = {
  id: "button", name: "Button", parent: "card", x: 48, y: 200, width: 200, height: 96, fill: "#f2c94c", radius: 16, hidden: false, locked: false,
  sizing: { width: "fill", height: "hug" },
  layout: { direction: "row", gap: 8, align: "center", padding: 12, paddingX: 24 },
} as CanvasFrame;
const title: Piece = { id: "t", kind: "text", story: "", label: "Text", parent: "card", props: { text: "Pick a plan", size: 24, weight: 500 }, width: 200, height: 32 };
const label: Piece = { id: "l", kind: "text", story: "", label: "Text", parent: "button", props: { text: "Next {step}" }, width: 80, height: 24 };
const boxes: Record<string, { x: number; y: number; width: number; height: number }> = { t: { x: 48, y: 48, width: 400, height: 64 }, l: { x: 96, y: 224, width: 160, height: 48 } };

const code = frameMarkup(card, { frames: [card, button], pieces: [label, title], boxOf: (piece) => boxes[piece.id], scale, ctx: { colours: [{ name: "white", value: "#ffffff" }] } });
console.log(code);
const lines = code.split("\n");
assert.match(lines[0], /^<div className="[^"]*\bflex\b[^"]*\bflex-col\b/);
assert.match(lines[0], /\bw-80\b/, "320px is a step on the scale");
assert.match(lines[0], /\bgap-4\b/);
assert.match(lines[0], /\bp-6\b/);
assert.match(lines[0], /\bbg-white\b/, "a token colour is its token");
assert.match(lines[0], /\brounded-2xl\b|rounded-\[16px\]/);
assert.doesNotMatch(lines[0], /\bh-/, "a frame that hugs has no height");
assert.match(lines[1], /^  <p className="[^"]*text-\[24px\]|^  <p className="[^"]*text-2xl/, "the title comes first, being higher");
assert.match(lines[1], />Pick a plan<\/p>$/);
assert.match(lines[2], /\bflex-1\b|\bself-stretch\b/, "a fill inside a column");
assert.match(lines[2], /bg-\[#f2c94c\]/, "a colour off the tokens is written as it is");
assert.match(lines[2], /\bpx-6\b/);
assert.match(lines[2], /\bpy-3\b/);
assert.match(lines[2], /\bitems-center\b/);
assert.match(lines[3], /\{"Next \{step\}"\}/, "words JSX would read as code are a string");

const free: CanvasFrame = { id: "free", name: "Free", x: 0, y: 0, width: 400, height: 400, hidden: false, locked: false } as CanvasFrame;
const dot: CanvasFrame = { id: "dot", name: "Dot", parent: "free", shape: "ellipse", x: 40, y: 80, width: 32, height: 32, fill: "#000000", hidden: false, locked: false } as CanvasFrame;
const placed = frameMarkup(free, { frames: [free, dot], pieces: [], boxOf: () => undefined, scale, ctx: { colours: [] } }).split("\n");
assert.match(placed[0], /\brelative\b/);
assert.match(placed[1], /\babsolute left-\[20px\] top-\[40px\]/);
assert.match(placed[1], /\brounded-full\b/);

// A component made on the canvas inside a frame: used where it stands, placed by the classes it is given.
const badge: Piece = { id: "b", story: "badge-2", fork: "Badge", label: "Badge", parent: "card", props: {}, width: 120, height: 40, sizing: { width: "fill" } } as Piece;
const used = frameMarkup(card, { frames: [card], pieces: [badge], boxOf: () => ({ x: 48, y: 48, width: 240, height: 80 }), scale, ctx: { colours: [] } }).split("\n");
assert.match(used[1], /^  <StudioFork id="badge-2" className="self-stretch" \/>$/, used[1]);
const given: Piece = { ...badge, props: { variant: "quiet", label: "Say \"hi\"", on: true } } as Piece;
const withProps = frameMarkup(card, { frames: [card], pieces: [given], boxOf: () => ({ x: 48, y: 48, width: 240, height: 80 }), scale, ctx: { colours: [] } }).split("\n");
assert.match(withProps[1], /^ {2}<StudioFork id="badge-2" variant="quiet" label=\{"Say \\"hi\\""\} on className="self-stretch" \/>$/, withProps[1]);
const fixedBadge: Piece = { ...badge, sizing: undefined, fixedWidth: 120 } as Piece;
const sized = frameMarkup(free, { frames: [free], pieces: [{ ...fixedBadge, parent: "free" }], boxOf: () => ({ x: 40, y: 80, width: 240, height: 80 }), scale, ctx: { colours: [] } }).split("\n");
assert.match(sized[1], /<StudioFork id="badge-2" className="absolute left-\[20px\] top-\[40px\] w-30" \/>|w-\[120px\]/, sized[1]);
console.log("frame code: ok");

// Fill, fixed and hug, chosen in the panel on an element in an auto layout, as classes.
const run = (cls: string, css: Record<string, string>, at?: number) => {
  const made = restyle([cls], css, { colours: [], at });
  return "why" in made ? `WHY ${made.why}` : made.pieces.join("");
};
const fillMain = run("w-[200px] bg-[#f2c94c] flex", { width: "auto", "flex-grow": "1" });
assert.match(fillMain, /\bw-auto\b/);
assert.match(fillMain, /\bgrow\b/);
assert.doesNotMatch(fillMain, /w-\[200px\]/);
assert.match(run("w-[200px]", { width: "auto", "align-self": "stretch" }), /\bself-stretch\b/);
const fixed = run("w-auto grow", { width: "120px", "flex-grow": "0" });
assert.match(fixed, /\bw-30\b/);
assert.doesNotMatch(fixed, /\bgrow\b/, "not growing is the default: nothing is written");
const hug = run("w-[200px] self-stretch", { width: "fit-content", "align-self": "flex-start" });
assert.match(hug, /\bw-fit\b/);
assert.match(hug, /\bself-start\b/);
assert.match(run("grow", { "flex-grow": "0" }, 1200), /\blg:grow-0\b/, "at a breakpoint the default undoes the smaller screens'");
console.log("fill and hug: ok");

// One side's padding over a shorthand: the shorthand is split, never left to fight the new class, and sides alike are joined again.
const both = run("bg-light-grey-2 flex px-32 py-4", { "padding-left": "40px", "padding-right": "40px" });
assert.equal(both, "bg-light-grey-2 flex py-4 px-10", both);
const one = run("flex px-32 py-4", { "padding-left": "40px" });
assert.equal(one, "flex pr-32 py-4 pl-10", one);
assert.equal(run("p-4", { "padding-top": "32px" }), "pb-4 px-4 pt-8");
assert.equal(run("p-4", { "padding-top": "16px" }), "p-4", "the same value changes nothing");
assert.equal(run("-mx-2 lg:px-6", { "margin-left": "0px" }), "-mr-2 lg:px-6 ml-0", "a negative margin splits; another breakpoint's class is left alone");
assert.equal(run("px-6 bg-white", { "padding-left": "24px", "padding-right": "24px" }), "px-6 bg-white");
console.log("padding sides: ok");

// A layer that names a token (what the canvas's colour pickers store) is written as that token's class, not matched back from a colour; a stale name is refused.
const greys = [{ name: "light-grey-2", value: "#f2f2f2" }, { name: "light-grey-3", value: "#f2f2f2" }];
const named = frameMarkup({ ...card, fill: "var(--color-light-grey-2)" }, { frames: [card], pieces: [], boxOf: () => undefined, scale, ctx: { colours: greys } });
assert.match(named, /\bbg-light-grey-2\b/, named);
assert.doesNotMatch(named, /light-grey-3/, "two tokens with one colour: the one named is the one written");
assert.ok("why" in restyle(["flex"], { "background-color": "var(--color-gone)" }, { colours: greys }), "a token the design system no longer has isn't written");
console.log("token references: ok");

// A text set in Marist is written with the website's class for it; one with no face of its own writes none (the page's own is Diatype).
const faced = (family?: string) => frameMarkup(card, { frames: [card], pieces: [{ ...title, props: { ...title.props, ...(family ? { family } : {}) } }], boxOf: (piece) => boxes[piece.id], scale, ctx: { colours: [] } });
assert.match(faced("marist"), /font-book\b/, faced("marist"));
assert.doesNotMatch(faced(), /font-(sans|book)\b/, faced());
console.log("faces: ok");

// A text linked to a type style is written as its name, with none of the loose values the style stands for; italic is a class of its own.
const styled = (props: Record<string, unknown>) => frameMarkup(card, { frames: [card], pieces: [{ ...title, props: { ...title.props, ...props } }], boxOf: (piece) => boxes[piece.id], scale, ctx: { colours: [] } });
const linkedText = styled({ typeStyle: "heading-h2", size: 28, weight: 400, lineHeight: 114, letterSpacing: -2, family: "marist", italic: true });
assert.match(linkedText, /className="[^"]*\bheading-h2\b[^"]*\bitalic\b/, linkedText);
assert.doesNotMatch(linkedText, /text-\[|font-book|font-normal|leading-|tracking-/, linkedText);
assert.match(styled({ typeStyle: "not-a-style", size: 28 }), /text-\[28px\]/, "a name the system doesn't have keeps its values");
console.log("type styles: ok");

// A value the studio can't write must not take the rest of the element's classes with it: a translucent lab() fill and an off-token stroke, with the layout kept.
const odd = frameMarkup({ ...card, fill: "lab(100 0 0 / 0.4)", stroke: "rgb(189, 179, 169)", strokeWidth: 1 } as CanvasFrame, { frames: [], pieces: [], boxOf: () => undefined, scale, ctx: { colours: [] } });
assert.match(odd, /\bflex\b[^"]*\bflex-col\b/, odd);
assert.match(odd, /bg-\[#ffffff66\]/, odd);
assert.match(odd, /\bp-6\b/, odd);
console.log("unwritable values: ok");

// A text placed freely in a frame keeps to one line, as it is drawn on the canvas.
const loose = frameMarkup({ ...card, layout: undefined } as CanvasFrame, { frames: [], pieces: [title], boxOf: () => ({ x: 10, y: 10, width: 100, height: 20 }), scale, ctx: { colours: [] } });
assert.match(loose, /\babsolute\b[^"]*\bwhitespace-nowrap\b/, loose);
console.log("free text: ok");

// A frame placed freely is absolute and is not also relative (the two cancel, and it would lose its place); the zero-width characters the website's copy carries are not written.
{
  const outer = { ...card, id: "outer", layout: undefined } as CanvasFrame;
  const inner = { ...card, id: "inner", parent: "outer", layout: undefined, x: 20, y: 20, width: 200, height: 100 } as CanvasFrame;
  const hidden = { ...title, id: "z", parent: "inner", props: { ...title.props, text: "⁠‌‌Max⁠" } };
  const code = frameMarkup(outer, { frames: [outer, inner], pieces: [hidden], boxOf: () => ({ x: 30, y: 30, width: 60, height: 20 }), scale, ctx: { colours: [] } });
  assert.doesNotMatch(code, /className="[^"]*\babsolute\b[^"]*\brelative\b|className="[^"]*\brelative\b[^"]*\babsolute\b/, code);
  assert.match(code, />Max</, code);
  assert.doesNotMatch(code, /[​-‏⁠-⁤﻿]/, "no invisible characters");
  console.log("placed frames and invisible text: ok");
}
