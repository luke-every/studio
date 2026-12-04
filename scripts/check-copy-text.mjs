// Checks that a line of copy survives the trip into the document's nodes and back. Run: node --experimental-strip-types --no-warnings scripts/check-copy-text.mjs
import assert from "node:assert/strict";
import { inlineOf, textOfInline } from "../src/lib/copy-text.ts";

for (const text of ["Eat well.", "From {price} /meal", "{a}{b}", "One\nTwo {n}\n", "A {unclosed", "{}", ""]) {
  assert.equal(textOfInline(inlineOf(text)), text, JSON.stringify(text));
}
// A placeholder is a node of its own, and the words around it stay words.
assert.deepEqual(inlineOf("Hi {name}!"), [
  { type: "text", text: "Hi " },
  { type: "placeholder", attrs: { token: "{name}" } },
  { type: "text", text: "!" },
]);
console.log("ok: copy text");
