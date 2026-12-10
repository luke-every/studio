import type TS from "typescript";
import { restyle, type Context } from "@/lib/tailwind-classes";

/**
 * A change of look made on one variant of a component made on the canvas, written the way production's Button is: classes all its variants share stay in the
 * element's class list, and what differs is a map of classes by variant (`VARIANTS[variant]`). A property is either shared or varied, never both, so two
 * classes never fight: the first time one variant changes it, the shared class moves into every variant's entry and the changed variant takes the new one.
 *
 * Returns null when the component has no variants (the change is written as any other), or the edits to its file.
 */
type Change = { start: number; end: number; text: string };
type Ts = typeof TS;

const tokens = (text: string) => text.split(/\s+/).filter(Boolean);
/** A piece of a class list with its words changed, its spaces at either end kept (they part it from what is around it in a template). */
const rebuild = (original: string, words: string[]) => `${/^\s*/.exec(original)![0]}${words.join(" ")}${words.length ? /\s*$/.exec(original)![0] : ""}`;

export function variantWrite(
  ts: Ts,
  sf: TS.SourceFile,
  element: TS.JsxOpeningElement | TS.JsxSelfClosingElement,
  css: Record<string, string>,
  ctx: Context,
  /** The variant the change was made on; none for the component's own drawing, which is its default. */
  given: string | undefined,
  /** Names of maps made in this write, so two elements don't make the same one. */
  taken: Set<string>,
): { changes: Change[] } | { why: string } | null {
  // The component it is in, and its variants: the options of its `variant` prop.
  let fn: TS.Node | undefined = element;
  while (fn && !((ts.isFunctionDeclaration(fn) || ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)) && fn.parameters[0] && ts.isObjectBindingPattern(fn.parameters[0].name))) fn = fn.parent;
  if (!fn) return null;
  const param = (fn as TS.FunctionDeclaration).parameters[0];
  const binding = (param.name as TS.ObjectBindingPattern).elements.find((one) => (one.propertyName ?? one.name).getText(sf) === "variant");
  if (!binding) return null;
  const fallback = binding.initializer && ts.isStringLiteral(binding.initializer) ? binding.initializer.text : undefined;
  const member = param.type && ts.isTypeLiteralNode(param.type) ? param.type.members.find((one) => ts.isPropertySignature(one) && one.name.getText(sf) === "variant") : undefined;
  const typed = member && ts.isPropertySignature(member) ? member.type : undefined;
  const alias = typed && ts.isTypeReferenceNode(typed) ? typed.typeName.getText(sf) : null;
  const union = alias ? sf.statements.find((one): one is TS.TypeAliasDeclaration => ts.isTypeAliasDeclaration(one) && one.name.text === alias)?.type : typed;
  const variants = union && ts.isUnionTypeNode(union) ? union.types.flatMap((one) => (ts.isLiteralTypeNode(one) && ts.isStringLiteral(one.literal) ? [one.literal.text] : [])) : [];
  if (!alias || !variants.length || !fallback) return null;
  const variant = given ?? fallback;
  if (!variants.includes(variant)) return { why: `There's no ${variant} variant in the code any more.` };

  // The element's class list: plain text, or a template literal, which may already use a map of variants.
  const attribute = element.attributes.properties.find((one): one is TS.JsxAttribute => ts.isJsxAttribute(one) && one.name.getText(sf) === "className");
  const init = attribute?.initializer;
  const value = init && ts.isJsxExpression(init) ? init.expression : init;
  const single = value && (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value));
  const template = value && ts.isTemplateExpression(value) ? value : null;
  if (attribute && !single && !template) return { why: "This element's classes are built from code (not plain text), so there's nowhere certain to write the change." };
  const spans: { text: string; start: number; end: number }[] = !value
    ? []
    : single
      ? [{ text: (value as TS.StringLiteral).text, start: value.getStart(sf) + 1, end: value.end - 1 }]
      : [
          { text: template!.head.text, start: template!.head.getStart(sf) + 1, end: template!.head.end - 2 },
          ...template!.templateSpans.map((span) => ({ text: span.literal.text, start: span.literal.getStart(sf) + 1, end: span.literal.end - (ts.isTemplateTail(span.literal) ? 1 : 2) })),
        ];
  // The map it already uses (`${NAME[variant]}`), and that map's entries.
  const used = template?.templateSpans.map((span) => span.expression).find((one): one is TS.ElementAccessExpression => ts.isElementAccessExpression(one) && ts.isIdentifier(one.expression) && one.argumentExpression.getText(sf) === "variant");
  const mapName = used ? (used.expression as TS.Identifier).text : null;
  let map: TS.ObjectLiteralExpression | null = null;
  if (mapName) {
    for (const statement of sf.statements) {
      if (!ts.isVariableStatement(statement)) continue;
      for (const one of statement.declarationList.declarations) {
        let found = one.initializer;
        while (found && (ts.isAsExpression(found) || ts.isSatisfiesExpression(found) || ts.isParenthesizedExpression(found))) found = found.expression;
        if (one.name.getText(sf) === mapName && found && ts.isObjectLiteralExpression(found)) map = found;
      }
    }
    if (!map) return { why: `${mapName} isn't a plain map of classes, so there's nowhere certain to write the change.` };
  }
  const entries = new Map<string, TS.StringLiteral>();
  for (const one of map?.properties ?? []) if (ts.isPropertyAssignment(one) && (ts.isStringLiteral(one.initializer) || ts.isNoSubstitutionTemplateLiteral(one.initializer))) entries.set(one.name.getText(sf).replace(/^["']|["']$/g, ""), one.initializer as TS.StringLiteral);
  const entry = entries.get(variant)?.text ?? "";

  // The change, worked out over the shared classes and this variant's together. What it takes out of the shared ones moves into every other variant (they keep
  // looking as they did); whatever it adds is this variant's alone.
  // Four equal sides are one padding (or margin): one class, which takes the place of the one it had, rather than four laid over it.
  const merged = { ...css };
  for (const box of ["padding", "margin"]) {
    const sides = ["top", "right", "bottom", "left"].map((side) => merged[`${box}-${side}`]);
    if (sides.every((one) => one !== undefined && one === sides[0])) {
      for (const side of ["top", "right", "bottom", "left"]) delete merged[`${box}-${side}`];
      merged[box] = sides[0]!;
    }
  }
  const made = restyle([...spans.map((one) => one.text), entry], merged, ctx);
  if ("why" in made) return { why: made.why };
  const before = new Set(spans.flatMap((one) => tokens(one.text)));
  const after = new Set(made.pieces.slice(0, spans.length).flatMap(tokens));
  const moved = [...before].filter((one) => !after.has(one));
  const addedToShared = [...after].filter((one) => !before.has(one));
  const mine = [...new Set([...tokens(made.pieces[spans.length]), ...addedToShared])];
  const shared = spans.map((one, index) => rebuild(one.text, tokens(made.pieces[index]).filter((word) => !addedToShared.includes(word))));
  const others = (text: string) => [...new Set([...tokens(text), ...moved])].join(" ");

  const changes: Change[] = [];
  const name =
    mapName ??
    (() => {
      const own = new Set(sf.statements.flatMap((one) => (ts.isVariableStatement(one) ? one.declarationList.declarations.map((d) => d.name.getText(sf)) : [])));
      const tag = element.tagName.getText(sf).toUpperCase();
      // The component's own top element takes the plain name, as production's do; any other is named by what it is.
      const node = ts.isJsxOpeningElement(element) ? element.parent : element;
      const top = !(ts.isJsxElement(node.parent) || ts.isJsxFragment(node.parent)) ? "VARIANTS" : `${tag}_VARIANTS`;
      let pick = top;
      for (let n = 2; own.has(pick) || taken.has(pick); n++) pick = `${top.replace(/_?\d+$/, "")}_${n}`;
      taken.add(pick);
      return pick;
    })();
  if (map) {
    for (const one of variants) {
      const literal = entries.get(one);
      const text = one === variant ? mine.join(" ") : others(literal?.text ?? "");
      if (literal) {
        if (text !== literal.text) changes.push({ start: literal.getStart(sf) + 1, end: literal.end - 1, text });
      } else changes.push({ start: map.properties.end, end: map.properties.end, text: `${map.properties.length && !map.properties.hasTrailingComma ? "," : ""}\n  ${JSON.stringify(one)}: ${JSON.stringify(text)},` });
    }
  } else {
    // The first change of this element on a variant: its map is made, above the component, with an entry for each variant.
    let statement: TS.Node = fn;
    while (statement.parent && !ts.isSourceFile(statement.parent)) statement = statement.parent;
    const lines = variants.map((one) => `  ${/^[A-Za-z_$][\w$]*$/.test(one) ? one : JSON.stringify(one)}: ${JSON.stringify(one === variant ? mine.join(" ") : others(""))},`);
    changes.push({ start: statement.getStart(sf), end: statement.getStart(sf), text: `const ${name}: Record<${alias}, string> = {\n${lines.join("\n")}\n};\n\n` });
  }
  // The class list: the shared classes, and the map used where it isn't yet.
  const use = `\${${name}[variant]}`;
  if (!attribute) changes.push({ start: element.tagName.end, end: element.tagName.end, text: ` className={\`${use}\`}` });
  else if (single) {
    // `className="a b"` (or `{"a b"}`) becomes a template literal that uses the map.
    const literal = `\`${[shared[0].trim(), use].filter(Boolean).join(" ")}\``;
    const whole = init && ts.isJsxExpression(init) ? value! : init!;
    changes.push({ start: whole.getStart(sf), end: whole.end, text: whole === value && init && ts.isJsxExpression(init) ? literal : `{${literal}}` });
  } else {
    spans.forEach((one, index) => {
      const text = index === 0 && !mapName ? `${shared[0].trimEnd()}${shared[0].trim() ? " " : ""}${use} ` : shared[index];
      if (text !== one.text) changes.push({ start: one.start, end: one.end, text });
    });
  }
  return { changes };
}
