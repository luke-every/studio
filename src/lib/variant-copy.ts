import { mkdir, readFile, readdir, rename, rm, stat, writeFile } from "node:fs/promises";
import { dirname, join, posix } from "node:path";

import ts from "typescript";

/**
 * A new variant of a prototype's main frame, made as Claude makes one (see "Studio controls" in the team conventions): the page and the components of its own that it
 * draws are copied into `src/variants/<id>/`, its words (in every language) into a group of their own in `copy.ts`, and the `frame` control gets an option for it, so the
 * studio lays it out as a screen of its own and what is edited there is written into the copy. The original is not touched, except that `page.tsx` gains a small
 * dispatch at its foot (a block between two marker lines) that draws the copy the control asks for.
 *
 * Everything is worked out first and written last, all together; if a write fails the ones made are put back. A prototype this can't do is refused with a sentence that
 * says why, and nothing is written.
 */
export type Made = { id: string; label: string; key: string; files: string[] };

const START = "// studio:variants:start";
const END = "// studio:variants:end";
export const CONTROL = "frame";
const CODE = [".tsx", ".ts", ".jsx", ".js"];

const fail = (message: string): never => {
  throw new Error(message);
};
const kindOf = (file: string) => (file.endsWith(".tsx") ? ts.ScriptKind.TSX : file.endsWith(".jsx") ? ts.ScriptKind.JSX : file.endsWith(".ts") ? ts.ScriptKind.TS : ts.ScriptKind.JS);
const isCode = (file: string) => CODE.some((one) => file.endsWith(one));
const parse = (source: string, file: string) => ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, kindOf(file));
const camel = (id: string) => id.replace(/-(\w)/g, (_, one: string) => one.toUpperCase());
const pascal = (id: string) => id.replace(/(^|-)(\w)/g, (_, __, one: string) => one.toUpperCase());

type Edit = { start: number; end: number; text: string };
const apply = (source: string, edits: Edit[]) => [...edits].sort((a, b) => b.start - a.start).reduce((text, one) => text.slice(0, one.start) + one.text + text.slice(one.end), source);

/** The page as it was before the studio added its dispatch: the block taken off and the original function exported again. */
export function pristine(source: string): { source: string; name: string } {
  const at = source.indexOf(START);
  if (at >= 0) {
    const name = /^\/\/ studio:original (\w+)$/m.exec(source)?.[1] ?? fail("The page's dispatch has been changed by hand. Ask Claude to put the page back as it was.");
    const back = `${source.slice(0, at).trimEnd()}\n`.replace(new RegExp(`^function ${name}\\b`, "m"), `export default function ${name}`);
    return { source: back, name };
  }
  const sf = parse(source, "page.tsx");
  const first = sf.statements[0];
  if (!first || !ts.isExpressionStatement(first) || !ts.isStringLiteral(first.expression) || first.expression.text !== "use client") {
    fail("This page runs on the server, and the control that picks a variant needs a page that runs in the browser. Ask Claude to make it a client page first.");
  }
  const found = sf.statements.find((one): one is ts.FunctionDeclaration => ts.isFunctionDeclaration(one) && !!one.modifiers?.some((m) => m.kind === ts.SyntaxKind.DefaultKeyword) && !!one.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword));
  if (!found?.name) fail("This page doesn't export one named function as its default, which is what a variant is made from. Ask Claude to write it that way first.");
  if (found!.modifiers?.some((m) => m.kind === ts.SyntaxKind.AsyncKeyword)) fail("This page is an async function, which runs on the server. Ask Claude to make it a client page first.");
  return { source, name: found!.name!.text };
}

const dispatch = (original: string, pages: { id: string; name: string }[]) =>
  [
    START,
    `// studio:original ${original}`,
    "// The page the Variant control asks for: the studio adds a line here for each variant it makes.",
    'import type { ComponentType as StudioPage } from "react";',
    'import { useControl as useStudioControl } from "@/lib/studio-controls";',
    ...pages.map((one) => `import ${one.name} from "@/variants/${one.id}/page";`),
    "",
    `const STUDIO_VARIANT_PAGES = new Map<string, StudioPage>([${pages.map((one) => `["${one.id}", ${one.name}]`).join(", ")}]);`,
    "",
    "export default function StudioVariantPage() {",
    `  const Page = STUDIO_VARIANT_PAGES.get(useStudioControl("${CONTROL}"));`,
    `  return Page ? <Page /> : <${original} />;`,
    "}",
    END,
  ].join("\n");

/** The pages the block lists now. */
const pagesIn = (source: string) => [...source.matchAll(/^import (\w+) from "@\/variants\/([\w-]+)\/page";$/gm)].map((one) => ({ id: one[2], name: one[1] }));

async function resolve(folder: string, from: string, spec: string): Promise<string | null> {
  const base = spec.startsWith("@/") ? `src/${spec.slice(2)}` : spec.startsWith(".") ? posix.normalize(posix.join(posix.dirname(from), spec)) : null;
  if (!base) return null;
  for (const one of [base, ...CODE.map((ext) => base + ext), ...CODE.map((ext) => `${base}/index${ext}`)]) {
    if ((await stat(join(folder, one)).catch(() => null))?.isFile()) return one;
  }
  return null;
}

/** Where each module specifier of a file is written. */
function specifiersOf(source: string, file: string) {
  const sf = parse(source, file);
  const found: { start: number; end: number; spec: string }[] = [];
  const note = (literal: ts.StringLiteral) => found.push({ start: literal.getStart(sf) + 1, end: literal.end - 1, spec: literal.text });
  const visit = (node: ts.Node) => {
    if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) note(node.moduleSpecifier);
    else if (ts.isCallExpression(node) && (node.expression.kind === ts.SyntaxKind.ImportKeyword || (ts.isIdentifier(node.expression) && node.expression.text === "require")) && node.arguments[0] && ts.isStringLiteral(node.arguments[0])) note(node.arguments[0]);
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return found;
}

/** Every read of the copy file in a source: `COPY.group…`. Anything else done with it (passed on whole, destructured) can't be moved, so it is refused. */
function copyReads(source: string, file: string) {
  const sf = parse(source, file);
  let local: string | null = null;
  for (const one of sf.statements) {
    if (!ts.isImportDeclaration(one) || !ts.isStringLiteral(one.moduleSpecifier) || !/(^|\/)lib\/copy$/.test(one.moduleSpecifier.text)) continue;
    const named = one.importClause?.namedBindings;
    if (named && ts.isNamedImports(named)) for (const item of named.elements) if ((item.propertyName ?? item.name).text === "COPY") local = item.name.text;
  }
  const reads: { name: ts.Identifier; local: ts.Identifier }[] = [];
  if (!local) return { reads, sf };
  const visit = (node: ts.Node) => {
    if (ts.isIdentifier(node) && node.text === local && !ts.isImportSpecifier(node.parent)) {
      if (ts.isPropertyAccessExpression(node.parent) && node.parent.expression === node && ts.isIdentifier(node.parent.name)) reads.push({ name: node.parent.name, local: node });
      else fail(`${file} uses all of the page's words at once (${local}), so they can't be copied one group at a time. Ask Claude to read them group by group first.`);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return { reads, sf };
}

/** A copy file with a group added, a copy of `from` (each of those keys, put inside it, or when `rename` is set the one group of that name, renamed). Null when it has none of them. */
export function withGroup(source: string, file: string, key: string, from: { keys: string[] } | { rename: string }): string | null {
  const sf = parse(source, file);
  let literal: ts.ObjectLiteralExpression | null = null;
  for (const one of sf.statements) {
    if (!ts.isVariableStatement(one)) continue;
    for (const declaration of one.declarationList.declarations) {
      let value = declaration.initializer;
      while (value && (ts.isCallExpression(value) || ts.isParenthesizedExpression(value) || ts.isAsExpression(value))) value = ts.isCallExpression(value) ? value.arguments[0] : value.expression;
      if (!literal && value && ts.isObjectLiteralExpression(value)) literal = value;
    }
  }
  if (!literal) return null;
  const named = (property: ts.ObjectLiteralElementLike) => (ts.isPropertyAssignment(property) && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? property.name.text : null);
  const properties = literal.properties;
  if (properties.some((one) => named(one) === key)) fail(`${file} already has a group called ${key}.`);
  let body: string;
  if ("rename" in from) {
    const one = properties.find((item) => named(item) === from.rename) as ts.PropertyAssignment | undefined;
    if (!one) return null;
    body = `\n  ${key}: ${source.slice(one.initializer.getStart(sf), one.initializer.end)},`;
  } else {
    const wanted = properties.filter((item) => from.keys.includes(named(item) ?? "")) as ts.PropertyAssignment[];
    if (!wanted.length) return null;
    const inside = wanted.map((one) => source.slice(one.getFullStart(), one.end).replace(/\n(?=[^\n])/g, "\n  ")).join(",");
    body = `\n  ${key}: {${inside},\n  },`;
  }
  const images = properties.find((item) => named(item) === "images");
  if (images) return `${source.slice(0, images.getFullStart())}${body}${source.slice(images.getFullStart())}`;
  const last = properties[properties.length - 1];
  if (!last) return null;
  const trailing = properties.hasTrailingComma ? source.indexOf(",", last.end) + 1 : last.end;
  return `${source.slice(0, trailing)}${properties.hasTrailingComma ? "" : ","}${body.replace(/,$/, properties.hasTrailingComma ? "," : "")}${source.slice(trailing)}`;
}

type Plan = Map<string, string | Buffer>;

/**
 * Makes a variant from the main frame (`from` is "original") or from another variant. `production` is the website's own folder: a component the prototype has that is
 * the same as the website's is shared, not copied. Throws a sentence for what can't be done.
 */
export async function makeVariant(folder: string, production: string, from = "original", wantedLabel?: string): Promise<Made> {
  const read = (file: string) => readFile(join(folder, file), "utf8");
  const text = async (file: string) => (await read(file).catch(() => null)) ?? fail(`${file} isn't there.`);
  if (!(await stat(join(folder, "src/lib/studio-controls.ts")).catch(() => null))) fail("This prototype has no studio controls yet, which a variant is picked with. Ask Claude to add them first.");

  // The control, and the number this one is.
  const studioPath = "public/studio.json";
  const studio = JSON.parse((await read(studioPath).catch(() => null)) ?? "{}") as { controls?: Record<string, unknown>[] };
  const controls = studio.controls ?? [];
  const control = controls.find((one) => one.id === CONTROL) as { options?: { value: string; label: string }[] } | undefined;
  const taken = new Set([...(control?.options ?? []).map((one) => one.value), ...(await readdir(join(folder, "src/variants")).catch(() => []))]);
  if (from !== "original" && !taken.has(from)) fail(`There is no variant called ${from}.`);
  let number = 2;
  while (taken.has(`variant-${number}`)) number++;
  const id = `variant-${number}`;
  const label = wantedLabel?.trim() || `Variant ${number}`;
  const key = camel(id);

  // The page it is made from, and which files are its own to copy.
  const pagePath = "src/app/page.tsx";
  const page = pristine(await text(pagePath));
  const entry = from === "original" ? pagePath : `src/variants/${from}/page.tsx`;
  const entrySource = from === "original" ? page.source : await text(entry);
  const differs = async (file: string) => {
    const theirs = await readFile(join(production, file)).catch(() => null);
    return !theirs || !theirs.equals(await readFile(join(folder, file)));
  };
  // A prototype's words reach its page through its components, or through a module of its lib that reads them (a sample's `HERO = { headline: COPY.hero.headline }`): both are
  // the page's own, so editing a word in the variant never reaches the original.
  const readsWords = async (file: string) => isCode(file) && /^src\/lib\//.test(file) && !/^src\/lib\/copy(\.[a-z]{2})?\.ts$/.test(file) && /["']@\/lib\/copy["']/.test((await read(file).catch(() => "")) ?? "");
  const own = async (file: string) => (from === "original" ? (file.startsWith("src/components/") && (await differs(file))) || (await readsWords(file)) : file.startsWith(`src/variants/${from}/`));
  const dest = (file: string) => (file === pagePath ? `src/variants/${id}/page.tsx` : from === "original" ? `src/variants/${id}/${file.slice("src/".length)}` : file.replace(`src/variants/${from}/`, `src/variants/${id}/`));

  const sources = new Map<string, string>([[entry, entrySource]]);
  const queue = [entry];
  const assets: string[] = [];
  while (queue.length) {
    const file = queue.shift()!;
    if (!isCode(file)) continue;
    for (const one of specifiersOf(sources.get(file)!, file)) {
      const target = await resolve(folder, file, one.spec);
      if (!target || sources.has(target) || assets.includes(target) || !(await own(target))) continue;
      if (isCode(target)) {
        sources.set(target, await text(target));
        queue.push(target);
      } else assets.push(target);
    }
  }
  const copied = new Set([...sources.keys(), ...assets]);
  if (sources.size > 80) fail(`This page draws ${sources.size} components of its own, which is more than a variant should copy. Ask Claude to make this one.`);

  // The words: which groups of the copy file the copied files read.
  const reads = new Map<string, ReturnType<typeof copyReads>>();
  const used = new Set<string>();
  const sourceKey = from === "original" ? null : camel(from);
  for (const [file, source] of sources) {
    const found = copyReads(source, file);
    reads.set(file, found);
    for (const one of found.reads) used.add(one.name.text);
  }

  const plan: Plan = new Map();
  for (const [file, source] of sources) {
    const edits: Edit[] = [];
    for (const one of specifiersOf(source, file)) {
      const target = await resolve(folder, file, one.spec);
      if (!target || !target.startsWith("src/")) continue;
      const at = copied.has(target) ? dest(target) : target;
      if (!copied.has(target) && !one.spec.startsWith(".")) continue;
      const withExt = CODE.some((ext) => one.spec.endsWith(ext));
      const bare = withExt ? at : at.replace(/\/index\.(tsx|ts|jsx|js)$/, "").replace(/\.(tsx|ts|jsx|js)$/, "");
      edits.push({ start: one.start, end: one.end, text: `@/${bare.slice("src/".length)}` });
    }
    for (const one of reads.get(file)?.reads ?? []) {
      if (sourceKey === null) edits.push({ start: one.local.end, end: one.local.end, text: `.${key}` });
      else if (one.name.text === sourceKey) edits.push({ start: one.name.getStart(), end: one.name.end, text: key });
    }
    plan.set(dest(file), apply(source, edits));
  }
  for (const file of assets) plan.set(dest(file), await readFile(join(folder, file)));

  // The words, in English and in every language file the prototype has.
  if (used.size) {
    const copyFile = "src/lib/copy.ts";
    const names = (await readdir(join(folder, "src/lib")).catch(() => [])).filter((one) => /^copy(\.[a-z]{2})?\.ts$/.test(one));
    for (const name of names) {
      const file = `src/lib/${name}`;
      const source = await text(file);
      const done = withGroup(source, file, key, sourceKey === null ? { keys: [...used] } : { rename: sourceKey });
      if (done !== null) plan.set(file, done);
      else if (file === copyFile) fail("The words of this page aren't in a copy.ts this can add to. Ask Claude to put them there first.");
    }
  }

  // The page's dispatch, and the control's option.
  const pages = [...pagesIn(await text(pagePath)), { id, name: `${pascal(id)}Page` }];
  const original = page.source.replace(new RegExp(`^export default function ${page.name}\\b`, "m"), `function ${page.name}`);
  plan.set(pagePath, `${original.trimEnd()}\n\n${dispatch(page.name, pages)}\n`);
  const option = { value: id, label };
  if (control) control.options = [...(control.options ?? []), option];
  // First, because the studio lays out the first control that picks between variants.
  else controls.unshift({ id: CONTROL, label: "Variant", type: "choice", default: "original", variants: true, options: [{ value: "original", label: "Original" }, option] });
  plan.set(studioPath, `${JSON.stringify({ ...studio, controls }, null, 2)}\n`);

  // Written together: what was there is kept, so a failure puts it all back.
  const before = new Map<string, Buffer | null>();
  const done: string[] = [];
  try {
    for (const [file, content] of plan) {
      const path = join(folder, file);
      before.set(file, await readFile(path).catch(() => null));
      await mkdir(dirname(path), { recursive: true });
      await writeFile(`${path}.tmp`, content);
      await rename(`${path}.tmp`, path);
      done.push(file);
    }
  } catch (error) {
    for (const file of done) {
      const was = before.get(file);
      if (was) await writeFile(join(folder, file), was).catch(() => {});
      else await rm(join(folder, file), { force: true }).catch(() => {});
    }
    await rm(join(folder, "src/variants", id), { recursive: true, force: true }).catch(() => {});
    throw new Error(`Nothing was changed: ${error instanceof Error ? error.message : "a file couldn't be written"}.`);
  }
  return { id, label, key, files: [...plan.keys()] };
}

/** The name a variant is shown by (its layer's, and the control's option): the label only, so its files and address stay where they are. */
export async function renameVariant(folder: string, id: string, label: string) {
  const name = label.trim().slice(0, 60);
  if (!name) fail("A variant needs a name.");
  const path = join(folder, "public/studio.json");
  const studio = JSON.parse((await readFile(path, "utf8").catch(() => null)) ?? "{}") as { controls?: { id: string; options?: { value: string; label: string }[] }[] };
  const option = studio.controls?.find((one) => one.id === CONTROL)?.options?.find((one) => one.value === id);
  if (!option) fail(`There is no variant called ${id}.`);
  option!.label = name;
  await writeFile(`${path}.tmp`, `${JSON.stringify(studio, null, 2)}\n`);
  await rename(`${path}.tmp`, path);
  return { id, label: name };
}
