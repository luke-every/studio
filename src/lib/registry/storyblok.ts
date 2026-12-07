import "server-only";

import { readdir, readFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";

import { buildSnapshot, fingerprint, humanise, linkSchema, tidy, writeField, matchCopy, parseStoryAddress, schemaChanges, scopeSections, settledMappings, snapshotSchema, storyFields, tally, type FieldFlag, type SectionScope, type Snapshot, type StoryLink } from "@/lib/storyblok";

import { checkPairing, pageTags, storyBlocks, type ComponentMap, type PairingReport } from "@/lib/storyblok-pairing";

import { pushedVersion, readCopyFile } from "./content";
import { workingCopiesOn, workingFolder } from "./local-prototypes";
import { isStoreConfigured, readStoreFile, updateStoreFile } from "./store";

/**
 * A prototype's link to a Storyblok story (see `lib/storyblok.ts`), one file each beside its other requests. Reading a story only reads: nothing is
 * written to Storyblok from here yet. The token is the one thing the studio needs for it, set in Vercel; the space and story come from the address
 * pasted in, so there is nothing else to set up.
 */

const REGIONS = [
  { id: "eu", host: "https://mapi.storyblok.com" },
  { id: "us", host: "https://api-us.storyblok.com" },
  { id: "ca", host: "https://api-ca.storyblok.com" },
  { id: "ap", host: "https://api-ap.storyblok.com" },
] as const;
type Region = (typeof REGIONS)[number]["id"];

function pathFor(slug: string) {
  // This comes from the browser and becomes a path, so it is checked here.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("That isn't a prototype.");
  return `storyblok/${slug}.json`;
}

export async function readLink(slug: string): Promise<StoryLink | null> {
  const text = await readStoreFile(pathFor(slug));
  return text ? linkSchema.parse(JSON.parse(text)) : null;
}

/** One call to Storyblok's management API. A 404 or 401 says "not in this region" to the caller, which tries the next. */
async function call(region: Region, path: string, init?: { method: "PUT"; body: unknown }) {
  const token = process.env.STORYBLOK_TOKEN?.trim();
  if (!token) {
    console.error("STORYBLOK_TOKEN is not set");
    throw new Error("Storyblok isn't connected to the studio yet.");
  }
  const host = REGIONS.find((one) => one.id === region)!.host;
  return fetch(`${host}/v1/spaces/${path}`, {
    headers: { Authorization: token, ...(init ? { "Content-Type": "application/json" } : {}) },
    cache: "no-store",
    ...(init ? { method: init.method, body: JSON.stringify(init.body) } : {}),
  });
}

type Fetched = { region: Region; name: string; fullSlug: string; content: unknown; schemas: Record<string, Record<string, { type?: string; translatable?: boolean }>> };

/** The story and the schemas of its components, from whichever region the space is in. */
async function fetchStory(spaceId: number, storyId: number, known?: Region): Promise<Fetched> {
  const order = known ? [known] : REGIONS.map((one) => one.id);
  for (const region of order) {
    const response = await call(region, `${spaceId}/stories/${storyId}`);
    if (response.status === 404 || response.status === 401 || response.status === 403) continue;
    if (!response.ok) throw new Error("Storyblok didn't answer. Try again in a moment.");
    const { story } = (await response.json()) as { story: { name: string; full_slug: string; content: unknown } };
    const components = await call(region, `${spaceId}/components`);
    if (!components.ok) throw new Error("Storyblok didn't answer. Try again in a moment.");
    const list = ((await components.json()) as { components: { name: string; schema: Record<string, { type?: string; translatable?: boolean }> }[] }).components;
    return { region, name: story.name, fullSlug: story.full_slug, content: story.content, schemas: Object.fromEntries(list.map((one) => [one.name, one.schema])) };
  }
  throw new Error("That story couldn't be opened. Check the address, and that the studio's Storyblok access covers this space.");
}

const SCHEMA = "storyblok/schema.json";

/** The schema snapshot (see `lib/storyblok.ts`): one file for the whole space, not one per prototype. */
async function readSnapshot(): Promise<Snapshot | null> {
  const text = await readStoreFile(SCHEMA);
  return text ? snapshotSchema.parse(JSON.parse(text)) : null;
}

/** Brings the snapshot up to the schemas as they are, keeping what a person decided, and says what changed. Written only when something did. */
async function syncSnapshot(schemas: Fetched["schemas"]) {
  const before = await readSnapshot();
  const now = buildSnapshot(schemas, before, new Date().toISOString());
  const changes = schemaChanges(before, now);
  if (!before || changes.length) {
    await updateStoreFile(SCHEMA, (text) => ({
      // Read again inside the write, so a flag set in the meantime is kept.
      content: JSON.stringify(buildSnapshot(schemas, text ? snapshotSchema.parse(JSON.parse(text)) : null, now.updatedAt)),
      message: before ? "Storyblok: schema snapshot updated" : "Storyblok: schema snapshot made",
    }));
  }
  return { snapshot: now, changes };
}

const toCheck = (snapshot: Snapshot) => Object.values(snapshot.components).reduce((sum, fields) => sum + Object.values(fields).filter((one) => one.flag === "check").length, 0);

/** Every page of a prototype on this machine (each page.tsx under its src/app), as text. */
async function pageSources(folder: string): Promise<string[]> {
  const out: string[] = [];
  const walk = async (dir: string) => {
    for (const entry of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) await walk(path);
      else if (entry.name === "page.tsx") out.push(await readFile(path, "utf8"));
    }
  };
  await walk(join(folder, "src", "app"));
  return out;
}

/** The component map the team keeps (`component-map.json` in team-conventions), when it is on this machine. */
async function componentMap(): Promise<ComponentMap | null> {
  const dir = process.env.TEAM_CONVENTIONS_DIR ?? join(homedir(), "Claude", "team-conventions");
  const text = await readFile(join(dir, "component-map.json"), "utf8").catch(() => null);
  return text ? (JSON.parse(text) as ComponentMap) : null;
}

/** Which of the page's components pair with the story's blocks. Only where the prototype's files and the map are on this machine; otherwise nothing is said. */
async function pairingFor(slug: string, content: unknown, snapshot: Snapshot): Promise<PairingReport | null> {
  try {
    if (!workingCopiesOn()) return null;
    const [map, pages] = await Promise.all([componentMap(), pageSources(workingFolder(slug))]);
    if (!map || !pages.length) return null;
    const tags = (await Promise.all(pages.map(pageTags))).flat();
    return checkPairing({ tags, story: storyBlocks(content), map, snapshot });
  } catch (error) {
    console.error("pairing failed", error);
    return null;
  }
}

/** What the review shows: the numbers, each line with where it stands, and the story's fields no line holds. Words are trimmed so the page stays light. */
export type StoryblokReview = {
  story: { name: string; fullSlug: string; pulledAt: string };
  version: string;
  counts: ReturnType<typeof tally>;
  /** What changed in the components' fields since the last read, in words, and how many fields still wait for somebody to say whether they are copy. */
  schema: { changes: string[]; toCheck: number };
  /** Every section of the prototype's copy, and whether it is about this story. Only the lines of those that are appear below. */
  sections: SectionScope[];
  /** The page's components against the story's blocks: what pairs on its own and what needs a person. Null when the prototype isn't on this machine or the component map isn't. */
  pairing: PairingReport | null;
  /** The story's blocks on the page, each with its fields beside the words the copy holds for them. */
  blocks: {
    uid: string;
    label: string;
    /** The tag the page draws it with, to show it; null when the page doesn't. */
    tag: string | null;
    onPage: boolean;
    rows: { key: string; label: string; story: string; copy: string | null; /** Both have words and they differ. */ changed: boolean; /** The words of a rich text can be read but not written. */ rich: boolean }[];
  }[];
  /** The prototype's copy by section, and which lines have a field in the story to go to. */
  copy: { name: string; entries: { key: string; value: string; mapped: boolean }[] }[];
  /** What was chosen to send; null until somebody chooses. */
  chosen: string[] | null;
  lines: { key: string; value: string; section: string; state: "matched" | "several" | "new"; places: string[] }[];
  onlyInStory: { label: string; text: string; rich: boolean }[];
};

const clip = (text: string) => (text.length > 160 ? `${text.slice(0, 157)}…` : text);

/**
 * Reads the story, matches its words to the latest pushed version's copy lines, and keeps the link with what matched on its own (and the words
 * each held, to tell later whether somebody changed them). Given an address it links that story; without one it reads the story already linked again.
 */
export async function pull(slug: string, address?: string, include?: string[]): Promise<StoryblokReview> {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  const existing = await readLink(slug);
  const ids = address ? parseStoryAddress(address) : existing && { spaceId: existing.spaceId, storyId: existing.storyId };
  if (!ids) throw new Error("Paste the story's address from Storyblok.");

  const version = await pushedVersion(slug);
  const sections = await readCopyFile(slug, version.key);
  if (!sections) throw new Error("This version was pushed without its source, so its words can't be matched.");
  const sameStory = existing && existing.spaceId === ids.spaceId && existing.storyId === ids.storyId;
  const story = await fetchStory(ids.spaceId, ids.storyId, sameStory ? existing.region : undefined);

  const { snapshot, changes } = await syncSnapshot(story.schemas);
  const fields = storyFields(story.content, story.schemas, snapshot);
  const all = matchCopy(sections.flatMap((section) => section.entries.map(({ key, value }) => ({ key, value, section: section.name }))), fields);
  // Only the sections that are about this story are reviewed: a prototype's copy holds its navigation and every other page too.
  const kept = include ?? (sameStory ? existing.include : []);
  const scopes = scopeSections(all.lines, kept);
  const inside = new Set(scopes.filter((scope) => scope.inScope).map((scope) => scope.name));
  const report = { lines: all.lines.filter((line) => inside.has(line.section ?? "")), onlyInStory: all.onlyInStory };
  const pulledAt = new Date().toISOString();
  const names = (list: string[]) => list.filter((name) => scopes.some((scope) => scope.name === name));
  const link: StoryLink = { ...ids, region: story.region, name: story.name, fullSlug: story.fullSlug, pulledAt, include: names(kept), chosen: (sameStory && existing.chosen) || null, baseline: Object.fromEntries(fields.map((field) => [field.key, fingerprint(field.text)])), mappings: settledMappings(report) };
  await updateStoreFile(pathFor(slug), () => ({ content: JSON.stringify(link), message: `Storyblok: ${slug} linked to ${story.fullSlug}` }));

  const pairing = await pairingFor(slug, story.content, snapshot);
  return {
    story: { name: story.name, fullSlug: story.fullSlug, pulledAt },
    version: version.key,
    counts: tally(report),
    schema: { changes, toCheck: toCheck(snapshot) },
    sections: scopes,
    pairing,
    ...blocksAndCopy(story.content, fields, sections, pairing),
    chosen: link.chosen,
    lines: report.lines.map((line) => ({ key: line.key, value: clip(line.value), section: line.section ?? "", state: line.state, places: line.targets.map((field) => field.label) })),
    onlyInStory: report.onlyInStory.slice(0, 200).map((field) => ({ label: field.label, text: clip(field.text), rich: field.rich })),
  };
}

/** The story a prototype is linked to, for the dialog to open on; null when it isn't linked. */
export async function linked(slug: string) {
  const link = await readLink(slug);
  return link && { name: link.name, fullSlug: link.fullSlug, pulledAt: link.pulledAt };
}

/** Pulls a section of the copy into the story though no line matches yet, or sends it back out, and reads the story again. */
export async function setIncluded(slug: string, section: string, on: boolean) {
  const link = await readLink(slug);
  if (!link) throw new Error("Link a story first.");
  return pull(slug, undefined, on ? [...new Set([...link.include, section])] : link.include.filter((name) => name !== section));
}

/** The lines a person chose to send. */
export async function choose(slug: string, keys: string[]) {
  if (keys.length > 5000 || keys.some((key) => key.length > 300)) throw new Error("That is too many lines to send at once.");
  await updateStoreFile(pathFor(slug), (text) => {
    if (!text) throw new Error("Link a story first.");
    return { content: JSON.stringify({ ...linkSchema.parse(JSON.parse(text)), chosen: keys }), message: `Storyblok: ${slug} lines chosen` };
  });
}

const OUTSIDE = new Set(["Header", "Footer", "market_specific_component", "ab_component", "ab_component_specific", "reference_component"]);

/**
 * The page's blocks of the story, each with the words it holds beside the words the copy holds for the same field (found by the copy line's key, which is the
 * field's own name), and the copy's lines with whether a field in the story takes them. A line with no field, or a rich text, can't be sent.
 */
function blocksAndCopy(content: unknown, fields: ReturnType<typeof storyFields>, sections: { name: string; entries: { key: string; value: string }[] }[], pairing: PairingReport | null) {
  const copyByKey = new Map(sections.flatMap((section) => section.entries.map((entry) => [entry.key, entry.value] as const)));
  const byKey = new Map(fields.map((field) => [field.key, field]));
  const tags = new Map((pairing?.ready ?? []).map((one) => [one.uid, one.tag]));
  const list = pairing ? pairing.ready.map((one) => ({ uid: one.uid, label: one.label, component: one.component })) : storyBlocks(content).filter((one) => one.depth === 0 && !OUTSIDE.has(one.component));
  const taken = new Set<string>();
  const blocks = list.map((block) => {
    const own = fields.find((field) => field.uid === block.uid)?.key;
    const prefix = own ? own.slice(0, own.lastIndexOf(".") + 1) : `${block.component}.`;
    const rows = fields
      .filter((field) => !taken.has(field.key) && field.key.startsWith(prefix))
      .map((field) => {
        taken.add(field.key);
        const copy = copyByKey.get(field.key) ?? null;
        return { key: field.key, label: field.label, story: clip(field.text), copy: copy === null ? null : clip(copy), changed: copy !== null && !field.rich && tidy(copy) !== tidy(field.text), rich: field.rich };
      });
    return { uid: block.uid, label: block.label, tag: tags.get(block.uid) ?? null, onPage: true, rows };
  });
  const copy = sections.map((section) => ({ name: section.name, entries: section.entries.map((entry) => ({ key: entry.key, value: clip(entry.value), mapped: byKey.has(entry.key) && !byKey.get(entry.key)!.rich })) }));
  return { blocks, copy };
}

export type FieldRow = { /** The component as Storyblok names it, and in words. */ name: string; component: string; field: string; type: string; translatable: boolean; flag: FieldFlag };
/** The fields a person decides: those the guess couldn't settle first, then those taken as settings. The fields taken as copy are only counted. */
export type FieldReview = { check: FieldRow[]; skip: FieldRow[]; copy: number };

function reviewOf(snapshot: Snapshot): FieldReview {
  const rows = Object.entries(snapshot.components)
    .flatMap(([component, fields]) => Object.entries(fields).map(([field, one]) => ({ name: component, component: humanise(component), field, ...one }) satisfies FieldRow))
    .sort((a, b) => a.component.localeCompare(b.component) || a.field.localeCompare(b.field));
  return { check: rows.filter((row) => row.flag === "check"), skip: rows.filter((row) => row.flag === "skip"), copy: rows.filter((row) => row.flag === "copy").length };
}

export async function readFields(): Promise<FieldReview> {
  const snapshot = await readSnapshot();
  if (!snapshot) throw new Error("Read a story first, so there are fields to look at.");
  return reviewOf(snapshot);
}

/** A person's word on one field. */
export async function setFlag(component: string, field: string, flag: FieldFlag): Promise<FieldReview> {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  let saved: Snapshot | null = null;
  await updateStoreFile(SCHEMA, (text) => {
    const snapshot = text ? snapshotSchema.parse(JSON.parse(text)) : null;
    const name = component;
    if (!snapshot?.components[name]?.[field]) throw new Error("That field isn't here any more.");
    snapshot.components[name][field].flag = flag;
    saved = snapshot;
    return { content: JSON.stringify(snapshot), message: `Storyblok: ${humanise(name)} ${field} is ${flag === "skip" ? "not copy" : flag}` };
  });
  return reviewOf(saved!);
}

/** What a push would write: the lines to change in the story, and the ones left alone because the story moved since it was read. */
export type PushPlan = {
  story: { name: string; spaceId: number; storyId: number };
  writes: { key: string; label: string; was: string; now: string }[];
  /** Chosen lines whose field was changed in Storyblok after the story was read: not overwritten. */
  conflicts: { key: string; label: string; was: string; now: string }[];
  /** Chosen lines that already say what the story says. */
  same: number;
};

/**
 * Works out what a push writes, from the story as it is now (read again, not as it was when the dialog opened) and the lines chosen. A line is written
 * only when it was chosen, has a field of plain words in the story, differs from it, and the field is as it was when the story was read.
 */
async function plan(slug: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  const link = await readLink(slug);
  if (!link) throw new Error("Link a story first.");
  const version = await pushedVersion(slug);
  const sections = await readCopyFile(slug, version.key);
  if (!sections) throw new Error("This version was pushed without its source, so its words can't be sent.");
  const copy = new Map(sections.flatMap((section) => section.entries.map((entry) => [entry.key, entry.value] as const)));
  const fetched = await fetchStory(link.spaceId, link.storyId, link.region);
  const fields = storyFields(fetched.content, fetched.schemas, await readSnapshot());
  const chosen = link.chosen ? new Set(link.chosen) : null;

  const found: PushPlan = { story: { name: fetched.name, spaceId: link.spaceId, storyId: link.storyId }, writes: [], conflicts: [], same: 0 };
  const targets: { key: string; uid: string; field: string; now: string }[] = [];
  for (const field of fields) {
    const now = copy.get(field.key);
    if (now === undefined || field.rich || (chosen && !chosen.has(field.key))) continue;
    if (tidy(now) === tidy(field.text)) {
      found.same += 1;
      continue;
    }
    const line = { key: field.key, label: field.label, was: clip(field.text), now: clip(now) };
    if (link.baseline[field.key] !== undefined && link.baseline[field.key] !== fingerprint(field.text)) found.conflicts.push(line);
    else {
      found.writes.push(line);
      targets.push({ key: field.key, uid: field.uid, field: field.field, now });
    }
  }
  return { link, fetched, found, targets };
}

export async function planPush(slug: string): Promise<PushPlan> {
  return (await plan(slug)).found;
}

/**
 * Saves the chosen lines into the story as a draft: one write of the whole story with the words changed. It never publishes. What the studio's token
 * is allowed to do is Storyblok's to say: a token that can only read gets the answer below.
 */
export async function sendDraft(slug: string) {
  const { link, fetched, found, targets } = await plan(slug);
  if (!targets.length) throw new Error("There is nothing to send: the story already says what the lines say.");
  const content = structuredClone(fetched.content);
  for (const target of targets) if (!writeField(content, target.uid, target.field, target.now)) throw new Error("A field the lines go to isn't in the story any more. Read it again.");

  const response = await call(link.region, `${link.spaceId}/stories/${link.storyId}`, { method: "PUT", body: { story: { content }, publish: 0 } });
  if (response.status === 401 || response.status === 403) throw new Error("Storyblok didn't let the studio change this story. The access the studio has can only read.");
  if (!response.ok) throw new Error(response.status === 422 ? "Storyblok didn't accept the change. Read the story again and try once more." : "Storyblok didn't answer. Nothing was changed; try again in a moment.");

  // What was written is now what the story says.
  await updateStoreFile(pathFor(slug), (text) => {
    if (!text) throw new Error("Link a story first.");
    const saved = linkSchema.parse(JSON.parse(text));
    const baseline = { ...saved.baseline, ...Object.fromEntries(targets.map((target) => [target.key, fingerprint(target.now)])) };
    return { content: JSON.stringify({ ...saved, baseline }), message: `Storyblok: ${slug} sent as a draft to ${saved.fullSlug}` };
  });
  return { saved: targets.length, left: found.conflicts.length };
}
