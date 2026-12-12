import "server-only";

import { readFile } from "node:fs/promises";
import { join } from "node:path";

/**
 * The lines of a prototype's `copy.ts` that a component reads, by the key it reads them with (`product_hero_v2.cta[0].title`): the English, and the same line in each other
 * language that has it (`copy.de.ts`, `copy.nl.ts`, `copy.fr.ts`). Read from the files' syntax, nothing run; a key that is not written out in full, or leads to something that is not words, has no text.
 */
export type CopyLine = { key: string; text?: string; /** The same line in the other languages that have it, by language code. */ languages?: Record<string, string> };

type Ts = typeof import("typescript");
type Node = import("typescript").Node;
type ObjectLiteral = import("typescript").ObjectLiteralExpression;

async function compiler(): Promise<Ts> {
  const mod = await import("typescript");
  return (mod as unknown as { default?: Ts }).default ?? mod;
}

/** The object a file's copy is written as: the first top-level constant that is an object, or is one handed to a call (`tagged({ … })`), under any `as` or `satisfies`. */
function rootOf(ts: Ts, text: string): ObjectLiteral | null {
  const file = ts.createSourceFile("copy.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TS);
  const unwrap = (node: Node | undefined): ObjectLiteral | null => {
    if (!node) return null;
    if (ts.isObjectLiteralExpression(node)) return node;
    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isSatisfiesExpression(node)) return unwrap(node.expression);
    if (ts.isCallExpression(node)) return unwrap(node.arguments[0]);
    return null;
  };
  for (const statement of file.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const declaration of statement.declarationList.declarations) {
      const root = unwrap(declaration.initializer);
      if (root) return root;
    }
  }
  return null;
}

/** `a.b[0].c` as the steps to take: names, and positions in a list. */
const stepsOf = (key: string) => [...key.matchAll(/\.?([A-Za-z_$][\w$-]*)|\[(\d+)\]/g)].map((match) => (match[1] !== undefined ? match[1] : Number(match[2])));

function textAt(ts: Ts, root: ObjectLiteral, key: string): string | undefined {
  let at: Node | undefined = root;
  for (const step of stepsOf(key)) {
    if (!at) return undefined;
    if (typeof step === "number") at = ts.isArrayLiteralExpression(at) ? at.elements[step] : undefined;
    else if (ts.isObjectLiteralExpression(at)) {
      const property: import("typescript").ObjectLiteralElementLike | undefined = at.properties.find((one) => ts.isPropertyAssignment(one) && (ts.isIdentifier(one.name) || ts.isStringLiteralLike(one.name)) && one.name.text === step);
      at = property && ts.isPropertyAssignment(property) ? property.initializer : undefined;
    } else at = undefined;
  }
  return at && ts.isStringLiteralLike(at) ? at.text : undefined;
}

export async function copyLines(folder: string, keys: string[]): Promise<CopyLine[]> {
  if (!keys.length) return [];
  const ts = await compiler();
  const read = async (name: string) => {
    const text = await readFile(join(folder, "src", "lib", name), "utf8").catch(() => "");
    return text ? rootOf(ts, text) : null;
  };
  const english = await read("copy.ts");
  const others = await Promise.all((["de", "nl", "fr"] as const).map(async (code) => [code, await read(`copy.${code}.ts`)] as const));
  return keys.map((key) => {
    const text = english ? textAt(ts, english, key) : undefined;
    const languages = Object.fromEntries(others.flatMap(([code, root]) => {
      const line = root ? textAt(ts, root, key) : undefined;
      return line ? [[code, line] as const] : [];
    }));
    return { key, ...(text ? { text } : {}), ...(Object.keys(languages).length ? { languages } : {}) };
  });
}
