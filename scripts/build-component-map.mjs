// Builds the component map: for each Storyblok component, its fields (from Storyblok), the code component that draws it and the fields that component's
// blok type declares (read from every-website's source), and the plain props of the templates' ports. Read-only everywhere. Run:
//   node scripts/build-component-map.mjs [--out <file>]
import { readFileSync, writeFileSync, existsSync, readdirSync, statSync } from "node:fs";
import { join, dirname } from "node:path";
import ts from "typescript";
import { buildSnapshot } from "../src/lib/storyblok.ts";

const WEBSITE = "/Users/luke/Claude/every-website-main/src";
const CONVENTIONS = "/Users/luke/Claude/team-conventions";
const flag = (name) => (process.argv.includes(`--${name}`) ? process.argv[process.argv.indexOf(`--${name}`) + 1] : null);
const out = flag("out");

const token = readFileSync(new URL("../.env.local", import.meta.url), "utf8").match(/^STORYBLOK_TOKEN=(.*)$/m)?.[1]?.trim();
const res = await fetch("https://mapi.storyblok.com/v1/spaces/291086118523370/components", { headers: { Authorization: token } });
if (!res.ok) throw new Error(`Storyblok said ${res.status}`);
const { components } = await res.json();
const schemas = Object.fromEntries(components.map((c) => [c.name, c.schema]));
const snapshot = buildSnapshot(schemas, null, "now");

const parse = (file) => ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true, file.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
const tryFiles = (base) => [`${base}.tsx`, `${base}.ts`, join(base, "index.tsx"), join(base, "index.ts")].find((p) => existsSync(p) && statSync(p).isFile());

// 1. The registry: Storyblok component name -> the code component.
const registryFile = join(WEBSITE, "lib/storyblok/components.ts");
const reg = parse(registryFile);
const imports = new Map(); // local name -> { imported, from }
for (const st of reg.statements) {
  if (ts.isImportDeclaration(st) && st.importClause?.namedBindings && ts.isNamedImports(st.importClause.namedBindings)) {
    for (const el of st.importClause.namedBindings.elements) imports.set(el.name.text, { imported: (el.propertyName ?? el.name).text, from: st.moduleSpecifier.text });
  }
}
const registry = new Map(); // storyblok name -> local identifier
const visit = (node) => {
  if (ts.isObjectLiteralExpression(node) && node.properties.length > 40) {
    for (const p of node.properties) {
      const key = p.name && (ts.isIdentifier(p.name) || ts.isStringLiteral(p.name)) ? p.name.text : null;
      const value = ts.isShorthandPropertyAssignment(p) ? p.name.text : ts.isPropertyAssignment(p) && ts.isIdentifier(p.initializer) ? p.initializer.text : null;
      if (key && value) registry.set(key, value);
    }
  }
  ts.forEachChild(node, visit);
};
visit(reg);

// 2. A code component's blok type: the members it declares, and those of the list types it names.
const membersOf = (node, sf, aliases, depth = 0) => {
  if (!node) return [];
  if (ts.isParenthesizedTypeNode(node)) return membersOf(node.type, sf, aliases, depth);
  if (ts.isIntersectionTypeNode(node) || ts.isUnionTypeNode(node)) return node.types.flatMap((t) => membersOf(t, sf, aliases, depth));
  if (ts.isTypeLiteralNode(node)) {
    return node.members.filter(ts.isPropertySignature).map((m) => {
      const name = m.name.getText(sf).replace(/["']/g, "");
      const typeText = m.type ? m.type.getText(sf).replace(/\s+/g, " ").slice(0, 80) : "";
      const entry = { name, optional: !!m.questionToken, type: typeText };
      // A list of blocks named by a local type: one level down.
      const ref = m.type && (ts.isArrayTypeNode(m.type) ? m.type.elementType : null);
      if (ref && ts.isTypeReferenceNode(ref) && depth < 1 && aliases.has(ref.typeName.getText(sf))) entry.items = membersOf(aliases.get(ref.typeName.getText(sf)), sf, aliases, depth + 1).filter((x) => !["component", "_uid", "_editable"].includes(x.name));
      return entry;
    });
  }
  if (ts.isTypeReferenceNode(node) && aliases.has(node.typeName.getText(sf))) return membersOf(aliases.get(node.typeName.getText(sf)), sf, aliases, depth);
  return [];
};
const aliasesOf = (sf) => {
  const map = new Map();
  for (const st of sf.statements) {
    if (ts.isTypeAliasDeclaration(st)) map.set(st.name.text, st.type);
    if (ts.isInterfaceDeclaration(st)) map.set(st.name.text, ts.factory.createTypeLiteralNode(st.members));
  }
  return map;
};
const bodyOf = (sf, name) => {
  for (const st of sf.statements) {
    if (ts.isFunctionDeclaration(st) && st.name?.text === name) return st.parameters[0];
    if (ts.isVariableStatement(st)) for (const d of st.declarationList.declarations) if (d.name.getText(sf) === name && d.initializer && (ts.isArrowFunction(d.initializer) || ts.isFunctionExpression(d.initializer))) return d.initializer.parameters[0];
  }
  return null;
};
/** The type a component's first parameter has, resolved through `Props` and the like. */
const paramType = (sf, name, aliases) => {
  const param = bodyOf(sf, name);
  if (!param) return null;
  let type = param.type;
  if (type && ts.isTypeReferenceNode(type) && aliases.has(type.typeName.getText(sf))) type = aliases.get(type.typeName.getText(sf));
  return type ?? null;
};
const IGNORE = new Set(["component", "_uid", "_editable"]);

function codeSide(local) {
  const imp = imports.get(local);
  if (!imp) return { problem: "not imported in the registry" };
  const base = imp.from.startsWith("@/") ? join(WEBSITE, imp.from.slice(2)) : null;
  if (!base) return { problem: `package import ${imp.from}` };
  let file = tryFiles(base);
  if (!file) return { problem: `no file for ${imp.from}` };
  // A barrel file (`index.ts`) only re-exports: follow it to the file that holds the component.
  if (/index\.tsx?$/.test(file)) {
    const barrel = parse(file);
    for (const st of barrel.statements) {
      if (ts.isExportDeclaration(st) && st.moduleSpecifier && st.exportClause && ts.isNamedExports(st.exportClause) && st.exportClause.elements.some((el) => el.name.text === imp.imported)) {
        const next = tryFiles(join(dirname(file), st.moduleSpecifier.text));
        if (next) file = next;
      }
    }
  }
  const sf = parse(file);
  const aliases = aliasesOf(sf);
  const type = paramType(sf, imp.imported, aliases);
  if (!type) return { file: file.replace(WEBSITE, "src"), export: imp.imported, problem: "props not typed here" };
  const members = membersOf(type, sf, aliases);
  const blok = members.find((m) => m.name === "blok");
  // A `blok: {...}` member, or (no blok member) the props are the fields.
  let fields;
  if (blok) {
    const prop = (type.members ?? []).find?.((m) => m.name?.getText(sf) === "blok");
    fields = membersOf(prop?.type ?? type, sf, aliases);
  } else fields = members;
  return { file: file.replace(WEBSITE, "src"), export: imp.imported, fields: fields.filter((m) => !IGNORE.has(m.name) && m.name !== "blok") };
}

// 3. The templates' ports: plain props, by component name (the file's export).
const portFiles = [];
const walk = (dir) => {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (e.name === "node_modules" || e.name.startsWith(".")) continue;
    const p = join(dir, e.name);
    if (e.isDirectory()) walk(p);
    else if (/\.tsx$/.test(e.name) && /components\//.test(p)) portFiles.push(p);
  }
};
walk(join(CONVENTIONS, "starter")); walk(join(CONVENTIONS, "templates"));
const ports = new Map(); // export name -> [{ file, props }]
for (const file of portFiles) {
  const sf = parse(file);
  const aliases = aliasesOf(sf);
  for (const st of sf.statements) {
    const exported = ts.canHaveModifiers(st) && ts.getModifiers(st)?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
    const name = ts.isFunctionDeclaration(st) ? st.name?.text : ts.isVariableStatement(st) ? st.declarationList.declarations[0]?.name.getText(sf) : null;
    if (!exported || !name || !/^[A-Z]/.test(name)) continue;
    const type = paramType(sf, name, aliases);
    if (!type) continue;
    const props = membersOf(type, sf, aliases).filter((m) => m.name !== "blok");
    if (!props.length) continue;
    ports.set(name, [...(ports.get(name) ?? []), { file: file.replace(CONVENTIONS + "/", ""), props }]);
  }
}

const camel = (s) => s.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const snake = (s) => s.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

// 4. Pair them up.
const rows = [];
for (const [sbName, local] of registry) {
  const imp = imports.get(local);
  const schema = schemas[sbName];
  const code = codeSide(local);
  const textFields = Object.entries(snapshot.components[sbName] ?? {}).map(([field, v]) => ({ field, type: v.type, translatable: v.translatable, flag: v.flag }));
  const declared = new Set((code.fields ?? []).map((f) => f.name));
  const portList = ports.get(imp?.imported) ?? [];
  const portProps = new Set(portList.flatMap((p) => p.props.map((x) => x.name)));
  const portPairs = textFields.filter((f) => portProps.has(f.field) || portProps.has(camel(f.field))).map((f) => f.field);
  rows.push({
    component: sbName,
    inStoryblok: !!schema,
    code: code.file ? { file: code.file, export: code.export } : null,
    codeProblem: code.problem ?? null,
    copyFields: textFields.filter((f) => f.flag !== "skip").map((f) => f.field),
    copyFieldsTheCodeDoesNotDeclare: code.fields ? textFields.filter((f) => f.flag !== "skip" && !declared.has(f.field)).map((f) => f.field) : null,
    codeFieldsNotInStoryblok: code.fields && schema ? code.fields.filter((f) => !(f.name in schema) && !f.name.endsWith("__i18n")).map((f) => f.name) : null,
    ports: portList.map((p) => ({ file: p.file, props: p.props.map((x) => x.name) })),
    copyFieldsPairedToAPort: portList.length ? portPairs : null,
    copyFieldsNoPortProp: portList.length ? textFields.filter((f) => f.flag !== "skip" && !portPairs.includes(f.field)).map((f) => f.field) : null,
  });
}
const withText = rows.filter((r) => r.copyFields.length);
const stat = {
  registryEntries: registry.size,
  inStoryblok: rows.filter((r) => r.inStoryblok).length,
  withCopyFields: withText.length,
  codeResolved: withText.filter((r) => r.code).length,
  codeTypesRead: withText.filter((r) => r.copyFieldsTheCodeDoesNotDeclare !== null).length,
  codeFullyDeclaresItsCopyFields: withText.filter((r) => r.copyFieldsTheCodeDoesNotDeclare !== null && !r.copyFieldsTheCodeDoesNotDeclare.length).length,
  withATemplatePort: withText.filter((r) => r.ports.length).length,
  portPairsEveryCopyField: withText.filter((r) => r.ports.length && !r.copyFieldsNoPortProp?.length).length,
};
console.log(JSON.stringify(stat, null, 1));
if (out) writeFileSync(out, JSON.stringify({ stat, rows }, null, 2));

// Names a template's port goes by that differ from the website's own.
const ALIASES = { GlobalSubscribeSectionV2: "global_subscribe_section", ExpertReviewsCarouselV2: "global_reviews_carousel" };
// 5. The map to keep: for each component with copy, where its code is and which prop (in each port) carries each field.
const mapFile = flag("map");
if (mapFile) {
  const components = {};
  for (const r of withText) {
    const portProps = r.ports[0] ? new Set(r.ports[0].props) : new Set();
    const propFor = {};
    for (const field of r.copyFields) if (portProps.has(field)) propFor[field] = field; else if (portProps.has(camel(field))) propFor[field] = camel(field);
    const local = registry.get(r.component);
    components[r.component] = {
      code: r.code?.file ?? null,
      // Every name the component goes by in a page: the website's export, the registry's name, and a port's own.
      exports: [...new Set([r.code?.export, local, imports.get(local)?.imported, ...Object.entries(ALIASES).filter(([, v]) => v === r.component).map(([k]) => k)].filter(Boolean))],
      copyFields: r.copyFields,
      ...(r.ports.length ? { ports: [...new Set(r.ports.map((p) => p.file))], propFor } : {}),
      ...(r.copyFieldsTheCodeDoesNotDeclare?.length ? { notDeclaredInCode: r.copyFieldsTheCodeDoesNotDeclare } : {}),
      ...(r.ports.length && r.copyFieldsNoPortProp?.length ? { noPortProp: r.copyFieldsNoPortProp } : {}),
    };
  }
  writeFileSync(mapFile, `${JSON.stringify({ generatedBy: "Studio/scripts/build-component-map.mjs", generatedAt: new Date().toISOString().slice(0, 10), components }, null, 2)}\n`);
  console.log(`wrote ${mapFile} (${Object.keys(components).length} components)`);
}

// 6. Each template's blocks: the registered components its page uses, in the order the page has them (a component the page uses twice is listed twice).
const byExport = new Map();
for (const [sbName, local] of registry) {
  if (!byExport.has(local)) byExport.set(local, sbName);
  const imp = imports.get(local);
  if (imp && !byExport.has(imp.imported)) byExport.set(imp.imported, sbName);
}
for (const [alias, sbName] of Object.entries(ALIASES)) if (!byExport.has(alias)) byExport.set(alias, sbName);
const templatesDir = join(CONVENTIONS, "templates");
const report = {};
const templateTags = new Set();
for (const name of readdirSync(templatesDir)) {
  const page = join(templatesDir, name, "src/app/page.tsx");
  if (!existsSync(page)) continue;
  const sf = parse(page);
  const tags = [];
  const find = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) tags.push(node.tagName.getText(sf));
    ts.forEachChild(node, find);
  };
  find(sf);
  tags.filter((t) => /^[A-Z]/.test(t)).forEach((t) => templateTags.add(t));
  const blocks = tags.filter((t) => byExport.has(t)).map((t) => byExport.get(t));
  report[name] = blocks;
  if (process.argv.includes("--write-templates")) {
    const file = join(templatesDir, name, "template.json");
    const current = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
    writeFileSync(file, `${JSON.stringify({ ...current, blocks }, null, 2)}\n`);
  }
}
// The components the templates' pages use: a capitalised tag a prototype's page has that none of these (and no mapped component) is, is something new.
if (mapFile) {
  const kept = JSON.parse(readFileSync(mapFile, "utf8"));
  writeFileSync(mapFile, `${JSON.stringify({ ...kept, templateTags: [...templateTags].sort() }, null, 2)}\n`);
}
console.log(JSON.stringify(report, null, 1));
