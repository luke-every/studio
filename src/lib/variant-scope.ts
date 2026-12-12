/**
 * Which components a prototype's switching file draws for which variant, read from its syntax alone: `variant === "b" ? <B /> : <A />`, `variant === "b" && <Nav />`, an `if (variant === "b") return …` that
 * leaves the rest for the others, a `switch (variant)`, and a name bound to a comparison (`const wide = variant === "b"`). Pure, so it is checked on its own (`scripts/check-components.mts`).
 */
export type VariantUse = { name: string; /** The options it is drawn for, or null when for all of them. */ only: string[] | null };

type Ts = typeof import("typescript");
type Node = import("typescript").Node;
type Options = Set<string> | null;

export async function variantUses(source: string, controlId: string, options: string[]): Promise<VariantUse[] | null> {
  const mod = await import("typescript");
  const ts: Ts = (mod as unknown as { default?: Ts }).default ?? mod;
  const file = ts.createSourceFile("switcher.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const all = new Set(options);
  const vars = new Set<string>();
  const aliases = new Map<string, Set<string>>();

  const literal = (node: Node): string | null => (ts.isStringLiteralLike(node) ? node.text : null);
  const isVar = (node: Node) => ts.isIdentifier(node) && vars.has(node.text);
  const inter = (a: Options, b: Options): Options => (!b ? a : !a ? b : new Set([...a].filter((one) => b.has(one))));
  const without = (g: Set<string>) => new Set([...all].filter((one) => !g.has(one)));

  /** The options for which a condition holds, or null when it says nothing about the variant. */
  const guardOf = (node: Node | undefined): Set<string> | null => {
    if (!node) return null;
    if (ts.isParenthesizedExpression(node)) return guardOf(node.expression);
    if (ts.isIdentifier(node)) return aliases.get(node.text) ?? null;
    if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken) {
      const inner = guardOf(node.operand);
      return inner ? without(inner) : null;
    }
    if (!ts.isBinaryExpression(node)) return null;
    const op = node.operatorToken.kind;
    if (op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsEqualsToken || op === ts.SyntaxKind.ExclamationEqualsToken) {
      const value = isVar(node.left) ? literal(node.right) : isVar(node.right) ? literal(node.left) : null;
      if (value === null) return null;
      const equal = op === ts.SyntaxKind.EqualsEqualsEqualsToken || op === ts.SyntaxKind.EqualsEqualsToken;
      return equal ? new Set([value]) : without(new Set([value]));
    }
    const left = guardOf(node.left);
    const right = guardOf(node.right);
    if (op === ts.SyntaxKind.AmpersandAmpersandToken) return inter(left, right);
    if (op === ts.SyntaxKind.BarBarToken) return left && right ? new Set([...left, ...right]) : null;
    return null;
  };

  // Which names hold the control's value, then which hold a comparison of it.
  const bind = (node: Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const call = ts.isCallExpression(node.initializer) ? node.initializer : null;
      if (call && ts.isIdentifier(call.expression) && call.expression.text === "useControl" && call.arguments[0] && literal(call.arguments[0]) === controlId) vars.add(node.name.text);
    }
    ts.forEachChild(node, bind);
  };
  bind(file);
  if (!vars.size) return null;
  const alias = (node: Node) => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
      const g = guardOf(node.initializer);
      if (g) aliases.set(node.name.text, g);
    }
    ts.forEachChild(node, alias);
  };
  alias(file);

  const found = new Map<string, Options>();
  const note = (name: string, allowed: Options) => {
    if (!found.has(name)) found.set(name, allowed);
    else {
      const before = found.get(name) ?? null;
      found.set(name, !before || !allowed ? null : new Set([...before, ...allowed]));
    }
  };
  const ends = (statement: Node): boolean => ts.isReturnStatement(statement) || ts.isThrowStatement(statement) || (ts.isBlock(statement) && statement.statements.length > 0 && ends(statement.statements[statement.statements.length - 1]));

  const statements = (list: readonly Node[], from: Options) => {
    let allowed = from;
    for (const statement of list) {
      if (ts.isIfStatement(statement)) {
        const g = guardOf(statement.expression);
        visit(statement.expression, allowed);
        visit(statement.thenStatement, g ? inter(allowed, g) : allowed);
        if (statement.elseStatement) visit(statement.elseStatement, g ? inter(allowed, without(g)) : allowed);
        // `if (b) return …;` leaves what follows to the others.
        else if (g && ends(statement.thenStatement)) allowed = inter(allowed, without(g));
      } else visit(statement, allowed);
    }
  };

  const visit = (node: Node, allowed: Options): void => {
    if (ts.isConditionalExpression(node)) {
      const g = guardOf(node.condition);
      visit(node.condition, allowed);
      visit(node.whenTrue, g ? inter(allowed, g) : allowed);
      visit(node.whenFalse, g ? inter(allowed, without(g)) : allowed);
    } else if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken) {
      visit(node.left, allowed);
      const g = guardOf(node.left);
      visit(node.right, g ? inter(allowed, g) : allowed);
    } else if (ts.isSwitchStatement(node) && isVar(node.expression)) {
      const labels = new Set(node.caseBlock.clauses.flatMap((clause) => (ts.isCaseClause(clause) && literal(clause.expression) !== null ? [literal(clause.expression) as string] : [])));
      let pending = new Set<string>();
      let hasDefault = false;
      for (const clause of node.caseBlock.clauses) {
        if (ts.isCaseClause(clause)) {
          const label = literal(clause.expression);
          if (label !== null) pending.add(label);
        } else hasDefault = true;
        if (!clause.statements.length) continue;
        statements(clause.statements, inter(allowed, hasDefault && ts.isDefaultClause(clause) ? new Set([...without(labels), ...pending]) : new Set(pending)));
        pending = new Set();
        hasDefault = false;
      }
    } else if (ts.isJsxSelfClosingElement(node) || ts.isJsxOpeningElement(node)) {
      if (ts.isIdentifier(node.tagName) && /^[A-Z]/.test(node.tagName.text)) note(node.tagName.text, allowed);
      ts.forEachChild(node, (child) => visit(child, allowed));
    } else if (ts.isBlock(node) || ts.isCaseClause(node) || ts.isDefaultClause(node)) statements(node.statements, allowed);
    else ts.forEachChild(node, (child) => visit(child, allowed));
  };
  statements(file.statements, null);

  const uses = [...found].map(([name, only]) => ({ name, only: only && only.size !== all.size ? [...only] : null }));
  // A file that never tells variants apart says nothing about them.
  return uses.some((one) => one.only) ? uses : null;
}

/** The components the chosen variants draw, and those only the others draw. A component in both is the chosen ones'. */
export function splitByVariants(uses: VariantUse[], chosen: string[]) {
  const picked = new Set(chosen);
  const keep = new Set<string>();
  const leave = new Set<string>();
  for (const one of uses) (!one.only || one.only.some((option) => picked.has(option)) ? keep : leave).add(one.name);
  return { keep, leave };
}
