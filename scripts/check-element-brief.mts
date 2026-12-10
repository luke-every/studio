// Checks what an engineer's agent is given for an element: `npx tsx scripts/check-element-brief.mts`.
import assert from "node:assert/strict";
import { elementBrief } from "../src/lib/element-brief.ts";

const component = `export type ButtonCompVariant = "default" | "variant2";

const VARIANTS: Record<ButtonCompVariant, string> = {
  default: "px-6",
  variant2: "px-10",
};

export function ButtonComp({ className = "", variant = "default" }: { className?: string; variant?: ButtonCompVariant }) {
  return (
    <div className={\`flex \${VARIANTS[variant]} \${className}\`}>
      <p className="text-[40px]">Button label</p>
    </div>
  );
}
`;
const ways = { devices: [{ name: "Large phone", width: 390 }], controls: [] };
const at = (source: string, tag: string, file: string) => {
  const rows = source.split("\n");
  const line = rows.findIndex((row) => row.includes(`<${tag}`)) + 1;
  return elementBrief(source, { file, line, column: rows[line - 1].indexOf(`<${tag}`) + 2, fileLinks: [], ways })!;
};

// The top element of a made component is the component: whole file, its props and variants, and no page sizes.
const top = at(component, "div", "src/components/forks/ButtonComp/ButtonComp.tsx");
assert.match(top, /^# ButtonComp \(src\/components\/forks\/ButtonComp\/ButtonComp\.tsx\)/, top);
assert.match(top, /Takes: `\{ className\?: string; variant\?: ButtonCompVariant \}`/, top);
assert.match(top, /Variants of `variant`: `default`, `variant2`/, top);
assert.match(top, /export function ButtonComp\(/, "the signature is in the code");
assert.match(top, /export type ButtonCompVariant/, "and so is the type");
assert.doesNotMatch(top, /Ways to see it|Drawn on the canvas at/, top);

// An element inside it is a section, as before.
const inner = at(component, "p", "src/components/forks/ButtonComp/ButtonComp.tsx");
assert.match(inner, /^# src\/components\/forks\/ButtonComp\/ButtonComp\.tsx:\d+-\d+/, inner);
assert.match(inner, /Ways to see it/, inner);
assert.doesNotMatch(inner, /export function ButtonComp\(/, inner);

// The same markup in a file that isn't a made component is a section.
assert.match(at(component, "div", "src/app/page.tsx"), /^# src\/app\/page\.tsx:/);
console.log("element brief: ok");
