// Changes to a component made on the canvas that the canvas asks for by name, written into its file as an engineer would:
//  - `exposeText`: words typed over in one instance become a prop of the component (its old words the default), so each instance can say its own.
//  - `addVariant`: a variant, as production's Button has them: a `variant` prop typed by `<Name>Variant`, each map of classes given the new one as a copy of the default.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

import { madeRecord } from "./render-fork.mjs";
import { problemIn } from "./extract-section.mjs";

const RESERVED = new Set(["className", "children", "variant", "key", "ref", "style", "default", "class", "for", "if", "else", "return", "new", "this", "function", "const", "let", "var"]);

function open(dir, id) {
  const record = madeRecord(dir, id);
  if (!record) return { error: "That isn't a component made on the canvas." };
  const path = join("src", "components", "forks", record.folder, `${record.file}.tsx`);
  const source = readFileSync(join(dir, path), "utf8");
  const sf = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const statement = sf.statements.find((one) => (ts.isFunctionDeclaration(one) && one.name?.text === record.exportName) || (ts.isVariableStatement(one) && one.declarationList.declarations.some((d) => d.name.getText(sf) === record.exportName)));
  const fn = !statement ? null : ts.isFunctionDeclaration(statement) ? statement : statement.declarationList.declarations.find((d) => d.name.getText(sf) === record.exportName)?.initializer;
  if (!fn || !(ts.isFunctionDeclaration(fn) || ts.isArrowFunction(fn) || ts.isFunctionExpression(fn))) return { error: `${record.exportName} isn't a function in its file.` };
  return { record, path, file: join(dir, path), source, sf, statement, fn };
}

/** Writes the changes (from the end, so earlier places stay where they were) and checks the file still reads; if it doesn't, it is put back. */
function commit(opened, changes) {
  let out = opened.source;
  for (const change of [...changes].sort((a, b) => b.start - a.start)) out = out.slice(0, change.start) + change.text + out.slice(change.end);
  writeFileSync(opened.file, out);
  const problem = problemIn(opened.file);
  if (problem) {
    writeFileSync(opened.file, opened.source);
    return { error: `It couldn't be written cleanly (${problem}), so nothing changed.` };
  }
  return null;
}

/** A prop is added to the component's parameter (and its type), with its default: `{ className = "" }` becomes `{ className = "", label = "Hello" }`. */
function addProp(opened, name, type, initial) {
  const { fn, sf } = opened;
  const param = fn.parameters[0];
  const changes = [];
  if (!param) {
    const at = fn.parameters.pos;
    changes.push({ start: at, end: fn.parameters.end, text: `{ ${name} = ${initial} }: { ${name}?: ${type} }` });
    return { changes };
  }
  if (!ts.isObjectBindingPattern(param.name)) return { error: "Its props aren't written as a list of names, so a new one can't be added here. Add it in the code." };
  const last = param.name.elements[param.name.elements.length - 1];
  changes.push(last ? { start: last.end, end: last.end, text: `, ${name} = ${initial}` } : { start: param.name.getStart(sf) + 1, end: param.name.getStart(sf) + 1, text: ` ${name} = ${initial} ` });
  if (param.type && ts.isTypeLiteralNode(param.type)) {
    const members = param.type.members;
    const end = members.length ? members[members.length - 1] : null;
    const closed = end && /[;,]\s*$/.test(end.getText(sf));
    changes.push(end ? { start: end.end, end: end.end, text: `${closed ? "" : ";"} ${name}?: ${type}` } : { start: param.type.getStart(sf) + 1, end: param.type.getStart(sf) + 1, text: ` ${name}?: ${type} ` });
  } else if (param.type) return { error: "Its props are typed somewhere else, so a new one can't be added here. Add it in the code." };
  else changes.push({ start: param.name.end, end: param.name.end, text: `: { ${name}?: ${type} }` });
  return { changes };
}

/** A name for words as a prop: the first few, as one camelCase word (`Get started` is `getStarted`), else `label`; never one the component already has. */
function propName(words, taken) {
  const parts = words.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").trim().split(/\s+/).filter(Boolean).slice(0, 3);
  let base = parts.map((one, at) => (at ? one[0].toUpperCase() + one.slice(1) : one)).join("");
  if (!/^[a-z][a-zA-Z0-9]*$/.test(base) || base.length > 24 || RESERVED.has(base)) base = "label";
  let name = base;
  for (let n = 2; taken.has(name); n++) name = `${base}${n}`;
  return name;
}

/**
 * The words in the element written at `loc` (as they are now) made a prop. Returns the prop's name: the one they already are, if they are one.
 */
export function exposeText(dir, id, loc, words) {
  const opened = open(dir, id);
  if (opened.error) return opened;
  const { sf, fn, path } = opened;
  const found = /^(.+):(\d+):(\d+)$/.exec(loc ?? "");
  if (!found || found[1] !== path.split("\\").join("/")) return { error: "Those words aren't written in this component." };
  const [line, col] = [Number(found[2]), Number(found[3])];
  let element = null;
  const visit = (node) => {
    if (element) return;
    if (ts.isJsxOpeningElement(node)) {
      const at = sf.getLineAndCharacterOfPosition(node.tagName.getStart(sf));
      if (at.line + 1 === line && at.character + 1 === col) element = node.parent;
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  if (!element) return { error: "Nothing is there any more: the file has changed since it was drawn." };
  const param = fn.parameters[0];
  const taken = new Set(param && ts.isObjectBindingPattern(param.name) ? param.name.elements.map((one) => one.name.getText(sf)) : []);
  // Already a prop: `{label}`.
  const already = element.children.find((one) => ts.isJsxExpression(one) && one.expression && ts.isIdentifier(one.expression) && taken.has(one.expression.text));
  if (already) return { name: already.expression.text };
  const text = element.children.find((one) => ts.isJsxText(one) && one.text.trim() && one.text.replace(/\s+/g, " ").trim() === words.replace(/\s+/g, " ").trim());
  const literal = element.children.find((one) => ts.isJsxExpression(one) && one.expression && ts.isStringLiteral(one.expression) && one.expression.text.trim() === words.trim());
  if (!text && !literal) return { error: "Those words aren't plain text in the code, so they can't be made a prop here." };
  const name = propName(words, taken);
  const added = addProp(opened, name, "string", JSON.stringify(words.replace(/\s+/g, " ").trim()));
  if (added.error) return added;
  const changes = [...added.changes];
  if (text) {
    const inside = text.text;
    const at = inside.indexOf(inside.trim());
    changes.push({ start: text.pos + at, end: text.pos + at + inside.trim().length, text: `{${name}}` });
  } else changes.push({ start: literal.getStart(sf), end: literal.end, text: `{${name}}` });
  const failed = commit(opened, changes);
  return failed ?? { name };
}

/**
 * A variant called `name`: the component takes `variant` (typed by `<Name>Variant`, `"default"` the one it is drawn as), and each map of classes by variant has
 * the new one, starting as the default looks. Returns the variants it has now.
 */
export function addVariant(dir, id, name) {
  if (!/^[a-z][a-zA-Z0-9]{0,30}$/.test(name)) return { error: "A variant's name is one word, starting with a letter." };
  const opened = open(dir, id);
  if (opened.error) return opened;
  const { sf, fn, statement, record } = opened;
  const param = fn.parameters[0];
  const binding = param && ts.isObjectBindingPattern(param.name) ? param.name.elements.find((one) => (one.propertyName ?? one.name).getText(sf) === "variant") : null;
  const alias = `${record.exportName}Variant`;
  const changes = [];
  if (!binding) {
    if (name === "default") return { error: "The first variant is the component itself, already called default. Give the new one another name." };
    changes.push({ start: statement.getStart(sf), end: statement.getStart(sf), text: `export type ${alias} = "default" | "${name}";\n\n` });
    const added = addProp(opened, "variant", alias, '"default"');
    if (added.error) return added;
    changes.push(...added.changes);
    const failed = commit(opened, changes);
    return failed ?? { variants: ["default", name] };
  }
  // It has variants: the type gains this one, and every map of them an entry that starts as the default's.
  const fallback = binding.initializer && ts.isStringLiteral(binding.initializer) ? binding.initializer.text : "default";
  const typeName = param.type && ts.isTypeLiteralNode(param.type) ? param.type.members.find((one) => ts.isPropertySignature(one) && one.name.getText(sf) === "variant")?.type?.getText(sf) : null;
  const declared = sf.statements.find((one) => ts.isTypeAliasDeclaration(one) && one.name.text === typeName);
  if (!declared || !ts.isUnionTypeNode(declared.type)) return { error: "Its variants are typed somewhere else, so a new one can't be added here. Add it in the code." };
  const variants = declared.type.types.flatMap((one) => (ts.isLiteralTypeNode(one) && ts.isStringLiteral(one.literal) ? [one.literal.text] : []));
  if (variants.includes(name)) return { error: `There's already a variant called ${name}.` };
  changes.push({ start: declared.type.end, end: declared.type.end, text: ` | "${name}"` });
  for (const one of sf.statements) {
    if (!ts.isVariableStatement(one)) continue;
    for (const declaration of one.declarationList.declarations) {
      const typed = declaration.type?.getText(sf) ?? "";
      let init = declaration.initializer;
      while (init && (ts.isAsExpression(init) || ts.isSatisfiesExpression(init) || ts.isParenthesizedExpression(init))) init = init.expression;
      if (!init || !ts.isObjectLiteralExpression(init) || !typed.includes(typeName)) continue;
      const from = init.properties.find((p) => ts.isPropertyAssignment(p) && p.name.getText(sf).replace(/^["']|["']$/g, "") === fallback);
      const copied = from ? from.initializer.getText(sf) : '""';
      changes.push({ start: init.properties.end, end: init.properties.end, text: `${init.properties.length && !init.properties.hasTrailingComma ? "," : ""}\n  ${name}: ${copied},` });
    }
  }
  const failed = commit(opened, changes);
  return failed ?? { variants: [...variants, name] };
}
