import type TS from "typescript";

/**
 * Moves one JSX element to sit before or after a sibling, in the file's own text. Elements are named by where their tag name starts (an offset into `source`).
 * What stands between the siblings (their line breaks and indentation) stays where it is, so the code reads as it did. `shift` says where any offset of the
 * old text is in the new one, so other changes written in the same save still find their elements.
 */
export type Moved = { text: string; shift: (offset: number) => number } | { why: string };

export function moveSibling(ts: typeof TS, source: string, from: number, to: number, after: boolean): Moved {
  const sf = ts.createSourceFile("move.tsx", source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const find = (offset: number) => {
    let hit: TS.JsxElement | TS.JsxSelfClosingElement | null = null;
    const visit = (node: TS.Node) => {
      if (hit) return;
      if ((ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) && node.tagName.getStart(sf) === offset) hit = ts.isJsxOpeningElement(node) ? (node.parent as TS.JsxElement) : node;
      ts.forEachChild(node, visit);
    };
    visit(sf);
    return hit as TS.JsxElement | TS.JsxSelfClosingElement | null;
  };
  const a = find(from);
  const b = find(to);
  if (!a || !b) return { why: "The file has changed since the page loaded, so nothing was moved." };
  const parent = a.parent;
  if (parent !== b.parent || !(ts.isJsxElement(parent) || ts.isJsxFragment(parent))) return { why: "Only elements written side by side in the code can be moved among each other. These are in a loop, a condition, or different parents." };

  const items = parent.children.filter((child) => !(ts.isJsxText(child) && !child.text.trim()));
  if (items.some((child) => ts.isJsxText(child))) return { why: "There are words among these elements, so moving one would change what the words say." };
  const order = items.filter((child) => child !== a);
  order.splice(order.indexOf(b) + (after ? 1 : 0), 0, a);
  if (order.every((child, index) => child === items[index])) return { text: source, shift: (offset) => offset };

  const start = items[0].getStart(sf);
  const end = items[items.length - 1].end;
  const gaps = items.slice(1).map((child, index) => source.slice(items[index].end, child.getStart(sf)));
  const piece = (child: TS.Node) => source.slice(child.getStart(sf), child.end);
  const moved = new Map<TS.Node, number>();
  let text = "";
  order.forEach((child, index) => {
    moved.set(child, start + text.length);
    text += piece(child) + (index < order.length - 1 ? gaps[index] : "");
  });
  return {
    text: source.slice(0, start) + text + source.slice(end),
    shift: (offset) => {
      const inside = items.find((child) => offset >= child.getStart(sf) && offset < child.end);
      return inside ? offset - inside.getStart(sf) + moved.get(inside)! : offset;
    },
  };
}
