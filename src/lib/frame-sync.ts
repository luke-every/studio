/**
 * Two prototypes side by side move together: scrolling one scrolls the other, and tapping something in one taps the same thing in the other. Each frame
 * registers its page here; once both are there they are linked, and they come apart when either goes. Places are found by their route through the page's
 * elements, so the two have to be built the same way (they are the same prototype in another language).
 */
type Side = "a" | "b";

const pages: Partial<Record<Side, Document>> = {};
let unlink: (() => void) | null = null;

// The pages are other windows, whose elements are not instances of this window's classes: what a node is, is read from the node itself.
const isElement = (node: unknown): node is Element => (node as Node | null)?.nodeType === 1;
const isNode = (node: unknown): node is Node => typeof (node as Node | null)?.nodeType === "number";

// Elements only, never the text between them: another language, or the studio painting suggested words in, changes the text nodes and not the elements.
const routeTo = (node: Node) => {
  const route: { at: number; tag: string }[] = [];
  // Up to <html>, which is the document's first element.
  let at: Element | null = isElement(node) ? node : node.parentElement;
  while (at) {
    const parent: ParentNode | null = at.parentNode;
    if (!parent) return null;
    route.push({ at: Array.prototype.indexOf.call(parent.children, at), tag: at.localName });
    at = at.parentElement;
  }
  return route.reverse();
};

const follow = (root: Node, route: { at: number; tag: string }[]) => {
  let at: Element | null = null;
  let parent: ParentNode = root as ParentNode;
  for (const step of route) {
    at = parent.children[step.at] ?? null;
    if (!at || at.localName !== step.tag) return null;
    parent = at;
  }
  return at;
};

const link = (one: Document, other: Document) => {
  const twin = (target: Node, from: Document, to: Document) => {
    const route = routeTo(target);
    return route ? follow(to, route) : null;
  };
  // Whoever the person is using leads, and the other only follows: a scroll that arrives from the follower is the echo of the one it was just given, and answering it
  // is what makes two pages fight over a pixel. The place it was given is kept too, since a page that rounds it (a screen's pixels) is not asking to go anywhere.
  let leader: Document | null = null;
  const given = new Map<Node, { left: number; top: number }>();
  const jump = (to: Element | Window, left: number, top: number, key: Node) => {
    given.set(key, { left, top });
    to.scrollTo({ left, top, behavior: "instant" });
  };
  const echoed = (key: Node, left: number, top: number) => {
    const was = given.get(key);
    return !!was && Math.abs(was.left - left) < 1.5 && Math.abs(was.top - top) < 1.5;
  };
  const mirror = (from: Document, to: Document) => {
    const lead = () => {
      leader = from;
    };
    const scrolled = (event: Event) => {
      if (leader && leader !== from) return;
      const target = event.target;
      if (target === from) {
        const [here, there] = [from.defaultView, to.defaultView];
        if (!here || !there || echoed(from, here.scrollX, here.scrollY)) return;
        if (there.scrollX !== here.scrollX || there.scrollY !== here.scrollY) jump(there, here.scrollX, here.scrollY, to);
      } else if (isElement(target)) {
        const match = twin(target, from, to);
        if (!isElement(match) || echoed(target, target.scrollLeft, target.scrollTop)) return;
        if (match.scrollTop !== target.scrollTop || match.scrollLeft !== target.scrollLeft) jump(match, target.scrollLeft, target.scrollTop, match);
      }
    };
    const tapped = (event: MouseEvent) => {
      // Only a person's own tap: the one made here for the other page is not passed back.
      if (!event.isTrusted || !isNode(event.target)) return;
      // The same element by its route; failing that (the pages differ here), whatever is at the same place. An icon inside a button is an SVG, not an HTML element, so any element will do.
      const view = to.defaultView as (Window & typeof globalThis) | null;
      if (!view) return;
      let match: Element | null = twin(event.target, from, to) as Element | null;
      if (!match || match.className !== (event.target as Element).className) match = to.elementFromPoint(event.clientX, event.clientY);
      if (!match) return;
      // Made by the other page's own event classes: a menu or a sheet that checks what it was given (`instanceof MouseEvent`) only knows its own.
      const at = { bubbles: true, cancelable: true, composed: true, view, clientX: event.clientX, clientY: event.clientY, button: 0, detail: 1 };
      const pointer = { ...at, pointerId: 1, pointerType: "mouse", isPrimary: true };
      // The whole of a tap, since what opens a menu or a sheet may listen for the press and not the click. One that throws doesn't stop the rest.
      const send = (make: () => Event) => {
        try {
          match.dispatchEvent(make());
        } catch {
          // Nothing to do for a page that can't take it.
        }
      };
      send(() => new view.PointerEvent("pointerdown", { ...pointer, buttons: 1 }));
      send(() => new view.MouseEvent("mousedown", { ...at, buttons: 1 }));
      send(() => new view.PointerEvent("pointerup", pointer));
      send(() => new view.MouseEvent("mouseup", at));
      send(() => new view.MouseEvent("click", at));
    };
    // Scrolling with a trackpad is driven from here for both pages at once, in the same frame, so one is not a frame behind the other (a page scrolled natively is moved
    // off this thread and only told about afterwards). A mouse wheel's notches are left to the page, which eases them; a page that can't go further that way is left alone too.
    const wheeled = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaMode !== 0 || !isElement(event.target) || Math.abs(event.deltaY) % 100 === 0) return;
      let at: Element | null = event.target;
      const root = from.scrollingElement;
      while (at && at !== root) {
        const look = from.defaultView?.getComputedStyle(at);
        if (look && /auto|scroll/.test(look.overflowY) && at.scrollHeight > at.clientHeight) break;
        at = at.parentElement;
      }
      const scroller = at ?? root;
      if (!scroller) return;
      const down = event.deltaY > 0;
      const room = down ? scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop > 1 : scroller.scrollTop > 0;
      if (!room) return;
      event.preventDefault();
      scroller.scrollBy({ left: event.deltaX, top: event.deltaY, behavior: "instant" });
      leader = from;
      const match = scroller === root ? to.scrollingElement : twin(scroller, from, to);
      if (isElement(match)) jump(match, scroller.scrollLeft, scroller.scrollTop, scroller === root ? to : match);
    };
    from.addEventListener("wheel", wheeled, { capture: true, passive: false });
    const inputs = ["wheel", "touchstart", "pointerdown", "keydown"] as const;
    inputs.forEach((name) => from.addEventListener(name, lead, { capture: true, passive: true }));
    from.addEventListener("scroll", scrolled, { capture: true, passive: true });
    from.addEventListener("click", tapped, true);
    return () => {
      inputs.forEach((name) => from.removeEventListener(name, lead, true));
      from.removeEventListener("wheel", wheeled, true);
      from.removeEventListener("scroll", scrolled, true);
      from.removeEventListener("click", tapped, true);
    };
  };
  const undo = [mirror(one, other), mirror(other, one)];
  return () => undo.forEach((fn) => fn());
};

/** Tell the sync where a frame's page is now (or that it is gone, with null). Returns what to call when it changes again. */
export function syncFrame(side: Side, page: Document | null) {
  if (pages[side] === page) return () => undefined;
  unlink?.();
  unlink = null;
  if (page) pages[side] = page;
  else delete pages[side];
  if (pages.a && pages.b) unlink = link(pages.a, pages.b);
  return () => {
    if (pages[side] !== page) return;
    unlink?.();
    unlink = null;
    delete pages[side];
    if (pages.a && pages.b) unlink = link(pages.a, pages.b);
  };
}
