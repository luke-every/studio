/**
 * Notes for the developers, written for a flow as it is made (see `registry/flow-notes.ts`): what a screen's code does that a picture of it doesn't say.
 * They are kept as the notes the Note for developers tool leaves, pinned to the element that was tapped on the screen it was tapped on.
 */
export const NOTE_KINDS = ["interaction", "behaviour", "content", "data"] as const;
export type NoteKind = (typeof NOTE_KINDS)[number];
export const NOTE_LABEL: Record<NoteKind, string> = { interaction: "Interaction", behaviour: "Behaviour", content: "Content", data: "Data" };

/** One drafted note. `screen` is the recorded screen it is on; `selector` the element it is pinned to (a tap that leaves that screen), or null for the screen as a whole. */
export type NoteDraft = { id: string; screen: string; selector: string | null; kind: NoteKind; text: string };

/** What Claude is told about a recorded flow: its screens, and each tap that leads from one to the next. */
export type FlowToNote = {
  name: string;
  /** The sorts of note wanted. */
  kinds: NoteKind[];
  screens: { id: string; label: string; url: string; params: Record<string, string>; steps: string[] }[];
  taps: { on: string; selector: string; words: string; to: string }[];
};

/** A note as it is kept: its kind first, as the one word that says what sort it is. */
export const noteText = (draft: Pick<NoteDraft, "kind" | "text">) => `${NOTE_LABEL[draft.kind]}: ${draft.text.trim()}`.slice(0, 2000);

/** The most notes drafted for one flow: more than that is a wall nobody reads. */
export const MOST_NOTES = 12;
