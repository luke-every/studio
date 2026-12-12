// Checks what is told about a component from its source alone: `npx tsx scripts/check-components.mts`.
import assert from "node:assert/strict";

import { pickToStop } from "../src/lib/dev-server-care.ts";
import { splitByVariants, variantUses } from "../src/lib/variant-scope.ts";
import { diffIsEmpty, diffProps, offSystemOf, sameCode, statesOf, stringsOf, traitsOf, usageOf, usesOf, lineDiff } from "../src/lib/component-analysis.ts";

const badge = `
import { Icon } from "@/components/shared/Icon";
import Plain from "./Plain";
// <Ghost /> is only in a comment
export function Badge() { return <span><Icon /><Plain /></span>; }
`;
assert.deepEqual(usesOf(badge).sort(), ["Icon", "Plain"]);
assert.equal(traitsOf(badge).interactive, false);
assert.equal(traitsOf(`export function Tag() { return <span className="px-2">x</span>; }`).interactive, false);

const button = `export function Button() { return <button onClick={go} className="hover:bg-a focus-visible:ring disabled:opacity-50">x</button>; }`;
const traits = traitsOf(button);
assert.equal(traits.interactive, true);
assert.deepEqual(traits.pseudo, ["hover", "focus", "disabled"]);

// Loading data and having states are separate: one component can be both.
const both = traitsOf(`export async function Box() { const r = await fetch("/x"); return <button onClick={go}>{r}</button>; }`);
assert.deepEqual([both.data, both.interactive], [true, true]);
// A class that only looks like a state is not one.
assert.deepEqual(traitsOf(`const a = "overhover:x"; export const X = () => <i className={a} />;`).pseudo, []);

const props = [
  { name: "tone", optional: false, kind: "options" as const, options: ["a", "b", "c"] },
  { name: "wide", optional: true, kind: "boolean" as const },
  { name: "label", optional: true, kind: "string" as const },
];
const states = statesOf(props, ["hover"]);
assert.deepEqual(states.map((state) => state.label), ["tone: a", "tone: b", "tone: c", "wide", "Hover"]);
assert.equal(statesOf([{ name: "tone", optional: false, kind: "options", options: ["only"] }], []).length, 0);
assert.equal(statesOf(Array.from({ length: 30 }, (_, i) => ({ name: `p${i}`, optional: true, kind: "boolean" as const })), []).length, 16);

const diff = diffProps(props, [
  { name: "tone", optional: false, kind: "options", options: ["a", "b", "c", "d"] },
  { name: "label", optional: false, kind: "string" },
  { name: "bullets", optional: true, kind: "number" },
]);
assert.deepEqual(diff.added.map((prop) => prop.name), ["bullets"]);
assert.deepEqual(diff.removed.map((prop) => prop.name), ["wide"]);
assert.deepEqual(diff.changed.map((change) => [change.name, change.what]), [["tone", ["options"]], ["label", ["optional"]]]);
assert.ok(diffIsEmpty(diffProps(props, props)));

// Copy edits and whitespace are not changes; a class or a prop is.
assert.ok(sameCode(`<h1 className="a">Hello</h1>`, `<h1   className="a">Goodbye there</h1>`));
assert.ok(!sameCode(`<h1 className="a">Hello</h1>`, `<h1 className="b">Hello</h1>`));
assert.ok(!sameCode(`<A x={1}>t</A>`, `<A x={1}><B /></A>`));

console.log("ok: components");

// The words a component renders, read from its syntax: a type between angle brackets is not words, and copy keys are read as far as they are written out.
{
  const card = `
import { COPY } from "@/lib/copy";
export function Guarantee({ tone }: { tone: Record<string, number>, more: Map<string, X> }) {
  return (
    <section aria-label="Money back">
      <h2>{COPY.guarantee.title}</h2>
      <p>30-day money back{" "}guarantee</p>
      <img alt="Seal" src="/s.png" />
      {"Terms {apply}"}
      <p>{COPY.guarantee.points[1].text}</p>
      <p>{COPY[dynamic].x}</p>
    </section>
  );
}`;
  const read = await stringsOf(card);
  assert.deepEqual(read.words, ["Money back", "30-day money back", "guarantee", "Seal", "Terms {apply}"], JSON.stringify(read.words));
  assert.deepEqual(read.keys, ["guarantee.title", "guarantee.points[1].text"], JSON.stringify(read.keys));
  console.log("strings: ok");
}

// What is off the system: colours that are not tokens, sizes that are not on the scale; tokens and scale steps are not listed.
{
  const off = offSystemOf(`const a = <div className="bg-dark w-[109px] p-6 border-[#bdb3a9] hover:text-[rgb(1,2,3)] top-[-12px]" style={{ color: "#f2c94c" }} />;`);
  assert.deepEqual(off.colours.sort(), ["#f2c94c", "border-[#bdb3a9]", "hover:text-[rgb(1,2,3)]"].sort());
  assert.deepEqual(off.sizes.sort(), ["top-[-12px]", "w-[109px]"]);
  console.log("off the system: ok");
}

// Where a component is drawn, and what it comes after.
{
  const page = `
export function Page() {
  return (
    <main>
      <PricingSummary />
      <Guarantee tone="a" />
      <div>
        <Guarantee />
      </div>
    </main>
  );
}`;
  assert.deepEqual(usageOf(page, "Guarantee"), [{ line: 6, after: "PricingSummary" }, { line: 8 }]);
  console.log("usage: ok");
}

// Which components a switching file draws for which variant.
{
  const switcher = `
import { useControl } from "@/lib/studio-controls";
export function Switch() {
  const variant = useControl("variant");
  const wide = variant === "b";
  if (variant === "pdp") return <Pdp />;
  return (
    <main>
      <Header />
      {variant === "b" ? <Swipe /> : <Stacked />}
      {wide && <Nav />}
      {variant !== "a" && <Extra />}
    </main>
  );
}
function Other({ x }: { x: string }) {
  switch (variant) {
    case "a": return <OnlyA />;
    case "b":
    case "pdp": return <BorPdp />;
    default: return <Never />;
  }
}`;
  const uses = await variantUses(switcher, "variant", ["a", "b", "pdp"]);
  const by = Object.fromEntries((uses ?? []).map((one) => [one.name, one.only]));
  assert.deepEqual(by.Pdp, ["pdp"]);
  assert.deepEqual(by.Header, ["a", "b"]);
  assert.deepEqual(by.Swipe, ["b"]);
  assert.deepEqual(by.Stacked, ["a"]);
  assert.deepEqual(by.Nav, ["b"]);
  assert.deepEqual(by.Extra, ["b"]);
  const split = splitByVariants(uses ?? [], ["b"]);
  assert.deepEqual([...split.keep].sort(), ["BorPdp", "Extra", "Header", "Nav", "Swipe"]);
  assert.deepEqual([...split.leave].sort(), ["Never", "OnlyA", "Pdp", "Stacked"]);
  assert.equal(await variantUses(`export const A = () => <B />;`, "variant", ["a", "b"]), null);
  console.log("variants: ok");
}

// Making room: nothing while there is room, else the one unused longest, never one with a session in it.
{
  const own = [{ slug: "a", last: 300 }, { slug: "b", last: 100 }, { slug: "c", last: 200 }];
  assert.equal(pickToStop(own.slice(0, 2), new Set(), 3), undefined);
  assert.equal(pickToStop(own, new Set(), 3), "b");
  assert.equal(pickToStop(own, new Set(["b"]), 3), "c");
  assert.equal(pickToStop(own, new Set(["a", "b", "c"]), 3), undefined);
  console.log("making room: ok");
}

// A comparison keeps each change with a little around it, and leaves a gap between far apart ones.
const lineBefore = ["a", "b", "c", "d", "e", "f", "g", "h", "i", "j"].join("\n");
const lineAfter = ["a", "b", "X", "d", "e", "f", "g", "h", "i", "j", "k"].join("\n");
const changes = lineDiff(lineBefore, lineAfter, 1);
assert.deepEqual(changes.filter((one) => one.kind === "del").map((one) => one.text), ["c"]);
assert.deepEqual(changes.filter((one) => one.kind === "add").map((one) => one.text), ["X", "k"]);
assert.ok(changes.some((one) => one.kind === "gap"), "far apart changes have a gap between them");
assert.equal(lineDiff("same", "same").length, 0, "nothing changed, nothing shown");
console.log("since: ok");
