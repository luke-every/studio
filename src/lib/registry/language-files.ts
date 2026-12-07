import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { LanguageId } from "@/lib/languages";

/**
 * A prototype's language files (`src/lib/copy.de.ts`, …): the lines of its copy in another language, under the same keys as `copy.ts`, as one plain object.
 * A line it lacks is shown in English, so the file holds only what is translated. Read as data and written whole, in the English file's order, so a line
 * added to it lands where it belongs and the file stays one thing to read.
 */
export type Tree = { [key: string]: Tree | Tree[] | string | undefined } | string | undefined;

const fileFor = (folder: string, language: LanguageId) => join(folder, "src", "lib", `copy.${language}.ts`);
const constFor = (language: LanguageId) => `COPY_${language.toUpperCase()}`;

/** The words of an object literal that holds only words: strings, objects, lists (with `undefined` for a place with nothing). */
async function literal(code: string, name: string): Promise<unknown> {
  const ts = await import("typescript");
  const source = ts.createSourceFile("copy.ts", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const value = (node: import("typescript").Node): unknown => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) return node.text;
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return value(node.expression);
    if (ts.isIdentifier(node) && node.text === "undefined") return undefined;
    if (ts.isOmittedExpression(node)) return undefined;
    if (ts.isArrayLiteralExpression(node)) return node.elements.map(value);
    if (ts.isObjectLiteralExpression(node)) {
      return Object.fromEntries(
        node.properties.map((property) => {
          if (!ts.isPropertyAssignment(property) || !(ts.isIdentifier(property.name) || ts.isStringLiteral(property.name))) throw new Error("A language file holds only plain words.");
          return [property.name.text, value(property.initializer)];
        }),
      );
    }
    throw new Error("A language file holds only plain words.");
  };
  let found: unknown;
  let seen = false;
  source.forEachChild((statement) => {
    if (!ts.isVariableStatement(statement)) return;
    for (const declaration of statement.declarationList.declarations) {
      if (ts.isIdentifier(declaration.name) && declaration.name.text === name && declaration.initializer) {
        found = value(declaration.initializer);
        seen = true;
      }
    }
  });
  if (!seen) throw new Error(`The language file has no ${name}.`);
  return found;
}

/** The words of the English `copy.ts`: the shape every language follows. */
export async function readEnglish(folder: string): Promise<unknown> {
  const code = await readFile(join(folder, "src", "lib", "copy.ts"), "utf8");
  const ts = await import("typescript");
  const source = ts.createSourceFile("copy.ts", code, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  let root: import("typescript").Expression | undefined;
  const find = (node: import("typescript").Node) => {
    if (!root && ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "tagged") root = node.arguments[0];
    ts.forEachChild(node, find);
  };
  find(source);
  if (!root) throw new Error("copy.ts isn't written as tagged({ … }).");
  return literal(`const ENGLISH = ${(root as import("typescript").Expression).getText(source)};`, "ENGLISH");
}

/** The words of a language file's code (a pushed version's, read from where it was saved): empty when it holds none. */
export async function parseLanguage(code: string, language: LanguageId): Promise<Record<string, unknown>> {
  const value = await literal(code, constFor(language)).catch(() => null);
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** A language's file as words; empty when the prototype has none yet. */
export async function readLanguage(folder: string, language: LanguageId): Promise<Record<string, unknown>> {
  const code = await readFile(fileFor(folder, language), "utf8").catch(() => null);
  if (code === null) return {};
  const value = await literal(code, constFor(language));
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {};
}

/** The pieces of a line's place (`faq.items[1].q`): names and list numbers. */
const steps = (path: string) => [...path.matchAll(/([^.[\]]+)|\[(\d+)\]/g)].map((match) => (match[2] !== undefined ? Number(match[2]) : match[1]));

/** A line's key (`faq.items.0.question`) as its place in a tree (`faq.items[0].question`): a list's numbers are list places. */
export const placeOfKey = (key: string) => key.replace(/\.(\d+)(?=\.|$)/g, "[$1]");

export function getAt(tree: unknown, path: string): string | undefined {
  let node: unknown = tree;
  for (const step of steps(path)) {
    if (node === null || typeof node !== "object") return undefined;
    node = (node as Record<string | number, unknown>)[step];
  }
  return typeof node === "string" ? node : undefined;
}

/** Puts words at a place in the tree, making the objects and lists on the way. */
export function setAt(tree: Record<string, unknown>, path: string, text: string) {
  const parts = steps(path);
  let node = tree as Record<string | number, unknown>;
  parts.forEach((step, index) => {
    if (index === parts.length - 1) node[step] = text;
    else {
      node[step] ??= typeof parts[index + 1] === "number" ? [] : {};
      node = node[step] as Record<string | number, unknown>;
    }
  });
}

const plainKey = /^[A-Za-z_$][\w$]*$/;

/** The tree as code, in the English file's order (what English lacks, after), with `undefined` where a list has no words for a place. */
function print(tree: unknown, english: unknown, depth: number): string {
  const pad = "  ".repeat(depth + 1);
  const close = "  ".repeat(depth);
  if (typeof tree === "string") return JSON.stringify(tree);
  if (Array.isArray(tree)) {
    const items = Array.from(tree, (item, index) => print(item, Array.isArray(english) ? english[index] : undefined, depth + 1));
    return items.length ? `[\n${items.map((item) => `${pad}${item}`).join(",\n")}\n${close}]` : "[]";
  }
  if (tree && typeof tree === "object") {
    const own = tree as Record<string, unknown>;
    const order = english && typeof english === "object" && !Array.isArray(english) ? Object.keys(english) : [];
    const keys = [...order.filter((key) => key in own), ...Object.keys(own).filter((key) => !order.includes(key))];
    const lines = keys.filter((key) => own[key] !== undefined).map((key) => `${pad}${plainKey.test(key) ? key : JSON.stringify(key)}: ${print(own[key], (english as Record<string, unknown> | undefined)?.[key], depth + 1)}`);
    return lines.length ? `{\n${lines.join(",\n")}\n${close}}` : "{}";
  }
  return "undefined";
}

/** The file as it would be written for this tree. */
export function printLanguage(language: LanguageId, tree: Record<string, unknown>, english: unknown) {
  return `// The lines of copy.ts in ${language.toUpperCase()}, under the same keys (a list in the same order). A line left out is shown in English.\nexport const ${constFor(language)}: Record<string, unknown> = ${print(tree, english, 0)};\n`;
}

export const languageFilePath = (language: LanguageId) => join("src", "lib", `copy.${language}.ts`);
export { fileFor as languageFile };
