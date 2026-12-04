#!/usr/bin/env node
/** Checks the shape of screens, flows and notes without a browser: node --no-warnings scripts/check-screens-flows.mjs. Prints nothing when everything holds. */
import { flowProblems, flowSchema, LIMITS, noteSchema, screenKey, screenSchema } from "../src/lib/screens-flows.ts";

const failures = [];
const check = (name, ok, detail = "") => {
  if (!ok) failures.push(`${name}${detail ? `: ${detail}` : ""}`);
};

const page = screenSchema.parse({ id: "payment", name: "Payment", params: { screen: "payment" } });
check("a plain page is restorable by default", page.restorable === true && !page.steps);
const modal = { id: "expired-card", name: "Expired card", params: { screen: "payment" }, steps: [{ click: "button.add-card" }], origin: "payment" };
check("a state is a page and its steps", screenSchema.safeParse(modal).success);
check("a stored copy is a hash per breakpoint", screenSchema.safeParse({ ...modal, snapshot: { mobile: "a1b2c3d4e5f60718" } }).success);
check("a stored copy can't be a path", !screenSchema.safeParse({ ...modal, snapshot: { mobile: "../secret" } }).success);
check("an id can't become a path", !screenSchema.safeParse({ ...modal, id: "../x" }).success);
check("a screen needs a name", !screenSchema.safeParse({ ...modal, name: "" }).success);

check("a screen is the same screen whatever the order of its parameters", screenKey({ params: { a: "1", b: "2" } }) === screenKey({ params: { b: "2", a: "1" } }));
check("steps make a different screen", screenKey(modal) !== screenKey({ ...modal, steps: undefined, origin: undefined }));

const questionnaire = flowSchema.parse({ id: "questionnaire", name: "Questionnaire", screens: ["quiz-1", "quiz-2", "quiz-3"], edges: [{ from: "quiz-1", to: "quiz-2", label: "Tap Next" }] });
check("a flow is accepted", questionnaire.screens.length === 3);
check("a single screen is a flow of one", flowSchema.safeParse({ id: "one", name: "One", screens: ["one-screen"] }).success);
check("a flow needs a screen", !flowSchema.safeParse({ id: "none", name: "None", screens: [] }).success);
check("a flow is as long as the limit and no longer", !flowSchema.safeParse({ id: "long", name: "Long", screens: Array.from({ length: LIMITS.screensInFlow + 1 }, (_, i) => `screen-${i}`) }).success);

const screens = ["quiz-1", "quiz-2", "quiz-3", "allergens", "results"].map((one) => ({ id: one }));
check("a sound flow has no problems", flowProblems(questionnaire, screens).length === 0);
check("a missing screen is named", flowProblems({ ...questionnaire, screens: ["quiz-1", "gone"], edges: [] }, screens).length === 1);
check("a connection must join screens in the flow", flowProblems({ ...questionnaire, edges: [{ from: "quiz-1", to: "results" }] }, screens).length === 1);
const allergens = flowSchema.parse({ id: "has-allergens", name: "User has allergens", screens: ["allergens", "results"], continues: { flow: "questionnaire", screen: "quiz-3" } });
check("a flow can continue from another's screen", flowProblems(allergens, screens, [questionnaire]).length === 0);
check("it can't continue from a screen the other doesn't have", flowProblems({ ...allergens, continues: { flow: "questionnaire", screen: "results" } }, screens, [questionnaire]).length === 1);
check("it can't continue from a flow that isn't there", flowProblems(allergens, screens, []).length === 1);
check("it can't continue from itself", flowProblems({ ...allergens, continues: { flow: "has-allergens", screen: "results" } }, screens, [allergens]).length >= 1);

check("a note says what it is on", noteSchema.safeParse({ id: "note-1", on: "screen:payment", text: "CTA stays disabled", at: "2026-12-04T10:00:00Z", breakpoint: "mobile" }).success);
check("a note can't be on something else", !noteSchema.safeParse({ id: "note-1", on: "page:payment", text: "x", at: "now" }).success);
check("a note can't be empty", !noteSchema.safeParse({ id: "note-1", on: "flow:questionnaire", text: "", at: "now" }).success);

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
