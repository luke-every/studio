/**
 * A press and hold anywhere in a page, the way public/studio-review.js notices one on a shared page: held still for HOLD_MS, it is
 * said with where the finger is (in the page's own viewport), and the lift that follows is not a tap on whatever is under it. While it
 * is watched the page's text can't be selected and iOS shows no callout, or the hold would select a word instead. Returns the way to stop.
 */
const HOLD_MS = 450;
const MOVE_TOLERANCE = 10;

export function watchHolds(doc: Document, held: (x: number, y: number) => void) {
  const style = doc.createElement("style");
  style.textContent =
    "html,html *:not(input):not(textarea):not([contenteditable]){-webkit-user-select:none!important;user-select:none!important;-webkit-touch-callout:none!important}";
  doc.head.append(style);

  let press: { x: number; y: number; timer: number } | null = null;
  const stop = () => {
    if (press) window.clearTimeout(press.timer);
    press = null;
  };
  const swallow = (event: Event) => {
    event.preventDefault();
    event.stopPropagation();
  };

  const down = (event: PointerEvent) => {
    if (!event.isPrimary || (event.pointerType === "mouse" && event.button !== 0)) return;
    stop();
    const { clientX: x, clientY: y } = event;
    press = {
      x,
      y,
      timer: window.setTimeout(() => {
        stop();
        doc.getSelection()?.removeAllRanges();
        doc.addEventListener("click", swallow, true);
        window.setTimeout(() => doc.removeEventListener("click", swallow, true), 600);
        held(x, y);
      }, HOLD_MS),
    };
  };
  const move = (event: PointerEvent) => {
    if (press && Math.hypot(event.clientX - press.x, event.clientY - press.y) > MOVE_TOLERANCE) stop();
  };
  const menu = (event: Event) => {
    if (press) event.preventDefault();
  };
  const ends = ["pointerup", "pointercancel", "scroll", "dragstart"] as const;

  doc.addEventListener("pointerdown", down, true);
  doc.addEventListener("pointermove", move, true);
  doc.addEventListener("contextmenu", menu, true);
  ends.forEach((name) => doc.addEventListener(name, stop, true));
  return () => {
    stop();
    style.remove();
    doc.removeEventListener("pointerdown", down, true);
    doc.removeEventListener("pointermove", move, true);
    doc.removeEventListener("contextmenu", menu, true);
    ends.forEach((name) => doc.removeEventListener(name, stop, true));
  };
}
