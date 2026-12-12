// Checks what cleanup finds in a prototype's code, and what it says to do: `npx tsx scripts/check-cleanup.mts`.
import assert from "node:assert/strict";
import { applyFixes, fixOf, scanSource } from "../src/lib/cleanup-scan.ts";
import { PROTOTYPE_TYPE_STYLES, withTypeStyles } from "../src/lib/design-system/prototype-type-styles.ts";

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

// A size typed in is offered the type system's styles for it, the one that fits the weight and face first, and takes the line height with it.
const plain = by("text-[14px]", 0);
assert.equal(plain.tier, "choice");
assert.deepEqual(plain.options.map((one) => one.replacement), ["body-sm-regular", "body-sm-medium", "button-label"], "regular first: nothing says medium");
assert.equal(plain.options[0].note, "14/18 · Regular · line height 18, tracking -2%", "what the style would add is said");
assert.equal(plain.options[0].drop?.length, 0);
const own = by("text-[14px]", 1);
assert.equal(own.options[0].drop?.map((one) => one.token).join(), "leading-5", "its own line height goes with it");
// Not a size of the system: the sizes either side, one style each.
assert.deepEqual(by("text-[40px]").options.map((one) => one.replacement), ["heading-h1", "display-large"]);
assert.match(by("text-[40px]").why, /No style says this layer/);
assert.equal(by("text-[40px]").options[0].drop?.map((one) => one.token).join(), "leading-[1.5]");
const bold = scanSource(`export const A = () => <b className="text-sm font-bold lg:text-[14px] lg:font-medium font-serif text-[16px]">x</b>;`, "src/A.tsx", []);
assert.equal(bold.find((one) => one.token === "lg:text-[14px]")!.options[0].replacement, "lg:body-sm-medium", "the weight at the same width");
assert.equal(bold.find((one) => one.token === "lg:text-[14px]")!.options[0].drop?.map((one) => one.token).join(), "lg:font-medium", "only what is at that width");
assert.equal(bold.find((one) => one.token === "text-[16px]")!.options[0].replacement, "heading-h5", "a serif face is Marist");

// A colour nearly a token's is offered, one that is nobody's is not.
assert.equal(by("hover:bg-[#372d28]").tier, "choice");
assert.equal(by("hover:bg-[#372d28]").options[0].replacement, "hover:bg-dark");
assert.equal(by("border-[#123456]").tier, "none");

// Only the class written as a value: not a class that has a name, an import, or words that mention one.
assert.equal(found.some((one) => one.token === "p-[13px]"), false, "imports and copy are not classes");
assert.equal(found.some((one) => one.token === "leading-[1.5]"), false);

// Where it is, and the element it is on; a class map has none.
assert.equal(by("p-[16px]").line, 5);
// What it is a value of, as the screen's sections say it; and what is decided together.
assert.equal(by("p-[16px]").property, "Padding");
assert.equal(by("-mt-[8px]").property, "Margin");
assert.equal(by("gap-[13px]").property, "Gap");
assert.equal(by("rounded-[8px]").property, "Corners");
assert.equal(by("text-[40px]").property, "Text style");
assert.equal(by("text-[#372d27]").property, "Text colour");
assert.equal(by("hover:bg-[#372d28]").property, "Background");
assert.equal(by("bg-[#DAD6D2]").options[0].swatch, "#DAD6D2", "a colour token is drawn beside its name");
const both = scanSource(`export const A = () => <i className="bg-[#dad6d2] lg:bg-[#dad6d2]/50 p-[13px]" />; export const B = () => <b className="bg-[#DAD6D2] p-[13px]" />;`, "src/A.tsx", colours);
assert.equal(new Set(both.filter((one) => one.kind === "colour").map((one) => one.group)).size, 1, "the same colour in another case, variant or opacity is one row");
assert.equal(both.filter((one) => one.kind === "colour").length, 3);
assert.equal(new Set(both.filter((one) => one.kind === "spacing").map((one) => one.group)).size, 1);
assert.notEqual(by("gap-[13px]").group, both.find((one) => one.token === "p-[13px]")!.group, "another property is another row");
const sized = scanSource(`export const A = () => <><i className="text-[14px] font-medium" /><i className="text-[14px] font-bold" /><i className="text-[14px] font-medium" /></>;`, "src/A.tsx", []);
assert.deepEqual(sized.map((one) => one.group === sized[0].group), [true, false, true], "a size said in another weight is another row: its suggestions differ");
assert.equal(source.slice(by("p-[16px]").start, by("p-[16px]").end), "p-[16px]");

// Found again, it has the same id; two of one class are told apart.
assert.equal(by("text-[14px]", 0).id, "type:src/components/Card.tsx:text-[14px]:0");
assert.equal(by("text-[14px]", 1).id, "type:src/components/Card.tsx:text-[14px]:1");
assert.equal(scanSource(`\n\n${source}`, "src/components/Card.tsx", colours).find((one) => one.token === "p-[16px]")!.id, by("p-[16px]").id, "not by its line");

// Fixes go in from the end; one whose text has changed is left.
const fixes = ["p-[16px]", "rounded-[8px]"].map((token) => fixOf(source, by(token), 0)!);
const done = applyFixes(source, fixes);
assert.match(done.text, /flex p-4 gap-\[13px\] rounded-lg text-\[14px\]/);
assert.equal(done.skipped.length, 0);
const stale = applyFixes(source.replace("p-[16px]", "p-[20px]"), fixes);
assert.deepEqual(stale.skipped, [0], "the first changed under it");
assert.match(stale.text, /rounded-lg/);
// A style takes its siblings with it, with one space, and is all or nothing.
const typed = fixOf(source, by("text-[40px]"), 0)!;
const styled = applyFixes(source, [typed]);
assert.match(styled.text, /<p className="heading-h1 text-\[#372d27\] rounded-\[999px\] -mt-\[8px\]">/);
const clash = applyFixes(source, [typed, fixOf(source, by("text-[40px]"), 1)!]);
assert.deepEqual([clash.applied, clash.skipped], [[0], [1]], "two answers for one class: the first");
const moved = applyFixes(source.replace("leading-[1.5]", "leading-[2]"), [typed]);
assert.deepEqual(moved.skipped, [0], "a sibling that has changed leaves the whole fix");
assert.equal(moved.text, source.replace("leading-[1.5]", "leading-[2]"));
// The classes live in the prototype's stylesheet between markers: added once, replaced in place, nothing else touched.
const sheet = '@import "x.css";\n.mine { color: red; }\n';
const once = withTypeStyles(sheet);
assert.ok(once.startsWith(sheet.trim()), "what the prototype wrote is first, untouched");
assert.match(once, /@utility heading-h2 \{\n  font-family: var\(--font-serif\);\n  font-size: 28px;\n  line-height: 32px;\n  font-weight: 400;\n  letter-spacing: -0\.02em;\n\}/);
assert.match(once, /@utility body-sm-bold \{\n  font-family: var\(--font-sans\);\n  font-size: 14px;\n  line-height: 18px;\n  font-weight: 700;/);
assert.equal(withTypeStyles(once), once, "again is the same");
assert.equal(withTypeStyles(once.replace("28px", "99px")), once, "a changed block is put back");
assert.equal(once.match(/@utility /g)?.length, PROTOTYPE_TYPE_STYLES.length);
console.log("cleanup: ok");

// A text layer in Tailwind's own sizes is checked the same way: GuaranteeCard's body is exactly Body / SM / Regular, its headline is no style and says what would change.
const card = scanSource(`export const A = () => <><p className="font-sans text-base font-medium leading-5 tracking-[-0.32px] text-dark">h</p><p className="font-sans text-sm leading-[18px] tracking-[-0.28px] text-dark/70">b</p><p className="body-sm-regular text-sm">done</p></>;`, "src/A.tsx", []);
const types = card.filter((one) => one.kind === "type");
assert.equal(types.length, 2, "a layer already in a style is left be");
const body = types.find((one) => one.token === "text-sm")!;
assert.equal(body.tier, "auto");
assert.equal(body.options[0].replacement, "body-sm-regular");
assert.deepEqual(body.options[0].drop?.map((one) => one.token), ["font-sans", "leading-[18px]", "tracking-[-0.28px]"]);
const head = types.find((one) => one.token === "text-base")!;
assert.equal(head.tier, "choice");
assert.equal(head.options[0].label, "Body / Base / Medium");
assert.match(head.options[0].note ?? "", /line height 20 → 24/);
console.log("ok: text layers");
