import { readFile } from "node:fs/promises";

/**
 * The props of a component, read from its file with the TypeScript compiler without running anything: those written as `Props` (or `<Name>Props`) at the top of the
 * file, and those written where the component takes them (`function Chip({ tone }: { tone: Tone })`). A union of strings is `options`; `Extract<Look, "a" | "b">`
 * and `keyof typeof sizes` are read as the options they stand for.
 */
export type PropSpec = { name: string; optional: boolean; kind: "options" | "boolean" | "string" | "number" | "other"; options?: string[] };

export async function propsOf(path: string, name: string): Promise<PropSpec[]> {
  // Node gives the compiler as `default`, a bundler as the module itself.
  const mod = await import("typescript");
  const ts = (mod as unknown as { default?: typeof mod }).default ?? mod;
  const source = ts.createSourceFile(path, await readFile(path, "utf8"), ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const aliases = new Map<string, import("typescript").TypeNode>();
  const members: import("typescript").TypeElement[] = [];
  const collect = (node: import("typescript").TypeNode) => {
    if (ts.isTypeLiteralNode(node)) members.push(...node.members);
    else if (ts.isIntersectionTypeNode(node)) node.types.forEach(collect);
    else if (ts.isParenthesizedTypeNode(node)) collect(node.type);
  };
  for (const statement of source.statements) {
    if (ts.isTypeAliasDeclaration(statement)) aliases.set(statement.name.text, statement.type);
  }
  for (const statement of source.statements) {
    if (ts.isTypeAliasDeclaration(statement) && (statement.name.text === "Props" || statement.name.text === `${name}Props`)) collect(statement.type);
    else if (ts.isInterfaceDeclaration(statement) && (statement.name.text === "Props" || statement.name.text === `${name}Props`)) members.push(...statement.members);
  }
  // Props written where the component takes them (`function Chip({ tone }: { tone: Tone })`): that type is its props.
  for (const statement of source.statements) {
    if (ts.isFunctionDeclaration(statement) && statement.name?.text === name && statement.parameters[0]?.type) collect(statement.parameters[0].type);
  }

  const kindOf = (node: import("typescript").TypeNode): Pick<PropSpec, "kind" | "options"> => {
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && aliases.has(node.typeName.text)) return kindOf(aliases.get(node.typeName.text)!);
    if (node.kind === ts.SyntaxKind.BooleanKeyword) return { kind: "boolean" };
    if (node.kind === ts.SyntaxKind.StringKeyword) return { kind: "string" };
    if (node.kind === ts.SyntaxKind.NumberKeyword) return { kind: "number" };
    if (ts.isUnionTypeNode(node)) {
      // `undefined` and `null` only say it is optional.
      const rest = node.types.filter((type) => type.kind !== ts.SyntaxKind.UndefinedKeyword && !(ts.isLiteralTypeNode(type) && type.literal.kind === ts.SyntaxKind.NullKeyword));
      const options = rest.flatMap((type) => (ts.isLiteralTypeNode(type) && ts.isStringLiteral(type.literal) ? [type.literal.text] : []));
      if (rest.length && options.length === rest.length) return { kind: "options", options };
      return rest.length === 1 ? kindOf(rest[0]) : { kind: "other" };
    }
    if (ts.isLiteralTypeNode(node) && ts.isStringLiteral(node.literal)) return { kind: "options", options: [node.literal.text] };
    // `Extract<Look, "primary" | "ghost">` is those.
    if (ts.isTypeReferenceNode(node) && ts.isIdentifier(node.typeName) && node.typeName.text === "Extract" && node.typeArguments?.[1]) return kindOf(node.typeArguments[1]);
    // `keyof typeof sizes` is the names in `const sizes = { md: …, sm: … }`.
    if (ts.isTypeOperatorNode(node) && node.operator === ts.SyntaxKind.KeyOfKeyword && ts.isTypeQueryNode(node.type)) {
      const target = node.type.exprName.getText();
      for (const statement of source.statements) {
        if (!ts.isVariableStatement(statement)) continue;
        for (const declaration of statement.declarationList.declarations) {
          let value = declaration.initializer;
          while (value && (ts.isAsExpression(value) || ts.isParenthesizedExpression(value))) value = value.expression;
          if (ts.isIdentifier(declaration.name) && declaration.name.text === target && value && ts.isObjectLiteralExpression(value)) {
            const options = value.properties.flatMap((property) => (property.name && (ts.isIdentifier(property.name) || ts.isStringLiteral(property.name)) ? [property.name.text] : []));
            if (options.length) return { kind: "options", options };
          }
        }
      }
    }
    return { kind: "other" };
  };

  return members.flatMap((member) =>
    ts.isPropertySignature(member) && member.type && (ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))
      ? [{ name: member.name.text, optional: !!member.questionToken, ...kindOf(member.type) }]
      : [],
  );
}
