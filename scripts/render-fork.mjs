// A component made on the canvas, drawn without its dev server: its file is plain JSX (elements, classes, words, props; see `frameMarkup`), so it is read as
// HTML here, each element marked with where it is written (`data-studio-loc`, as the dev server's loader marks them), and styled by the prototype's own
// Tailwind, built for the classes its files hold. The studio lays that out in a page of its own and draws it as a copy (see `followMade`).
//
// What it evaluates is what such a component is made of: its props (with their defaults), constants (a map of variants), template literals, `cn`/`clsx`,
// `?:`, `&&`, `||`, `??`, comparisons. Anything else is nothing, so a component that does more draws what it can rather than failing; it is then one to run.
// Another component it uses is drawn from its own file where it stands, marked as an instance (`data-studio-component`): picked whole, not edited from here.
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const CLASS_JOINERS = new Set(["cn", "clsx", "classNames", "twMerge", "cx"]);
const MAX_DEPTH = 6;
const escape = (text) => String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const quote = (text) => escape(text).replace(/"/g, "&quot;");
const unitless = new Set(["opacity", "z-index", "font-weight", "line-height", "flex", "flex-grow", "flex-shrink", "order"]);

/** The record of a component this project has made on the canvas, or null for one that isn't (a fork of a production component runs on its dev server). */
export function madeRecord(dir, id) {
  try {
    const record = JSON.parse(readFileSync(join(dir, ".studio", "forks.json"), "utf8"))[id];
    return record?.from?.source === "canvas" ? record : null;
  } catch {
    return null;
  }
}

/** JSX words as React reads them: lines trimmed, blank ones dropped, the rest joined by a space. */
function jsxText(raw) {
  const lines = raw.split(/\r?\n/);
  if (lines.length === 1) return raw;
  return lines
    .map((line, at) => (at === 0 ? line.trimEnd() : at === lines.length - 1 ? line.trimStart() : line.trim()))
    .filter(Boolean)
    .join(" ");
}

/** A file read once while unchanged: its functions, constants and imports by name. */
const modules = new Map();
function moduleOf(file) {
  const stamp = statSync(file).mtimeMs;
  const known = modules.get(file);
  if (known?.stamp === stamp) return known;
  const sf = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const functions = new Map();
  const constants = new Map();
  const imports = new Map();
  const types = new Map();
  const words = new Set();
  const visit = (node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) {
      for (const one of node.text.split(/\s+/)) if (one) words.add(one);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  for (const statement of sf.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name) functions.set(statement.name.text, statement);
    else if (ts.isVariableStatement(statement)) {
      for (const one of statement.declarationList.declarations) {
        if (!ts.isIdentifier(one.name) || !one.initializer) continue;
        const value = one.initializer;
        if (ts.isArrowFunction(value) || ts.isFunctionExpression(value)) functions.set(one.name.text, value);
        else constants.set(one.name.text, value);
      }
    } else if (ts.isImportDeclaration(statement) && ts.isStringLiteral(statement.moduleSpecifier)) {
      const named = statement.importClause?.namedBindings;
      if (named && ts.isNamedImports(named)) for (const one of named.elements) imports.set(one.name.text, { from: statement.moduleSpecifier.text, name: (one.propertyName ?? one.name).text });
      if (statement.importClause?.name) imports.set(statement.importClause.name.text, { from: statement.moduleSpecifier.text, name: "default" });
    } else if (ts.isTypeAliasDeclaration(statement)) types.set(statement.name.text, statement.type);
  }
  const made = { stamp, file, sf, functions, constants, imports, types, words, values: new Map() };
  modules.set(file, made);
  return made;
}

/** Where an import points, among the prototype's own files. */
function resolveImport(dir, from, spec) {
  const base = spec.startsWith("@/") ? join(dir, "src", spec.slice(2)) : spec.startsWith(".") ? resolve(dirname(from), spec) : null;
  if (!base || !base.startsWith(dir + sep)) return null;
  for (const file of [base, `${base}.tsx`, `${base}.ts`, join(base, "index.tsx")]) if (existsSync(file) && statSync(file).isFile()) return file;
  return null;
}

/** Class names joined as `cn` does: strings, arrays and objects of conditions, falsy ones dropped. */
function joinClasses(values) {
  const out = [];
  const add = (value) => {
    if (!value) return;
    if (typeof value === "string" || typeof value === "number") out.push(String(value));
    else if (Array.isArray(value)) value.forEach(add);
    else if (typeof value === "object") for (const [key, on] of Object.entries(value)) if (on) out.push(key);
  };
  values.forEach(add);
  return out.join(" ");
}

function evaluate(node, scope) {
  if (!node) return undefined;
  if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node) || ts.isSatisfiesExpression?.(node) || ts.isTypeAssertionExpression(node)) return evaluate(node.expression, scope);
  if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
  if (ts.isNumericLiteral(node)) return Number(node.text);
  // Markup inside an expression (`{open && <p>…</p>}`, either side of `?:`): drawn where it lands.
  if (scope.ctx && (ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node) || ts.isJsxFragment(node))) return { html: toHtml(node, scope, scope.ctx) };
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword) return false;
  if (node.kind === ts.SyntaxKind.NullKeyword) return null;
  if (ts.isIdentifier(node)) {
    if (node.text === "undefined") return undefined;
    if (Object.hasOwn(scope.vars, node.text)) return scope.vars[node.text];
    const { mod } = scope;
    if (mod.values.has(node.text)) return mod.values.get(node.text);
    const init = mod.constants.get(node.text);
    if (!init) return undefined;
    mod.values.set(node.text, undefined);
    const value = evaluate(init, { vars: {}, mod, dir: scope.dir });
    mod.values.set(node.text, value);
    return value;
  }
  if (ts.isTemplateExpression(node)) return node.head.text + node.templateSpans.map((span) => `${evaluate(span.expression, scope) ?? ""}${span.literal.text}`).join("");
  if (ts.isPropertyAccessExpression(node)) return evaluate(node.expression, scope)?.[node.name.text];
  if (ts.isElementAccessExpression(node)) {
    const key = evaluate(node.argumentExpression, scope);
    return key === undefined || key === null ? undefined : evaluate(node.expression, scope)?.[key];
  }
  if (ts.isObjectLiteralExpression(node)) {
    const object = {};
    for (const one of node.properties) {
      if (ts.isPropertyAssignment(one)) object[ts.isComputedPropertyName(one.name) ? evaluate(one.name.expression, scope) : one.name.text] = evaluate(one.initializer, scope);
      else if (ts.isShorthandPropertyAssignment(one)) object[one.name.text] = evaluate(one.name, scope);
      else if (ts.isSpreadAssignment(one)) Object.assign(object, evaluate(one.expression, scope) ?? {});
    }
    return object;
  }
  if (ts.isArrayLiteralExpression(node)) return node.elements.map((one) => evaluate(one, scope));
  if (ts.isConditionalExpression(node)) return evaluate(node.condition, scope) ? evaluate(node.whenTrue, scope) : evaluate(node.whenFalse, scope);
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) return !evaluate(node.operand, scope);
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    const left = evaluate(node.left, scope);
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return left && evaluate(node.right, scope);
    if (op === ts.SyntaxKind.BarBarToken) return left || evaluate(node.right, scope);
    if (op === ts.SyntaxKind.QuestionQuestionToken) return left ?? evaluate(node.right, scope);
    const right = evaluate(node.right, scope);
    if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken) return left === right;
    if (op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) return left !== right;
    if (op === ts.SyntaxKind.PlusToken) return left + right;
    return undefined;
  }
  // Class lists put together as production's Button does: `[BASE, VARIANTS[variant], className].filter(Boolean).join(" ")`.
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const on = evaluate(node.expression.expression, scope);
    const method = node.expression.name.text;
    if (Array.isArray(on) && method === "filter" && node.arguments[0]?.getText(scope.mod.sf) === "Boolean") return on.filter(Boolean);
    if (Array.isArray(on) && method === "join") return on.join(node.arguments.length ? String(evaluate(node.arguments[0], scope)) : ",");
    if (typeof on === "string" && method === "trim") return on.trim();
    return undefined;
  }
  if (ts.isCallExpression(node) && ts.isIdentifier(node.expression)) {
    const name = node.expression.text;
    const imported = scope.mod.imports.get(name)?.name;
    if (CLASS_JOINERS.has(name) || CLASS_JOINERS.has(imported)) return joinClasses(node.arguments.map((one) => evaluate(one, scope)));
  }
  return undefined;
}

/** Props given in JSX, evaluated: `{...spread}` included, `key`, `ref` and handlers not. */
function propsOf(opening, scope) {
  const props = {};
  for (const attribute of opening.attributes.properties) {
    if (ts.isJsxSpreadAttribute(attribute)) {
      Object.assign(props, evaluate(attribute.expression, scope) ?? {});
      continue;
    }
    const key = attribute.name.getText(scope.mod.sf);
    if (key === "key" || key === "ref" || /^on[A-Z]/.test(key)) continue;
    const init = attribute.initializer;
    props[key] = !init ? true : ts.isStringLiteral(init) ? init.text : ts.isJsxExpression(init) ? evaluate(init.expression, scope) : undefined;
  }
  return props;
}

const styleText = (style) =>
  Object.entries(style ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== false && value !== "")
    .map(([key, value]) => {
      const property = key.startsWith("--") ? key : key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
      return `${property}:${typeof value === "number" && !unitless.has(property) ? `${value}px` : value}`;
    })
    .join(";");

/** What a JSX child evaluates to, as HTML. Children handed down from where a component is used come as HTML already (`{ html }`). */
function childHtml(value) {
  if (value === null || value === undefined || value === false || value === true) return "";
  if (Array.isArray(value)) return value.map(childHtml).join("");
  if (typeof value === "object") return typeof value.html === "string" ? value.html : "";
  return escape(value);
}

/**
 * One JSX node as HTML. `own`: the file being drawn is this one, so its elements carry where they are written. `mark`: the first element drawn is the root of
 * an instance of another component, and carries that (where it is used, and its name and props) instead.
 */
function toHtml(node, scope, ctx) {
  const { sf } = scope.mod;
  if (ts.isParenthesizedExpression(node)) return toHtml(node.expression, scope, ctx);
  if (ts.isJsxText(node)) return escape(jsxText(node.text));
  if (ts.isJsxExpression(node)) return childHtml(evaluate(node.expression, scope));
  if (ts.isJsxFragment(node)) return node.children.map((child) => toHtml(child, scope, ctx)).join("");
  const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
  if (!opening) return childHtml(evaluate(node, scope));
  const name = opening.tagName.getText(sf);
  const at = sf.getLineAndCharacterOfPosition(opening.tagName.getStart(sf));
  const loc = `${relative(scope.dir, scope.mod.file).split(sep).join("/")}:${at.line + 1}:${at.character + 1}`;
  const props = propsOf(opening, scope);
  const inner = () => (ts.isJsxElement(node) ? node.children.map((child) => toHtml(child, scope, ctx)).join("") : "");
  if (name === "Fragment" || name === "React.Fragment") return inner();
  if (!/^[a-z]/.test(name)) {
    // Another component: drawn from its own file, where it is. One the studio can't find (or too deep) draws what it was given.
    const found = componentNamed(name, scope);
    if (!found || ctx.depth >= MAX_DEPTH) return inner();
    if (ts.isJsxElement(node)) props.children = { html: inner() };
    const plain = Object.fromEntries(Object.entries(props).filter(([key, value]) => key !== "children" && key !== "className" && ["string", "number", "boolean"].includes(typeof value)));
    return renderFunction(found.fn, found.mod, props, scope.dir, { depth: ctx.depth + 1, own: false, seen: ctx.seen, mark: ctx.own ? { loc, name, props: plain } : null });
  }
  let attributes = "";
  if (ctx.mark) {
    attributes += ` data-studio-loc="${quote(ctx.mark.loc)}" data-studio-component="${quote(ctx.mark.name)}" data-studio-instance data-studio-props="${quote(JSON.stringify(ctx.mark.props))}"`;
    ctx.mark = null;
  } else if (ctx.own) attributes += ` data-studio-loc="${quote(loc)}"`;
  for (const [key, value] of Object.entries(props)) {
    if (key === "children" || value === undefined || value === null || value === false) continue;
    if (key === "style") {
      const text = styleText(value);
      if (text) attributes += ` style="${quote(text)}"`;
      continue;
    }
    const named = key === "className" ? "class" : key === "htmlFor" ? "for" : key;
    if (typeof value === "object") continue;
    attributes += value === true ? ` ${named}` : ` ${named}="${quote(named === "class" ? String(value).trim().replace(/\s+/g, " ") : value)}"`;
  }
  if (VOID.has(name)) return `<${name}${attributes}>`;
  const children = ts.isJsxElement(node) ? inner() : childHtml(props.children);
  return `<${name}${attributes}>${children}</${name}>`;
}

/** A component by the name it is used under in this file: declared here, or imported from one of the prototype's own files. */
function componentNamed(name, scope) {
  const here = scope.mod.functions.get(name);
  if (here) return { fn: here, mod: scope.mod };
  const imported = scope.mod.imports.get(name);
  const file = imported && resolveImport(scope.dir, scope.mod.file, imported.from);
  if (!file) return null;
  const mod = moduleOf(file);
  scope.seen?.add(mod);
  const fn = mod.functions.get(imported.name);
  return fn ? { fn, mod } : null;
}

/** A component function drawn with `props`: its parameter bound (defaults included), the constants it declares, then the JSX it returns. */
function renderFunction(fn, mod, props, dir, ctx) {
  const vars = {};
  const scope = { vars, mod, dir, seen: ctx.seen, ctx };
  const param = fn.parameters[0];
  if (param && ts.isObjectBindingPattern(param.name)) {
    const used = new Set();
    for (const element of param.name.elements) {
      if (element.dotDotDotToken && ts.isIdentifier(element.name)) {
        vars[element.name.text] = Object.fromEntries(Object.entries(props).filter(([key]) => !used.has(key)));
        continue;
      }
      const key = (element.propertyName ?? element.name).getText(mod.sf);
      used.add(key);
      if (ts.isIdentifier(element.name)) vars[element.name.text] = props[key] === undefined && element.initializer ? evaluate(element.initializer, scope) : props[key];
    }
  } else if (param && ts.isIdentifier(param.name)) vars[param.name.text] = props;
  let found = null;
  const body = fn.body;
  if (body && !ts.isBlock(body)) found = body;
  else if (body) {
    for (const statement of body.statements) {
      if (ts.isVariableStatement(statement)) {
        for (const one of statement.declarationList.declarations) if (ts.isIdentifier(one.name)) vars[one.name.text] = evaluate(one.initializer, scope);
      } else if (ts.isReturnStatement(statement)) {
        found = statement.expression;
        break;
      }
    }
  }
  return found ? toHtml(found, scope, ctx) : "";
}

/** The fonts the prototype's layout loads with `localFont`, as `@font-face` rules on files the helper serves, and the variables that name them. */
function localFonts(dir, fontAt) {
  const layout = join(dir, "src", "app", "layout.tsx");
  if (!existsSync(layout)) return "";
  const source = readFileSync(layout, "utf8");
  let css = "";
  let names = "";
  for (const [, body] of source.matchAll(/localFont\(\{([\s\S]*?)\}\s*\)/g)) {
    const variable = /variable:\s*["'](--[\w-]+)["']/.exec(body)?.[1];
    if (!variable) continue;
    const family = `studio${variable.slice(1)}`;
    for (const [entry] of body.matchAll(/\{[^{}]*path:\s*["'][^"']+["'][^{}]*\}/g)) {
      const path = /path:\s*["']([^"']+)["']/.exec(entry)[1];
      const weight = /weight:\s*["'](\d+)["']/.exec(entry)?.[1] ?? "400";
      const style = /style:\s*["'](\w+)["']/.exec(entry)?.[1] ?? "normal";
      const file = relative(dir, resolve(dirname(layout), path)).split(sep).join("/");
      css += `@font-face{font-family:"${family}";src:url("${fontAt(file)}");font-weight:${weight};font-style:${style};font-display:block}`;
    }
    names += `${variable}:"${family}";`;
  }
  return names ? `${css}:root{${names}}` : css;
}

/** A compiler for the prototype's stylesheet, kept while the file is unchanged: building it reads production's stylesheet too. */
const compilers = new Map();
async function compilerFor(sheet) {
  const stamp = statSync(sheet).mtimeMs;
  const known = compilers.get(sheet);
  if (known?.stamp === stamp) return known.compiler;
  const { compile } = await import(require.resolve("@tailwindcss/node"));
  const compiler = await compile(readFileSync(sheet, "utf8"), { base: dirname(sheet), onDependency() {} });
  compilers.set(sheet, { stamp, compiler });
  return compiler;
}

/**
 * One component made on the canvas, ready to lay out: its markup inside the stage (`[data-stage]`, as its stage page draws it), the CSS its files' classes
 * need, and its fonts. `props` are what an instance of it is given (an override, a variant). `fontAt` makes the address a font file is served at. `files` are
 * the prototype's files it was drawn from, so a change to a component inside it draws it again.
 */
export async function renderMade(dir, id, fontAt, props = {}) {
  const record = madeRecord(dir, id);
  if (!record) return null;
  const mod = moduleOf(join(dir, "src", "components", "forks", record.folder, `${record.file}.tsx`));
  const fn = mod.functions.get(record.exportName);
  if (!fn) throw new Error(`${record.exportName} isn't in its file.`);
  const seen = new Set([mod]);
  const markup = renderFunction(fn, mod, props, dir, { depth: 0, own: true, mark: null, seen });
  if (!markup) throw new Error(`${record.exportName} doesn't return any markup.`);
  const sheet = join(dir, "src", "app", "globals.css");
  const candidates = new Set([...seen].flatMap((one) => [...one.words]));
  const css = existsSync(sheet) ? (await compilerFor(sheet)).build([...candidates]) : "";
  // What is changed on it belongs to this component (and to the variant drawn, if it has them): the edits it makes are written into its file (see source-edits.ts).
  const spec = propSpecs(fn, mod, dir);
  const variant = spec.find((one) => one.name === "variant");
  const page = `fork:${id}${variant && typeof props.variant === "string" && props.variant !== variant.value ? `#variant=${props.variant}` : ""}`;
  const values = Object.fromEntries(spec.map((one) => [one.name, props[one.name] ?? one.value]));
  // The stage takes no width of its own: the component is as wide as its top element says (a hugging frame as what it holds, a fixed one its width), as in Figma.
  const stage = `<div data-stage data-studio-page="${quote(page)}" data-studio-spec="${quote(JSON.stringify(spec))}" data-studio-values="${quote(JSON.stringify(values))}" style="display:block;width:max-content">`;
  return { html: `${stage}${markup}</div>`, css, fonts: localFonts(dir, fontAt), files: [...seen].map((one) => relative(dir, one.file).split(sep).join("/")) };
}

/** The options a type gives, when it is a union of words (`"default" | "quiet"`, or the name of one); else what kind of value it is. */
function kindOf(type, mod) {
  if (!type) return { kind: "other" };
  if (ts.isTypeReferenceNode(type) && ts.isIdentifier(type.typeName) && mod.types.has(type.typeName.text)) return kindOf(mod.types.get(type.typeName.text), mod);
  // `keyof typeof VARIANTS`: the keys of that map.
  if (ts.isTypeOperatorNode(type) && type.operator === ts.SyntaxKind.KeyOfKeyword && ts.isTypeQueryNode(type.type) && ts.isIdentifier(type.type.exprName)) {
    const map = evaluate(type.type.exprName, { vars: {}, mod });
    if (map && typeof map === "object" && !Array.isArray(map)) return { kind: "options", options: Object.keys(map) };
  }
  if (ts.isUnionTypeNode(type)) {
    const words = type.types.filter((one) => ts.isLiteralTypeNode(one) && ts.isStringLiteral(one.literal)).map((one) => one.literal.text);
    if (words.length && words.length === type.types.filter((one) => one.kind !== ts.SyntaxKind.UndefinedKeyword).length) return { kind: "options", options: words };
  }
  if (type.kind === ts.SyntaxKind.StringKeyword) return { kind: "string" };
  if (type.kind === ts.SyntaxKind.BooleanKeyword) return { kind: "boolean" };
  if (type.kind === ts.SyntaxKind.NumberKeyword) return { kind: "number" };
  return { kind: "other" };
}

/** The props a component made on the canvas takes, as its panel shows them: each one's kind (and options), and what it is when it isn't given. Not `className` or `children`. */
export function propSpecs(fn, mod, dir) {
  const param = fn.parameters[0];
  if (!param || !ts.isObjectBindingPattern(param.name)) return [];
  const members = param.type && ts.isTypeLiteralNode(param.type) ? param.type.members : [];
  const typeOf = (name) => members.find((one) => ts.isPropertySignature(one) && one.name.getText(mod.sf) === name)?.type;
  const scope = { vars: {}, mod, dir };
  return param.name.elements
    .filter((one) => !one.dotDotDotToken && ts.isIdentifier(one.name))
    .map((one) => {
      const name = (one.propertyName ?? one.name).getText(mod.sf);
      return { name, optional: true, ...kindOf(typeOf(name), mod), value: one.initializer ? evaluate(one.initializer, scope) : undefined };
    })
    .filter((one) => one.name !== "className" && one.name !== "children" && ["string", "number", "boolean"].includes(typeof one.value));
}
