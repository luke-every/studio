import type { Step } from "@/lib/state-replay";

/**
 * A flow made by recording (docs/screens-and-flows.md): the screens a person went through in the prototype, in order. A screen is where the prototype was (an address),
 * or a dialog opened on one (the address and the few presses that reach it); it is drawn live from that, never as a picture, so it is only a few hundred bytes.
 */
export type RecordedScreen = {
  id: string;
  label: string;
  note: string;
  /** The page's path and the parameters of its address that are the prototype's own. */
  url: string;
  params: Record<string, string>;
  /** How tall the page needs to be to show all of it (a dialog that scrolls inside itself included). The viewer holds it to a phone; the canvas shows it as it is. */
  height: number;
  /** For a dialog: the presses from the address that open it. Empty for a page. */
  steps: Step[];
  /** What was pressed to come to this screen, and the screen it was pressed on: the arrow into it, and the outline on the screen before. */
  via: { words: string; selector: string; from: string | null; /** How far down the screen it was pressed on was: that screen is shown from there. */ scroll?: number } | null;
};
export type RecordedFlow = { id: string; name: string; screens: RecordedScreen[] };
