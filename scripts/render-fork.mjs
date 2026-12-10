// A component made on the canvas, drawn without its dev server: its file is plain JSX (elements, classes, words; see `frameMarkup`), so it is read as HTML
// here, each element marked with where it is written (`data-studio-loc`, as the dev server's loader marks them), and styled by the prototype's own
// Tailwind, built for just the classes it uses. The studio lays that out in a page of its own and draws it as a copy (see `readMade`).
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative, resolve, sep } from "node:path";
import { createRequire } from "node:module";
import ts from "typescript";

const require = createRequire(import.meta.url);
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const escape = (text) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const quote = (text) => escape(text).replace(/"/g, "&quot;");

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

/** What a JSX attribute's value is, when it is plain: a string, or `{"a string"}`. */
function plainValue(init) {
  if (!init) return true;
  if (ts.isStringLiteral(init)) return init.text;
  if (ts.isJsxExpression(init) && init.expression && (ts.isStringLiteral(init.expression) || ts.isNoSubstitutionTemplateLiteral(init.expression))) return init.expression.text;
  return null;
}

function toHtml(node, sf, file, classes) {
  if (ts.isJsxText(node)) return escape(jsxText(node.text));
  if (ts.isJsxExpression(node)) {
    const value = node.expression;
    return value && (ts.isStringLiteral(value) || ts.isNoSubstitutionTemplateLiteral(value)) ? escape(value.text) : "";
  }
  if (ts.isJsxFragment(node)) return node.children.map((child) => toHtml(child, sf, file, classes)).join("");
  const opening = ts.isJsxElement(node) ? node.openingElement : ts.isJsxSelfClosingElement(node) ? node : null;
  if (!opening) return "";
  const name = opening.tagName.getText(sf);
  const children = ts.isJsxElement(node) ? node.children.map((child) => toHtml(child, sf, file, classes)).join("") : "";
  // Another component inside it isn't drawn yet: what it holds is, so the layout around it stays.
  if (!/^[a-z]/.test(name)) return children;
  const at = sf.getLineAndCharacterOfPosition(opening.tagName.getStart(sf));
  let attributes = ` data-studio-loc="${quote(`${file}:${at.line + 1}:${at.character + 1}`)}"`;
  for (const attribute of opening.attributes.properties) {
    if (!ts.isJsxAttribute(attribute)) continue;
    const key = attribute.name.getText(sf);
    const value = plainValue(attribute.initializer);
    if (value === null || key === "key" || key === "ref" || /^on[A-Z]/.test(key)) continue;
    const named = key === "className" ? "class" : key === "htmlFor" ? "for" : key;
    if (named === "class" && typeof value === "string") for (const one of value.split(/\s+/)) if (one) classes.add(one);
    attributes += value === true ? ` ${named}` : ` ${named}="${quote(value)}"`;
  }
  return VOID.has(name) ? `<${name}${attributes}>` : `<${name}${attributes}>${children}</${name}>`;
}

/** The JSX the component returns: the first a `return` in its exported function gives. */
function returned(sf, exportName) {
  let found = null;
  const visit = (node) => {
    if (found) return;
    if (ts.isReturnStatement(node) && node.expression) {
      let value = node.expression;
      while (ts.isParenthesizedExpression(value)) value = value.expression;
      if (ts.isJsxElement(value) || ts.isJsxSelfClosingElement(value) || ts.isJsxFragment(value)) found = value;
    }
    ts.forEachChild(node, visit);
  };
  for (const statement of sf.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === exportName) visit(statement);
    else if (ts.isVariableStatement(statement) && statement.declarationList.declarations.some((one) => one.name.getText(sf) === exportName)) visit(statement);
  }
  return found;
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
 * One component made on the canvas, ready to lay out: its markup inside the stage (`[data-stage]`, as its stage page draws it), the CSS its classes
 * need, and its fonts. `fontAt` makes the address a font file is served at.
 */
export async function renderMade(dir, id, fontAt) {
  const record = madeRecord(dir, id);
  if (!record) return null;
  const path = join("src", "components", "forks", record.folder, `${record.file}.tsx`);
  const source = readFileSync(join(dir, path), "utf8");
  const sf = ts.createSourceFile(path, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const jsx = returned(sf, record.exportName);
  if (!jsx) throw new Error(`${record.exportName} doesn't return any markup.`);
  const classes = new Set();
  const markup = toHtml(jsx, sf, path.split(sep).join("/"), classes);
  const sheet = join(dir, "src", "app", "globals.css");
  const css = existsSync(sheet) ? (await compilerFor(sheet)).build([...classes]) : "";
  return { html: `<div data-stage style="display:block">${markup}</div>`, css, fonts: localFonts(dir, fontAt) };
}
