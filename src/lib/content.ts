import { z } from "zod";

/**
 * Content mode: wording suggested for a prototype's text, kept beside it and never in a version's files. It is kept once for the prototype, each line under its
 * key in the copy file (see `registry/content.ts`); `line` is the number the version being read gives it.
 *
 * A line is one line of the version's `src/lib/copy.ts`, found on the page by the invisible tag a pushed build keeps on it (`copy`). Its
 * `options` are what people suggested for it: the first is the suggestion, the others its alternatives, and `shown` is the one placed in
 * the design. `was` is the English as the version has it, fixed when the line is first touched. A line nobody touched is not here, so what
 * needs attention is what is.
 *
 * Both the browser (which shows a change at once) and the server (which keeps it) apply a change with `applyContent`, so they agree.
 */

const text = z.string().max(2000);
const id = z.string().regex(/^[\w-]{8,64}$/);

/**
 * `sent` is when its writer submitted it; none while it is still a draft, and again once it is changed after. `approved` is when somebody looking after
 * the copy took it into the prototype's words (see `approve`); none until then, and again if its words are changed after. `accepted` is when they decided to take it,
 * which can be done anywhere; it waits to be written into the prototype's files from the machine that has them, and is then `approved`.
 */
export const optionSchema = z.object({ id, text, by: z.string().min(1).max(80), at: z.string(), sent: z.string().optional(), approved: z.string().optional(), accepted: z.string().optional() }).loose();
export const noteSchema = z.object({ id, text: text.min(1), by: z.string().min(1).max(80), at: z.string(), question: z.boolean().optional(), sent: z.string().optional() }).loose();
export const lineSchema = z
  .object({
    /** Which line of the copy file (its number among every string in it, empty ones included). */
    line: z.number().int().min(0).nullable(),
    /**
     * Where the words are on the page, as `selectorFor` writes it, and which of the element's own text pieces when others are among them. Empty for a line
     * written in the document before it was found on the page: the page finds it by the tag on its words (see `content-find.ts`), which needs `line`.
     */
    selector: z.string().max(1000),
    node: z.number().int().min(0).optional(),
    was: text,
    options: z.array(optionSchema),
    shown: id.optional(),
    notes: z.array(noteSchema),
  })
  .loose();
export const contentFileSchema = z.array(lineSchema);

export type ContentOption = z.infer<typeof optionSchema>;
export type ContentNote = z.infer<typeof noteSchema>;
export type ContentLine = z.infer<typeof lineSchema>;

/** The words a change is about: enough to make the line the first time it is touched. */
export type Where = { line: number | null; selector: string; node?: number; was: string };

const whereSchema = z.object({ line: z.number().int().min(0).nullable(), selector: z.string().max(1000), node: z.number().int().min(0).optional(), was: text });

export const opSchema = z.discriminatedUnion("kind", [
  /** Hands in everything its writer has drafted so far: what has not been sent is stamped as sent. */
  z.object({ kind: z.literal("submit") }),
  /** Marks suggestions (by their ids) as taken into the prototype's words: they are then no longer waiting to be looked at. */
  z.object({ kind: z.literal("approve"), ids: z.array(id).max(1000) }),
  /** Marks suggestions as decided on (taken once somebody writes them into the prototype's files), or takes that back. */
  z.object({ kind: z.literal("accept"), ids: z.array(id).max(1000), undo: z.boolean().optional() }),
  /** Words for an option: the one named is changed; with none named (or one that is gone), a new option is made, which is then the one shown. `id` is the new option's. */
  whereSchema.extend({ kind: z.literal("suggest"), id, option: id.optional(), text }),
  /** Which option is placed in the design. */
  whereSchema.extend({ kind: z.literal("show"), option: id }),
  whereSchema.extend({ kind: z.literal("remove"), option: id }),
  whereSchema.extend({ kind: z.literal("note"), id, text: text.min(1), question: z.boolean().optional() }),
  whereSchema.extend({ kind: z.literal("unnote"), note: id }),
]);
export type ContentOp = z.infer<typeof opSchema>;

/**
 * Which line of words this is: its number in the copy file when the page's words carry one, else (words written in a component, or anywhere
 * that is not the copy file, so with no `line`) where they are on the page and what they said. Either way one line has one key.
 */
export const keyOf = (at: { line: number | null; selector: string; node?: number }) => (at.line !== null ? `l${at.line}` : `s${at.selector}|${at.node ?? ""}`);

/** The option placed in the design for a line: the one chosen, else the first. */
export const shownOption = (line: ContentLine) => line.options.find((option) => option.id === line.shown) ?? line.options[0] ?? null;

/** The option of a line that is this person's: the one shown if it is theirs, else their latest. A person only ever draws and edits their own. */
export const ownOption = (line: ContentLine, by: string) => {
  const mine = line.options.filter((option) => option.by === by);
  return mine.find((option) => option.id === line.shown) ?? mine[mine.length - 1] ?? null;
};

/** The words of this person's own option for a line, or null when they have none yet. */
export const ownText = (line: ContentLine, by: string) => {
  const option = ownOption(line, by);
  return option && option.text.trim() ? option.text : null;
};

/** The words handed in for a line, by whoever: the one shown if it was handed in, else the latest. Null when nothing has been (a draft is its writer's alone). */
export function sentText(line: ContentLine) {
  const sent = line.options.filter((option) => option.sent && option.text.trim());
  const pick = sent.find((option) => option.id === line.shown) ?? [...sent].sort((a, b) => b.at.localeCompare(a.at))[0];
  return pick?.text ?? null;
}

/** The words to place in the design for a line, or null when there are none yet (an alternative still being written is not drawn). */
export function shownText(line: ContentLine) {
  const option = shownOption(line);
  return option && option.text.trim() ? option.text : null;
}

/** A change applied to a version's lines, as a new list. `by` and `at` are who and when. */
export function applyContent(lines: ContentLine[], op: ContentOp, by: string, at: string): ContentLine[] {
  if (op.kind === "submit") {
    const stamp = <T extends { by: string; sent?: string }>(item: T): T => (item.by === by && !item.sent ? { ...item, sent: at } : item);
    return lines.map((line) => ({ ...line, options: line.options.map(stamp), notes: line.notes.map(stamp) }));
  }
  if (op.kind === "accept") {
    const chosen = new Set(op.ids);
    return lines.map((line) => ({ ...line, options: line.options.map((option) => (chosen.has(option.id) && !option.approved ? { ...option, accepted: op.undo ? undefined : (option.accepted ?? at) } : option)) }));
  }
  if (op.kind === "approve") {
    const taken = new Set(op.ids);
    return lines.map((line) => ({ ...line, options: line.options.map((option) => (taken.has(option.id) && !option.approved ? { ...option, approved: at } : option)) }));
  }
  const found = lines.find((one) => keyOf(one) === keyOf(op));
  const line: ContentLine = found ?? { line: op.line, selector: op.selector, node: op.node, was: op.was, options: [], notes: [] };
  let next: ContentLine = line;

  if (op.kind === "suggest") {
    const old = line.options.find((option) => option.id === op.option);
    // An alternative still being written doesn't take the design from the one shown; once it has words, it does.
    next = old
      ? { ...line, options: line.options.map((option) => (option === old ? { ...option, text: op.text, sent: option.text === op.text ? option.sent : undefined, approved: option.text === op.text ? option.approved : undefined, accepted: option.text === op.text ? option.accepted : undefined } : option)), shown: !old.text.trim() && op.text.trim() ? old.id : line.shown }
      : { ...line, options: [...line.options, { id: op.id, text: op.text, by, at }], shown: op.text.trim() || !shownOption(line)?.text.trim() ? op.id : line.shown };
  } else if (op.kind === "show") {
    if (line.options.some((option) => option.id === op.option)) next = { ...line, shown: op.option };
  } else if (op.kind === "remove") {
    const options = line.options.filter((option) => option.id !== op.option);
    next = { ...line, options, shown: options.some((option) => option.id === line.shown) ? line.shown : options[0]?.id };
  } else if (op.kind === "note") {
    next = { ...line, notes: [...line.notes, { id: op.id, text: op.text, by, at, question: op.question || undefined }] };
  } else {
    next = { ...line, notes: line.notes.filter((note) => note.id !== op.note) };
  }

  // A line with nothing left on it is not kept.
  const kept = next.options.length || next.notes.length ? [next] : [];
  return found ? lines.flatMap((one) => (keyOf(one) === keyOf(op) ? kept : [one])) : [...lines, ...kept];
}

/**
 * What reverses a suggestion made by `by`, given the lines as they were before it: the words it replaced put back, or, when it made the option, the option taken away.
 * Null for a suggestion that changed nothing, and for other kinds of change, which aren't taken back. Only `by`'s own option is ever changed.
 */
export function reversal(before: ContentLine[], op: ContentOp, by: string): ContentOp | null {
  if (op.kind !== "suggest") return null;
  const where = { line: op.line, selector: op.selector, node: op.node, was: op.was };
  const old = before.find((line) => keyOf(line) === keyOf(op))?.options.find((option) => option.id === op.option && option.by === by);
  if (!old) return { kind: "remove", ...where, option: op.id };
  return old.text === op.text ? null : { kind: "suggest", ...where, id: newContentId(), option: old.id, text: old.text };
}

/** A fresh id for an option or a note. */
export const newContentId = () => crypto.randomUUID();

/**
 * The lines with words handed in that nobody has taken yet: submitted, not approved, with words that differ from what the line says, and a line number
 * (words that aren't from the copy file can't be written back to it).
 */
export function awaitingReview(lines: ContentLine[]) {
  return lines.filter((line) => line.line !== null && line.options.some((option) => option.sent && !option.approved && option.text.trim() && option.text.trim() !== line.was.trim()));
}

/** What a writer has drafted and not yet submitted: the lines with words or notes of theirs that haven't been sent. Words that say what the line already says aren't a change. */
export function drafted(lines: ContentLine[], by: string) {
  return lines.filter((line) => line.options.some((option) => option.by === by && !option.sent && option.text.trim() && option.text.trim() !== line.was.trim()) || line.notes.some((note) => note.by === by && !note.sent));
}
