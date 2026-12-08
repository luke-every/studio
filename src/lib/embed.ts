/**
 * How a prototype's document is set up when the studio shows it in a phone.
 *
 * A phone has overlay scrollbars: they take no room, so nothing shifts when a
 * modal locks the page's scroll. A desktop browser's classic scrollbar does
 * take room, and Safari draws one inside the preview, so a prototype that
 * locks scroll (overflow: hidden on the page) grows by the scrollbar's width
 * and its content jumps sideways. The preview has no scrollbar to give back,
 * so there is nothing for the prototype to compensate for either. It still
 * scrolls; it just doesn't draw the bar.
 *
 * Works because the studio serves prototypes from its own origin.
 */

const STYLE_ID = "studio-embed";

/** Put the embed styles in a prototype's document. Returns the undo. */
export function applyEmbed(doc: Document) {
  if (!doc.head || doc.getElementById(STYLE_ID)) return () => {};
  const style = doc.createElement("style");
  style.id = STYLE_ID;
  style.textContent = "html { scrollbar-width: none; } html::-webkit-scrollbar, body::-webkit-scrollbar { display: none; }";
  doc.head.appendChild(style);
  return () => style.remove();
}

const STILL_ID = "studio-still";

/**
 * A page held still: its animations and transitions end where they end, as if at once, so what is shown is the page as it settles and not the way in (a dialog that slides up,
 * elements that stagger in). CSS ones are given no time; ones a page starts itself (the Web Animations API) are finished as they begin. Returns the undo.
 */
export function freezeMotion(doc: Document) {
  if (!doc.head || doc.getElementById(STILL_ID)) return () => {};
  const style = doc.createElement("style");
  style.id = STILL_ID;
  style.textContent = "*, *::before, *::after { animation-duration: 0s !important; animation-delay: 0s !important; transition-duration: 0s !important; transition-delay: 0s !important; scroll-behavior: auto !important; }";
  doc.head.appendChild(style);
  const end = (one: Animation) => {
    try {
      // One that never ends (a spinner) is left going.
      if (Number.isFinite(one.effect?.getComputedTiming().endTime ?? Infinity)) one.finish();
    } catch {
      // Not one that can be finished.
    }
  };
  const finish = () => doc.getAnimations().forEach(end);
  finish();
  // What a page animates itself goes through `animate()` (Motion and the like do): each is finished the moment it starts, so none of it is ever seen.
  const proto = doc.defaultView?.Element.prototype;
  const own = proto?.animate;
  if (proto && own) {
    proto.animate = function (this: Element, ...args: Parameters<Element["animate"]>) {
      const one = own.apply(this, args);
      end(one);
      return one;
    };
  }
  // Anything started another way is caught as the page changes, which starting one almost always does.
  const watch = new MutationObserver(finish);
  watch.observe(doc, { subtree: true, childList: true, attributes: true });
  return () => {
    style.remove();
    watch.disconnect();
    if (proto && own) proto.animate = own;
  };
}
