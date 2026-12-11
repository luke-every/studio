// Checks what is told about a component from its source alone: `npx tsx scripts/check-components.mts`.
import assert from "node:assert/strict";

import { diffIsEmpty, diffProps, sameCode, statesOf, traitsOf, usesOf } from "../src/lib/component-analysis.ts";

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
