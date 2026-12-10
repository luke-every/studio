/**
 * The studio's typography styles, as data: the names, for the canvas's panel and the checks. What each is (its size, weight, line height and spacing) is in theme.css, as
 * `--type-<id>-size` and so on, and is read from there: `readTypeStyles` from the stylesheets' text, `typeStylesNow` from the page. scripts/check-design-system.mjs fails when
 * this list and the stylesheet differ.
 */
export type TypeStyleName = { id: string; label: string; group: "Headings" | "Text" | "Labels" };

export const TYPE_STYLES: TypeStyleName[] = [
  { id: "display-48", label: "Display 48", group: "Headings" },
  { id: "heading-32", label: "Heading 32", group: "Headings" },
  { id: "heading-24", label: "Heading 24", group: "Headings" },
  { id: "heading-20", label: "Heading 20", group: "Headings" },
  { id: "title-16", label: "Title 16", group: "Headings" },
  { id: "body-18", label: "Body 18", group: "Text" },
  { id: "body-16", label: "Body 16", group: "Text" },
  { id: "body-14", label: "Body 14", group: "Text" },
  { id: "body-12", label: "Body 12", group: "Text" },
  { id: "body-11", label: "Body 11", group: "Text" },
  { id: "label-14", label: "Label 14", group: "Labels" },
  { id: "label-12", label: "Label 12", group: "Labels" },
  { id: "label-11", label: "Label 11", group: "Labels" },
];

/** A style with what it comes to: the size in pixels, the weight, and the line height and spacing as percentages (as a text layer keeps them). */
export type TypeStyle = TypeStyleName & { size: number; weight: number; lineHeight: number; letterSpacing: number; /** The face it is set in, when it has one of its own (the prototypes' styles do). */ family?: "diatype" | "marist" };

const PARTS = ["size", "weight", "leading", "tracking"] as const;
const number = (text: string) => (text.trim().endsWith("rem") ? parseFloat(text) * 16 : parseFloat(text));
/** The same text for a number's sake: `-0.02em` is -2 (a percentage of the size), `1.5` is 150. */
const asStyle = (name: TypeStyleName, value: (part: (typeof PARTS)[number]) => string): TypeStyle => ({
  ...name,
  size: Math.round(number(value("size")) * 100) / 100,
  weight: number(value("weight")),
  lineHeight: Math.round(number(value("leading")) * 10000) / 100,
  letterSpacing: Math.round(number(value("tracking")) * 10000) / 100,
});

/** The styles as the page has them now (in the browser). */
export function typeStylesNow(): TypeStyle[] {
  const page = getComputedStyle(document.documentElement);
  return TYPE_STYLES.map((name) => asStyle(name, (part) => page.getPropertyValue(`--type-${name.id}-${part}`)));
}

/** The styles from the stylesheets' text, with each custom property followed to the value it comes to. */
export function readTypeStyles(declared: Map<string, string>): TypeStyle[] {
  const resolve = (name: string) => {
    let value = declared.get(name) ?? "";
    for (let step = 0; step < 8 && value.startsWith("var("); step++) value = declared.get(value.match(/var\((--[\w-]+)/)?.[1] ?? "") ?? "";
    return value;
  };
  return TYPE_STYLES.map((name) => asStyle(name, (part) => resolve(`--type-${name.id}-${part}`)));
}

/** The style a text comes to, when it is exactly one: this size, weight, line height and spacing (the line height and spacing within half a percent). */
export function styleOf(styles: TypeStyle[], text: { size: number; weight: number; lineHeight: number; letterSpacing: number }) {
  return styles.find((one) => Math.abs(one.size - text.size) < 0.5 && one.weight === text.weight && Math.abs(one.lineHeight - text.lineHeight) < 0.5 && Math.abs(one.letterSpacing - text.letterSpacing) < 0.5)?.id;
}
