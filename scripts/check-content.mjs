// Checks Content mode's changes: that taking back and putting again a suggestion gives the same lines, and leaves other people's words alone. Run: node --experimental-strip-types --no-warnings scripts/check-content.mjs
import assert from "node:assert/strict";
import { applyContent, ownText, reversal } from "../src/lib/content.ts";

const at = "2026-01-01T00:00:00.000Z";
const where = { line: 7, selector: "", was: "Eat well." };
const id = (n) => `option-${String(n).padStart(4, "0")}`;
const suggest = (n, text, option) => ({ kind: "suggest", ...where, id: id(n), option, text });
const texts = (lines, by) => lines.map((line) => ownText(line, by));

// Words suggested for a line nobody has touched: taking them back leaves no line at all, and putting them again brings them back.
let lines = [];
const first = suggest(1, "Eat better.");
const back = reversal(lines, first, "ana");
assert.equal(back.kind, "remove");
const after = applyContent(lines, first, "ana", at);
assert.deepEqual(texts(after, "ana"), ["Eat better."]);
assert.deepEqual(applyContent(after, back, "ana", at), []);
assert.deepEqual(texts(applyContent(applyContent(after, back, "ana", at), first, "ana", at), "ana"), ["Eat better."]);

// Changing words already suggested: taking back restores the earlier words, in the same option.
lines = after;
const second = suggest(2, "Eat well, every day.", id(1));
const undo = reversal(lines, second, "ana");
assert.equal(undo.kind, "suggest");
assert.equal(undo.option, id(1));
const changed = applyContent(lines, second, "ana", at);
assert.deepEqual(texts(changed, "ana"), ["Eat well, every day."]);
assert.deepEqual(texts(applyContent(changed, undo, "ana", at), "ana"), ["Eat better."]);

// Typing the words that are already there changes nothing, so there is nothing to take back.
assert.equal(reversal(lines, suggest(3, "Eat better.", id(1)), "ana"), null);
// Other kinds of change aren't taken back.
assert.equal(reversal(lines, { kind: "submit" }, "ana"), null);

// Somebody else's option is never the one changed: taking back leaves it as it is.
const both = applyContent(after, suggest(4, "Dine well."), "ben", at);
const mine = suggest(5, "Eat better, daily.", id(1));
const undoMine = reversal(both, mine, "ana");
const undone = applyContent(applyContent(both, mine, "ana", at), undoMine, "ana", at);
assert.deepEqual([texts(undone, "ana")[0], texts(undone, "ben")[0]], ["Eat better.", "Dine well."]);
// A suggestion that names another person's option makes one of its own, and taking it back removes only that.
const theirs = reversal(both, suggest(6, "Mine now", both[0].options.find((o) => o.by === "ben").id), "ana");
assert.equal(theirs.kind, "remove");

// Review: only submitted words that differ from the line wait to be looked at; approving takes them off, and changing words after resets that.
import { awaitingReview } from "../src/lib/content.ts";
let drafted = applyContent([], suggest(10, "Eat better."), "ana", at);
assert.equal(awaitingReview(drafted).length, 0, "a draft isn't handed in");
const handedIn = applyContent(drafted, { kind: "submit" }, "ana", at);
assert.equal(awaitingReview(handedIn).length, 1);
const approved = applyContent(handedIn, { kind: "approve", ids: [id(10)] }, "luke", at);
assert.equal(awaitingReview(approved).length, 0, "approved words don't wait");
assert.equal(approved[0].options[0].approved, at);
// Words changed after approval need looking at again, once they are handed in.
const reworded = applyContent(approved, suggest(11, "Eat best.", id(10)), "ana", at);
assert.equal(reworded[0].options[0].approved, undefined);
assert.equal(awaitingReview(applyContent(reworded, { kind: "submit" }, "ana", at)).length, 1);
// Typing the line's own words isn't a change to review, and words with no line number can't be written back.
assert.equal(awaitingReview(applyContent(applyContent([], suggest(12, "Eat well."), "ana", at), { kind: "submit" }, "ana", at)).length, 0);
assert.equal(awaitingReview(applyContent(applyContent([], { kind: "suggest", line: null, selector: "p", was: "Hi", id: id(13), text: "Hello" }, "ana", at), { kind: "submit" }, "ana", at)).length, 0);

console.log("ok: content changes");
