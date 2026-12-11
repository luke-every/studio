// Checks that the notes Claude drafts are kept only where they match the recorded flow: `NODE_OPTIONS=--conditions=react-server npx tsx scripts/check-flow-notes.mts`.
import assert from "node:assert/strict";

import { noteText } from "../src/lib/flow-notes.ts";
import { parseNotes } from "../src/lib/registry/flow-notes.ts";

const flow = {
  kinds: ["interaction", "behaviour", "data"] as ("interaction" | "behaviour" | "content" | "data")[],
  name: "Quiz",
  screens: [
    { id: "a", label: "Start", url: "/", params: {}, steps: [] },
    { id: "b", label: "Question", url: "/q", params: {}, steps: [] },
  ],
  taps: [{ on: "a", selector: "button.begin", words: "Begin", to: "b" }],
};

const printed = `Here you go:
\`\`\`json
{"notes":[
 {"screen":"a","selector":"button.begin","kind":"interaction","text":"  Slides in from the right over 300ms. "},
 {"screen":"a","selector":"button.other","kind":"behaviour","text":"Not a recorded tap."},
 {"screen":"zzz","selector":null,"kind":"data","text":"Screen that isn't in the flow."},
 {"screen":"b","selector":null,"kind":"nonsense","text":"Kind it doesn't know."},
 {"screen":"b","selector":null,"kind":"content","text":"   "}
]}
\`\`\``;

const notes = parseNotes(printed, flow);
assert.equal(notes.length, 3, "a screen that is not there, the empty one and a kind not asked for are dropped");
assert.deepEqual(notes.map((one) => [one.screen, one.selector, one.kind]), [["a", "button.begin", "interaction"], ["a", null, "behaviour"], ["b", null, "interaction"]], "pinned only to a recorded tap; an unknown kind is the first one asked for");
assert.equal(parseNotes('{"notes":[{"screen":"a","selector":null,"kind":"content","text":"A kind that was not asked for."}]}', flow).length, 0);
assert.equal(notes[0].text, "Slides in from the right over 300ms.");
assert.equal(noteText(notes[0]), "Interaction: Slides in from the right over 300ms.");
assert.deepEqual(parseNotes("no json here", flow), []);
assert.deepEqual(parseNotes("{broken", flow), []);
console.log("flow-notes: ok");
