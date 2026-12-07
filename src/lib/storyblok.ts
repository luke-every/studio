import { z } from "zod";

/**
 * A prototype's link to a Storyblok story, and the mapping between its copy lines and the story's fields. Plain functions, no server code, so the
 * same reading and matching is checked without a network (scripts/check-storyblok.mjs).
 *
 * Storyblok is the truth for live copy; a prototype's copy is a proposal. So every mapping keeps a baseline: the words the field held when the story
 * was last pulled. A later push can then tell a clean change from one made on top of somebody else's.
 */

/** What a story's field is: the block it sits in (by its `_uid`, which survives reordering), the field, and how to say where in words. */
export const targetSchema = z.object({
  uid: z.string().min(1),
  field: z.string().min(1),
  /** "Reviews carousel › Frank P. › Quote": the place in words, so nobody sees an id. */
  label: z.string(),
  /** The field's words when the story was last pulled. */
  baseline: z.string(),
});
export type Target = z.infer<typeof targetSchema>;

export const mappingSchema = z.object({
  /** The line's key in the prototype's copy file. */
  key: z.string().min(1),
  targets: z.array(targetSchema).min(1).max(50),
});
export type Mapping = z.infer<typeof mappingSchema>;

export const linkSchema = z.object({
  spaceId: z.number().int().positive(),
  storyId: z.number().int().positive(),
  region: z.enum(["eu", "us", "ca", "ap"]),
  /** For showing: the story's name and path when it was linked. */
  name: z.string(),
  fullSlug: z.string(),
  pulledAt: z.string(),
  /** Sections of the prototype's copy that a person pulled into this story though none of their lines match yet (copy written for it that Storyblok doesn't have). */
  include: z.array(z.string()).max(500).default([]),
  /** What each field of the story said when it was last read, as a fingerprint of its words, by key: a push leaves alone a field that has changed since. */
  baseline: z.record(z.string(), z.string()).default({}),
  /** The lines a person chose to send, by key; null until they have chosen (then every line that has a field in the story). */
  chosen: z.array(z.string()).max(5000).nullable().default(null),
  mappings: z.array(mappingSchema).max(5000),
});
export type StoryLink = z.infer<typeof linkSchema>;

/** A field of the story that holds words (not a colour, an asset, a choice or a link). */
export type StoryField = {
  /** Where the field is, in Storyblok's own names: a block on the page by its component (`global_usp_grid_v2.headline`), a list by its field and place (`faq.items.0.question`). A component the page holds twice has its place after it (`global_pillars_v2.1.eyebrow`). */
  key: string;
  uid: string;
  field: string;
  label: string;
  /** Its words: a rich text's paragraphs joined by a line break. */
  text: string;
  /** Rich text holding more than plain paragraphs (a link, bold, a list): read, never written, because the words alone can't carry that back. */
  rich: boolean;
};

type Json = unknown;
type Schema = Record<string, Record<string, { type?: string; translatable?: boolean } | undefined> | undefined>;

const TEXT_TYPES = new Set(["text", "textarea", "bigtext", "richtext", "markdown"]);

/**
 * The schema snapshot: every Storyblok component's fields that could hold words, and whether each is copy. `copy` and `skip` stand until a person
 * changes them; `check` is a field the guess couldn't settle (not translatable, yet not obviously a setting), read as words but not to be written
 * until somebody decides. Storyblok's schema is the source of truth; the code in `every-website` is not read.
 */
export type FieldFlag = "copy" | "skip" | "check";
export const snapshotSchema = z.object({
  updatedAt: z.string(),
  components: z.record(z.string(), z.record(z.string(), z.object({ type: z.string(), translatable: z.boolean(), flag: z.enum(["copy", "skip", "check"]) }))),
});
export type Snapshot = z.infer<typeof snapshotSchema>;

/** Names that say a field is a setting, not words: an id, a handle, a colour, a campaign, a selector. */
const SETTING = /(^|_)(id|ids|handle|slug|anchor|color|colour|campaign|css|class|key|url|href|sku|variant|control|selector|test)(_|$)/;

/** A first guess: a setting by its name is skipped; a translatable field is copy (editors translate words, not settings); the rest need a look. */
export function guessFlag(field: string, translatable: boolean): FieldFlag {
  if (SETTING.test(field)) return "skip";
  return translatable ? "copy" : "check";
}

/** What changed in the schemas since the snapshot, in words, for the dialog to say. Empty when nothing did. */
export function schemaChanges(before: Snapshot | null, after: Snapshot): string[] {
  if (!before) return [];
  const notes: string[] = [];
  for (const [name, fields] of Object.entries(after.components)) {
    const old = before.components[name];
    if (!old) {
      notes.push(`${humanise(name)} is new`);
      continue;
    }
    const added = Object.keys(fields).filter((field) => !old[field]);
    const removed = Object.keys(old).filter((field) => !fields[field]);
    const retyped = Object.keys(fields).filter((field) => old[field] && old[field].type !== fields[field].type);
    if (added.length) notes.push(`${humanise(name)}: ${added.map(humanise).join(", ")} added`);
    if (removed.length) notes.push(`${humanise(name)}: ${removed.map(humanise).join(", ")} removed`);
    if (retyped.length) notes.push(`${humanise(name)}: ${retyped.map(humanise).join(", ")} changed type`);
  }
  for (const name of Object.keys(before.components)) if (!after.components[name]) notes.push(`${humanise(name)} was removed`);
  return notes;
}

/** The snapshot of the schemas as they are now. A field already in `before` keeps its flag, so what a person decided is never undone; a new one is guessed. */
export function buildSnapshot(schemas: Schema, before: Snapshot | null, at: string): Snapshot {
  const components: Snapshot["components"] = {};
  for (const [name, schema] of Object.entries(schemas)) {
    const fields: Snapshot["components"][string] = {};
    for (const [field, def] of Object.entries(schema ?? {})) {
      if (!def?.type || !TEXT_TYPES.has(def.type)) continue;
      const translatable = !!def.translatable;
      fields[field] = { type: def.type, translatable, flag: before?.components[name]?.[field]?.flag ?? guessFlag(field, translatable) };
    }
    if (Object.keys(fields).length) components[name] = fields;
  }
  return { updatedAt: at, components };
}

/** Fields of a block, in the order of importance for naming it: the first that holds words says which one it is. */
const NAMING = ["name_credentials", "title", "name", "headline", "question", "label", "text"];

const isObject = (value: Json): value is Record<string, Json> => typeof value === "object" && value !== null && !Array.isArray(value);

/** "global_reviews_carousel" as "Global reviews carousel". */
export function humanise(name: string) {
  const spaced = name.replace(/^subcomponent_/, "").replace(/[_-]+/g, " ").trim().toLowerCase();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/** Words as they are compared: line breaks kept, other whitespace collapsed, curly quotes and long dashes made plain. Case is kept: a case change is a change. */
export function tidy(text: string) {
  return text
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/ /g, " ")
    .split("\n")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .join("\n")
    .trim();
}

type RichNode = { type?: string; text?: string; marks?: unknown[]; content?: RichNode[] };

/** A rich text field's words, and whether it is only plain paragraphs: nothing but text, with no marks, and breaks between paragraphs. */
export function readRichText(doc: Json): { text: string; plain: boolean } {
  if (!isObject(doc) || doc.type !== "doc") return { text: "", plain: false };
  let plain = true;
  const paragraphs: string[] = [];
  for (const block of (doc.content as RichNode[] | undefined) ?? []) {
    if (block.type !== "paragraph") {
      plain = false;
      continue;
    }
    let line = "";
    for (const node of block.content ?? []) {
      if (node.type === "text") {
        if (node.marks?.length) plain = false;
        line += node.text ?? "";
      } else if (node.type === "hard_break") line += "\n";
      else plain = false;
    }
    paragraphs.push(line);
  }
  // A document of empty paragraphs holds no words, and is not a field.
  return { text: paragraphs.join("\n").trim(), plain };
}

/**
 * Every field of a story's content that holds words, with where it is. Blocks are found wherever they sit (a block is an object with a `component`
 * and a `_uid`), so a list of reviews inside a carousel inside the body is found the same as a field at the top. The component's schema says which
 * fields are words. A translation of a field (`name__i18n__de`) is not a field of its own here: English only.
 */
export function storyFields(content: Json, schemas: Schema, snapshot?: Snapshot | null): StoryField[] {
  const found: StoryField[] = [];
  const walk = (node: Json, trail: string[], keys: string[], root: boolean) => {
    if (!isObject(node)) return;
    const component = typeof node.component === "string" ? node.component : null;
    const uid = typeof node._uid === "string" ? node._uid : null;
    let here = trail;
    if (component && uid) {
      const schema = schemas[component] ?? {};
      const own = NAMING.map((name) => (typeof node[name] === "string" ? tidy(node[name] as string) : "")).find(Boolean);
      here = [...trail, `${humanise(component)}${own ? ` (${own.slice(0, 40)})` : ""}`];
      for (const [field, value] of Object.entries(node)) {
        const type = schema[field]?.type;
        if (!type || !TEXT_TYPES.has(type)) continue;
        // A field somebody said isn't copy is not read as words.
        if (snapshot?.components[component]?.[field]?.flag === "skip") continue;
        const label = [...here, humanise(field)].join(" › ");
        if (type === "richtext") {
          const { text, plain } = readRichText(value);
          if (text) found.push({ key: [...keys, field].join("."), uid, field, label, text, rich: !plain });
        } else if (typeof value === "string" && value.trim()) {
          found.push({ key: [...keys, field].join("."), uid, field, label, text: value, rich: false });
        }
      }
    }
    for (const [name, value] of Object.entries(node)) {
      if (typeof value !== "object" || value === null || /__i18n__/.test(name)) continue;
      if (!Array.isArray(value)) {
        walk(value, here, keys, false);
        continue;
      }
      // The blocks of a list. On the page itself a block is named by its component; anywhere deeper, by the list's field and its place in it.
      const componentOf = (item: Json) => (isObject(item) && typeof item.component === "string" ? item.component : null);
      const total = new Map<string, number>();
      for (const item of value) total.set(componentOf(item) ?? "", (total.get(componentOf(item) ?? "") ?? 0) + 1);
      const seen = new Map<string, number>();
      value.forEach((item, index) => {
        const component = componentOf(item);
        const place = component ? (seen.get(component) ?? 0) : 0;
        if (component) seen.set(component, place + 1);
        const named = root && component ? [component, ...(total.get(component)! > 1 ? [String(place)] : [])] : [name, String(index)];
        walk(item, here, [...keys, ...named], false);
      });
    }
  };
  walk(content, [], [], true);
  return found;
}

/** A short fingerprint of a field's words, as `tidy` reads them: enough to tell whether somebody changed them, not to read them back. */
export function fingerprint(text: string) {
  let hash = 5381;
  for (const char of tidy(text)) hash = ((hash * 33) ^ char.codePointAt(0)!) >>> 0;
  return hash.toString(36);
}

/**
 * Puts words into one field of a block (found by its `_uid`, wherever it sits) in `content`, which is changed in place: the caller works on a copy.
 * A rich text of plain paragraphs is written as plain paragraphs, one for each line, keeping the document's own attributes; any other field gets the string.
 * False when the block or the field isn't there.
 */
export function writeField(content: Json, uid: string, field: string, text: string): boolean {
  const find = (node: Json): Record<string, Json> | null => {
    if (Array.isArray(node)) {
      for (const item of node) {
        const hit = find(item);
        if (hit) return hit;
      }
      return null;
    }
    if (!isObject(node)) return null;
    if (node._uid === uid) return node;
    for (const value of Object.values(node)) {
      const hit = typeof value === "object" && value !== null ? find(value) : null;
      if (hit) return hit;
    }
    return null;
  };
  const block = find(content);
  if (!block || !(field in block)) return false;
  const old = block[field];
  if (isObject(old) && old.type === "doc") {
    const first = (old.content as { attrs?: unknown }[] | undefined)?.[0]?.attrs;
    block[field] = { ...old, content: text.split("\n").map((line) => ({ type: "paragraph", ...(first ? { attrs: first } : {}), ...(line ? { content: [{ type: "text", text: line }] } : {}) })) };
  } else block[field] = text;
  return true;
}

export type CopyLine = { key: string; value: string; /** The copy file's section it is in. */ section?: string };

export type MatchState = "matched" | "several" | "new";
export type Match = { key: string; value: string; section?: string; state: MatchState; targets: StoryField[] };
export type MatchReport = {
  /** Each line of the prototype, with where it stands. */
  lines: Match[];
  /** Fields of the story that no line of the prototype holds. */
  onlyInStory: StoryField[];
};

/** Which fields of the story say what each line says, by the words alone (see `tidy`). A line no field holds is new; one that several hold is for the person to settle. */
export function matchCopy(lines: CopyLine[], fields: StoryField[]): MatchReport {
  const byWords = new Map<string, StoryField[]>();
  for (const field of fields) {
    const words = tidy(field.text);
    byWords.set(words, [...(byWords.get(words) ?? []), field]);
  }
  const used = new Set<StoryField>();
  const matched: Match[] = lines
    .filter((line) => tidy(line.value))
    .map((line) => {
      const targets = byWords.get(tidy(line.value)) ?? [];
      targets.forEach((field) => used.add(field));
      return { key: line.key, value: line.value, section: line.section, state: targets.length === 0 ? "new" : targets.length === 1 ? "matched" : "several", targets } satisfies Match;
    });
  return { lines: matched, onlyInStory: fields.filter((field) => !used.has(field)) };
}

export type SectionScope = { name: string; total: number; matched: number; several: number; isNew: number; /** Whether it is part of this story: a line of it matches, or a person said so. */ inScope: boolean; forced: boolean };

/**
 * Which sections of the prototype's copy are about this story. A copy file holds a whole prototype (its navigation, its footer, every page), and a story
 * only the words of one page, so a section none of whose lines match is taken to be elsewhere, and left out of the review, until a person pulls it in.
 */
export function scopeSections(lines: Match[], include: string[]): SectionScope[] {
  const order: string[] = [];
  const by = new Map<string, Match[]>();
  for (const line of lines) {
    const name = line.section ?? "";
    if (!by.has(name)) order.push(name);
    by.set(name, [...(by.get(name) ?? []), line]);
  }
  return order.map((name) => {
    const own = by.get(name)!;
    const count = (state: MatchState) => own.filter((line) => line.state === state).length;
    const forced = include.includes(name);
    return { name, total: own.length, matched: count("matched"), several: count("several"), isNew: count("new"), inScope: forced || own.some((line) => line.state !== "new"), forced };
  });
}

/** The mappings a report settles on its own: a line with exactly one field. The rest wait for a person. */
export function settledMappings(report: MatchReport): Mapping[] {
  return report.lines
    .filter((line) => line.state === "matched")
    .map((line) => ({ key: line.key, targets: line.targets.map((field) => ({ uid: field.uid, field: field.field, label: field.label, baseline: tidy(field.text) })) }));
}

/** The numbers the review opens on. */
export function tally(report: MatchReport) {
  const count = (state: MatchState) => report.lines.filter((line) => line.state === state).length;
  return { matched: count("matched"), several: count("several"), isNew: count("new"), onlyInStory: report.onlyInStory.length };
}

/** The words of some fields as nested data, the way a prototype's copy file holds them: a key's names are objects, its numbers are lists. */
export function copyTree(fields: { key: string; text: string }[]): Record<string, unknown> {
  const root: Record<string, unknown> = {};
  for (const { key, text } of fields) {
    const names = key.split(".");
    let node = root as Record<string | number, unknown>;
    names.forEach((name, index) => {
      const slot: string | number = /^\d+$/.test(name) ? Number(name) : name;
      if (index === names.length - 1) node[slot] = text;
      else {
        node[slot] ??= /^\d+$/.test(names[index + 1]) ? [] : {};
        node = node[slot] as Record<string | number, unknown>;
      }
    });
  }
  return root;
}

/** Nested data as the text of an object literal, two spaces to a level and no trailing commas, as the copy files are written. */
export function renderCopy(value: unknown, depth = 0): string {
  const inner = "  ".repeat(depth + 1);
  const end = "  ".repeat(depth);
  if (typeof value === "string") return JSON.stringify(value);
  if (Array.isArray(value)) return `[\n${value.filter((one) => one !== undefined).map((one) => inner + renderCopy(one, depth + 1)).join(",\n")}\n${end}]`;
  const entries = Object.entries(value as Record<string, unknown>);
  return `{\n${entries.map(([name, one]) => `${inner}${/^[A-Za-z_$][\w$]*$/.test(name) ? name : JSON.stringify(name)}: ${renderCopy(one, depth + 1)}`).join(",\n")}\n${end}}`;
}

/**
 * A pasted Storyblok address (`app.storyblok.com/#/me/spaces/<space>/stories/0/0/<story>`), or the bare numbers `<space>/<story>`, as the ids it holds.
 * Null when it holds none, so the dialog can say what to paste.
 */
export function parseStoryAddress(address: string): { spaceId: number; storyId: number } | null {
  const text = address.trim();
  const url = /spaces\/(\d+)\/stories\/(?:\d+\/){0,2}(\d+)/.exec(text);
  const bare = /^(\d+)\s*[/ ,]\s*(\d+)$/.exec(text);
  const found = url ?? bare;
  return found ? { spaceId: Number(found[1]), storyId: Number(found[2]) } : null;
}
