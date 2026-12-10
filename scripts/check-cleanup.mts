// Checks what cleanup finds in a prototype's code, and what it says to do: `npx tsx scripts/check-cleanup.mts`.
import assert from "node:assert/strict";
import { applyFixes, scanSource } from "../src/lib/cleanup-scan.ts";

const colours = [
  { name: "light-grey-2", value: "#DAD6D2" },
  { name: "dark", value: "#372d27" },
  { name: "white", value: "#ffffff" },
];
const source = `import { x } from "p-[13px]";
const VARIANTS = { quiet: "px-[10px] bg-[#dad6d2]" };
export function Card({ className = "" }: { className?: string }) {
  return (
    <div className={\`flex p-[16px] gap-[13px] rounded-[8px] text-[14px] bg-[#DAD6D2] hover:bg-[#372d28] \${className}\`}>
      <p className="text-[40px] leading-[1.5] text-[#372d27] rounded-[999px] -mt-[8px]">Hello p-[13px]</p>
      <span className="text-[14px] leading-5 border-[#123456]">x</span>
    </div>
  );
}
`;
const found = scanSource(source, "src/components/Card.tsx", colours);
const by = (token: string, at = 0) => found.filter((one) => one.token === token)[at];

// What is the scale's: one answer, the same look.
assert.equal(by("p-[16px]").tier, "auto");
assert.equal(by("p-[16px]").options[0].replacement, "p-4");
assert.equal(by("-mt-[8px]").options[0].replacement, "-mt-2");
assert.equal(by("rounded-[8px]").options[0].replacement, "rounded-lg");
assert.equal(by("rounded-[999px]").options[0].replacement, "rounded-full");
assert.equal(by("bg-[#DAD6D2]").options[0].replacement, "bg-light-grey-2");
assert.equal(by("text-[#372d27]").options[0].replacement, "text-dark");

// Off the scale: a choice, the two either side.
assert.equal(by("gap-[13px]").tier, "choice");
assert.deepEqual(by("gap-[13px]").options.map((one) => one.replacement), ["gap-3", "gap-4"]);
assert.equal(by("px-[10px]").options.map((one) => one.replacement).join(), "px-2,px-3");

// A size's own class also sets a line height: the same look only where the class has one of its own.
assert.equal(by("text-[14px]", 0).tier, "choice", "no line height of its own");
assert.match(by("text-[14px]", 0).options[0].note ?? "", /line height/);
assert.equal(by("text-[14px]", 1).tier, "auto", "has leading-5");
assert.equal(by("text-[40px]").tier, "choice");
assert.deepEqual(by("text-[40px]").options.map((one) => one.replacement), ["text-4xl", "text-5xl"]);

// A colour nearly a token's is offered, one that is nobody's is not.
assert.equal(by("hover:bg-[#372d28]").tier, "choice");
assert.equal(by("hover:bg-[#372d28]").options[0].replacement, "hover:bg-dark");
assert.equal(by("border-[#123456]").tier, "none");

// Only the class written as a value: not a class that has a name, an import, or words that mention one.
assert.equal(found.some((one) => one.token === "p-[13px]"), false, "imports and copy are not classes");
assert.equal(found.some((one) => one.token === "leading-[1.5]"), false);

// Where it is, and the element it is on; a class map has none.
assert.equal(by("p-[16px]").line, 5);
assert.equal(by("p-[16px]").element, "src/components/Card.tsx:5:6");
assert.equal(by("text-[40px]").element, "src/components/Card.tsx:6:8");
assert.equal(by("bg-[#dad6d2]").element, undefined);
assert.equal(source.slice(by("p-[16px]").start, by("p-[16px]").end), "p-[16px]");

// Found again, it has the same id; two of one class are told apart.
assert.equal(by("text-[14px]", 0).id, "type:src/components/Card.tsx:text-[14px]:0");
assert.equal(by("text-[14px]", 1).id, "type:src/components/Card.tsx:text-[14px]:1");
assert.equal(scanSource(`\n\n${source}`, "src/components/Card.tsx", colours).find((one) => one.token === "p-[16px]")!.id, by("p-[16px]").id, "not by its line");

// Fixes go in from the end; one whose text has changed is left.
const fixes = ["p-[16px]", "rounded-[8px]"].map((token) => ({ start: by(token).start, end: by(token).end, expect: token, replacement: by(token).options[0].replacement }));
const done = applyFixes(source, fixes);
assert.match(done.text, /flex p-4 gap-\[13px\] rounded-lg text-\[14px\]/);
assert.equal(done.skipped.length, 0);
const stale = applyFixes(source.replace("p-[16px]", "p-[20px]"), fixes);
assert.deepEqual(stale.skipped, [0], "the first changed under it");
assert.match(stale.text, /rounded-lg/);
console.log("cleanup: ok");
