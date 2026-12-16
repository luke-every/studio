import { dirname, join } from "node:path";

/**
 * Dummy content for what a component is given, made from its types, so it can be drawn on its own: an object has its fields filled, a list has two items, text is its field's name.
 * Read with the TypeScript compiler the way the project itself is (its tsconfig, so `@/` and the types other files give resolve), and without running anything.
 *
 * Only for what a component takes that is more than a word, a number or an option (`PropSpec`'s `other`): those it is drawn with by the stage, and an object it needs and does not get is
 * what makes it throw on `sheet.title`. A function is left out of a component's own props (it is only called when something is pressed), and is `{ "$fn": true }` inside an object.
 */
type TS = typeof import("typescript");

const MAX_DEPTH = 4;
const MAX_FIELDS = 40;

/** "boxHeadline" as "Box headline": what a piece of text is, drawn with nothing better. */
const words = (name: string) => {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_-]+/g, " ").toLowerCase().trim();
  return spaced ? spaced.charAt(0).toUpperCase() + spaced.slice(1) : "Text";
};
/** "reviews" as "review": the name of one of a list. */
const one = (name: string) => (name.endsWith("ies") ? `${name.slice(0, -3)}y` : name.endsWith("s") ? name.slice(0, -1) : name);

export async function sampleSeeds(folder: string, items: { name: string; file: string }[]): Promise<Record<string, Record<string, unknown>>> {
  if (!items.length) return {};
  const mod = await import("typescript");
  const ts: TS = (mod as unknown as { default?: TS }).default ?? (mod as unknown as TS);

  // The project's own compiler options, so its aliases and the types behind them are found.
  const configPath = ts.findConfigFile(folder, ts.sys.fileExists, "tsconfig.json");
  let options: import("typescript").CompilerOptions = { jsx: ts.JsxEmit.ReactJSX, allowJs: true, esModuleInterop: true, moduleResolution: ts.ModuleResolutionKind.Bundler, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2017 };
  if (configPath) {
    const read = ts.readConfigFile(configPath, ts.sys.readFile);
    if (!read.error) options = ts.parseJsonConfigFileContent(read.config, ts.sys, dirname(configPath)).options;
  }
  options = { ...options, noEmit: true, incremental: false, composite: false, tsBuildInfoFile: undefined, skipLibCheck: true, plugins: undefined };

  const roots = items.map((item) => join(folder, item.file));
  const program = ts.createProgram({ rootNames: roots, options });
  const checker = program.getTypeChecker();

  const isFunctionLike = (node: import("typescript").Node): node is import("typescript").FunctionLikeDeclaration => ts.isFunctionDeclaration(node) || ts.isArrowFunction(node) || ts.isFunctionExpression(node);
  /** The function that is the component: declared, or given to `forwardRef` / `memo`. */
  const componentOf = (source: import("typescript").SourceFile, name: string) => {
    const inside = (node: import("typescript").Node): import("typescript").FunctionLikeDeclaration | undefined => {
      if (isFunctionLike(node)) return node;
      if (ts.isCallExpression(node)) for (const argument of node.arguments) { const found = inside(argument); if (found) return found; }
      if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) return inside(node.expression);
      return undefined;
    };
    const exported: import("typescript").FunctionLikeDeclaration[] = [];
    for (const statement of source.statements) {
      const isExported = ts.canHaveModifiers(statement) && !!ts.getModifiers(statement)?.some((one) => one.kind === ts.SyntaxKind.ExportKeyword || one.kind === ts.SyntaxKind.DefaultKeyword);
      if (ts.isFunctionDeclaration(statement)) {
        if (statement.name?.text === name) return statement;
        if (isExported && statement.name && /^[A-Z]/.test(statement.name.text)) exported.push(statement);
        else if (isExported && !statement.name) exported.push(statement);
      }
      if (ts.isVariableStatement(statement)) {
        for (const declaration of statement.declarationList.declarations) {
          if (!ts.isIdentifier(declaration.name) || !declaration.initializer) continue;
          if (declaration.name.text === name) return inside(declaration.initializer);
          const found = isExported && /^[A-Z]/.test(declaration.name.text) ? inside(declaration.initializer) : undefined;
          if (found) exported.push(found);
        }
      }
    }
    // The studio names a component after its file, which may not be what the function is called (`Header` in HeaderV2.tsx): the file's one exported component is it.
    return exported.length === 1 ? exported[0] : undefined;
  };

  const sampleOf = (type: import("typescript").Type, name: string, depth: number, seen: Set<import("typescript").Type>): unknown => {
    const flags = type.flags;
    const text = checker.typeToString(type);
    if (/ReactNode|ReactElement|JSX\.Element|ReactPortal/.test(text)) return words(name);
    if (flags & ts.TypeFlags.Any || flags & ts.TypeFlags.Unknown) return words(name);
    if (flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void | ts.TypeFlags.Never)) return undefined;
    if (type.isStringLiteral()) return type.value;
    if (flags & ts.TypeFlags.StringLike) return words(name);
    if (type.isNumberLiteral()) return type.value;
    if (flags & ts.TypeFlags.NumberLike) return 1;
    if (flags & ts.TypeFlags.BooleanLiteral) return text === "true";
    if (flags & ts.TypeFlags.BooleanLike) return false;
    if (type.isUnion()) {
      const members = type.types.filter((member) => !(member.flags & (ts.TypeFlags.Undefined | ts.TypeFlags.Null | ts.TypeFlags.Void)));
      // `boolean` is `true | false`.
      if (members.length && members.every((member) => member.flags & ts.TypeFlags.BooleanLiteral)) return false;
      const first = members.find((member) => member.isStringLiteral()) ?? members[0];
      return first ? sampleOf(first, name, depth, seen) : undefined;
    }
    if (depth > MAX_DEPTH || seen.has(type)) return Array.isArray(checker.getBaseTypes) && checker.isArrayType(type) ? [] : {};
    const next = new Set(seen).add(type);
    if (checker.isArrayType(type) || checker.isTupleType(type)) {
      const element = checker.getTypeArguments(type as import("typescript").TypeReference)[0];
      if (!element) return [];
      const item = sampleOf(element, one(name), depth + 1, next);
      return item === undefined ? [] : [item, item];
    }
    if (type.getCallSignatures().length) return { $fn: true };
    if (type.symbol?.name === "Date") return { $date: new Date(0).toISOString() };
    const members = type.isIntersection() ? checker.getPropertiesOfType(type) : checker.getPropertiesOfType(type);
    if (!members.length) {
      const index = type.getStringIndexType();
      return index ? { sample: sampleOf(index, "sample", depth + 1, next) } : {};
    }
    const object: Record<string, unknown> = {};
    for (const member of members.slice(0, MAX_FIELDS)) {
      const at = member.valueDeclaration ?? member.declarations?.[0];
      if (!at) continue;
      const value = sampleOf(checker.getTypeOfSymbolAtLocation(member, at), member.name, depth + 1, next);
      if (value !== undefined) object[member.name] = value;
    }
    return object;
  };

  const out: Record<string, Record<string, unknown>> = {};
  for (const { name, file } of items) {
    const source = program.getSourceFile(join(folder, file));
    const component = source && componentOf(source, name);
    const param = component?.parameters[0];
    if (!param) continue;
    const props: Record<string, unknown> = {};
    for (const member of checker.getPropertiesOfType(checker.getTypeAtLocation(param))) {
      const at = member.valueDeclaration ?? member.declarations?.[0];
      if (!at) continue;
      // Only what it cannot draw without: an optional prop is the component's to default.
      if (member.flags & ts.SymbolFlags.Optional) continue;
      const type = checker.getTypeOfSymbol(member);
      // A component's own function props are not given: they are called by what someone presses.
      if (type.getCallSignatures().length || (type.isUnion() && type.types.some((one) => one.getCallSignatures().length))) continue;
      const value = sampleOf(type, member.name, 0, new Set());
      if (value !== undefined) props[member.name] = value;
    }
    out[name] = props;
  }
  return out;
}
