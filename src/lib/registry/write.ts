import "server-only";

import { existsSync } from "node:fs";
import { readFile, rm, writeFile } from "node:fs/promises";
import { join } from "node:path";

import { revalidatePath } from "next/cache";

import { linkProblem, type LinkKind } from "@/lib/links";

import { isStoreConfigured, readRegistryDocument, updateRegistryDocument, type RegistryDocument } from "./store";
import { aliased } from "./people";
import { commitPrototypeVersion, fetchPrototypeFile, prototypeVersionExists, removePrototype, removePrototypeVersion, verifyPrototypeVersion, versionPrefix } from "./github";
import { applierScript, describeEdits, mergeEdits, variantIdPattern, type Edit, type EditsFile, type EditVariant } from "@/lib/edits";
import { endTerminal, moveToTrash, stopDevServer, updateStudioFile, workingCopiesOn, workingFolder } from "./local-prototypes";
import { forgetActivity } from "./activity";
import { compareVersions, readSeed } from "./read";
import { prototypeSchema, versionSchema } from "./schema";
import type { PrototypeRecord, VersionRecord } from "./schema";
import { VERSION_PATTERN, versionSegment } from "./version";

/**
 * Changing the registry.
 *
 * Read the document, apply one change, validate the result against the same
 * schemas the application reads through, write it back. Nothing is deployed:
 * a change is live as soon as the cache is revalidated, which happens here.
 *
 * Validating before writing is what keeps one bad change from becoming a
 * broken studio for everybody.
 */

export class StoreError extends Error {}

function today() {
  return new Date().toISOString().slice(0, 10);
}

/** With the time, for the things people want to know the minute of. */
function now() {
  return new Date().toISOString();
}

export function slugify(name: string, fallback: string) {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  return base || `${fallback}-${Date.now()}`;
}

/**
 * The person, as stored.
 *
 * There are no accounts, so authorship is whatever name was given — by the
 * person at the keyboard, or by Claude Code from the local git identity.
 * A login is derived so avatars and grouping have something stable to key on.
 */
export function named(name: string | undefined, fallback = "Someone") {
  const trimmed = name?.trim() || fallback;
  return aliased({ login: slugify(trimmed, "person"), name: trimmed });
}

function requireStore() {
  if (!isStoreConfigured()) {
    throw new StoreError(
      "No content repository is connected, so nothing can be saved. Set STUDIO_GITHUB_TOKEN and STUDIO_CONTENT_REPO in Vercel.",
    );
  }
}

// First write into a fresh store starts from the seed, so the teams that
// ship with the studio exist without anybody running a migration.
async function load(): Promise<RegistryDocument> {
  requireStore();
  return (await readRegistryDocument()) ?? readSeed();
}

/**
 * Change the registry. `change` runs on the document as the store holds it
 * and, if somebody else saved first, runs again on the fresh copy (see
 * `updateStoreFile`), so it must be re-runnable and touch nothing outside
 * the document. Commits to the content repository belong before this.
 */
async function mutate<T>(change: (document: RegistryDocument) => T): Promise<T> {
  requireStore();
  let result!: T;
  await updateRegistryDocument(async (current) => {
    const document = current ?? (await readSeed());
    result = change(document);
    return document;
  });
  // The pages are prerendered, so they hold the old registry until they are
  // told to regenerate. They read the document fresh when they do.
  revalidatePath("/", "layout");
  return result;
}

/**
 * A link somebody typed or pasted, checked before it is kept. The dialog has
 * already checked it; this is the check that counts.
 */
export function cleanLink(kind: LinkKind, value: string) {
  const problem = linkProblem(kind, value);
  if (problem) throw new StoreError(problem);
  return new URL(value.trim()).toString();
}

export async function createTeam(input: {
  name: string;
  remit: string;
  description: string;
  /** Optional: nobody signs in, and a team is not work anybody claims. */
  by?: string;
}) {
  return mutate((document) => {
    const slug = slugify(input.name, "team");

    if (document.teams.some((team) => team.slug === slug)) {
      throw new StoreError(`There is already a team called "${input.name}".`);
    }

    const person = named(input.by, "Studio");
    document.teams.push({
      slug,
      name: input.name.trim(),
      remit: input.remit.trim(),
      description: input.description.trim(),
      lead: person,
      members: [person],
      created: { by: person, at: today() },
      archived: false,
  });

  return slug;
  });
}

export async function createProject(input: {
  teamSlug: string;
  name: string;
  by?: string;
}) {
  return mutate((document) => {
    const slug = slugify(input.name, "project");

    if (!document.teams.some((team) => team.slug === input.teamSlug)) {
      throw new StoreError(`No team called "${input.teamSlug}".`);
    }
    if (document.projects.some((project) => project.slug === slug)) {
      throw new StoreError(`There is already a project called "${input.name}".`);
    }

    document.projects.push({
      slug,
      teamSlug: input.teamSlug,
      name: input.name.trim(),
      created: { by: named(input.by, "Studio"), at: today() },
  });

  return slug;
  });
}

export async function filePrototype(input: {
  prototypeSlug: string;
  projectSlug: string | null;
}) {
  return mutate((document) => {
    const prototype = document.prototypes.find((item) => item.slug === input.prototypeSlug);
    if (!prototype) throw new StoreError(`No prototype called "${input.prototypeSlug}".`);

    prototype.projectSlug = input.projectSlug;
    prototypeSchema.parse(prototype);
  });
}

/** "v0.10" follows "v0.9", which a string sort would get backwards. */
function nextVersion(existing: VersionRecord[]) {
  const highest = existing.reduce((top, version) => {
    const value = Number((version.label ?? version.version).replace(/^v/, ""));
    return Number.isNaN(value) ? top : Math.max(top, value);
  }, 0);
  return `v${(highest + 0.1).toFixed(1)}`;
}

/** An edit is a small step on the version it was made on: v3.4 becomes v3.4.1, then v3.4.2. */
function nextMicroVersion(existing: VersionRecord[], base: VersionRecord) {
  const root = (base.label ?? base.version).match(/^v\d+\.\d+/)![0];
  const used = new Set(existing.flatMap((version) => [version.version, version.label]));
  let micro = 1;
  while (used.has(`${root}.${micro}`)) micro++;
  return `${root}.${micro}`;
}

type VersionNotes = {
  name: string;
  slug?: string;
  /** A number chosen by hand. Left out, it is the next one after the highest. */
  version?: string;
  teamSlug?: string;
  projectSlug?: string | null;
  description?: string;
  title?: string;
  changes?: string;
  by: string;
  figmaUrl?: string;
  notionUrl?: string;
  /** Set by the server when the pushed commit holds `_source/`. */
  source?: boolean;
};

/**
 * Which prototype and version a save would become — the slug, the next
 * version number, and whether the team exists for a prototype that's new.
 * Checked before anything is written anywhere.
 */
function plan(
  document: RegistryDocument,
  input: { name: string; slug?: string; teamSlug?: string; version?: string; small?: boolean },
) {
  const slug = slugify(input.slug ?? input.name, "prototype");
  const existing = document.prototypes.find((prototype) => prototype.slug === slug);
  const mine = document.versions.filter((version) => version.prototypeSlug === slug);

  if (!existing) {
    if (!input.teamSlug) {
      throw new StoreError(`"${input.name}" is new, so it needs a team.`);
    }
    if (!document.teams.some((team) => team.slug === input.teamSlug)) {
      throw new StoreError(`No team called "${input.teamSlug}".`);
    }
  }

  let version = nextVersion(mine);
  if (input.small && mine.length) {
    const latest = mine.reduce((top, other) =>
      compareVersions(other.label ?? other.version, top.label ?? top.version) > 0 ? other : top,
    );
    version = nextMicroVersion(mine, latest);
  }
  if (input.version) {
    if (!VERSION_PATTERN.test(input.version)) {
      throw new StoreError(`"${input.version}" isn't a version number. They look like v0.8.`);
    }
    // A number is taken if it is a version's name on screen or where its
    // files are stored, so a rename can't collide with a later push.
    if (mine.some((other) => other.version === input.version || other.label === input.version)) {
      throw new StoreError(`${slug} already has ${input.version}. Versions are never replaced — pick another number, or leave it out.`);
    }
    version = input.version;
  }

  return { slug, version, existing, isLatest: mine.every((other) => compareVersions(version, other.label ?? other.version) > 0) };
}

/** Write the version record, and the prototype too if it's the first one. */
function record(document: RegistryDocument, input: VersionNotes, url: string) {
  const { slug, version, existing, isLatest } = plan(document, input);
  const person = named(input.by);
  const versionId = `${slug}-${version}`;

  const entry: VersionRecord = versionSchema.parse({
    id: versionId,
    prototypeSlug: slug,
    version,
    title: input.title?.trim() || (version === "v0.1" ? "First version" : `Version ${version}`),
    changes: input.changes?.trim() ?? "",
    author: person,
    createdAt: now(),
    url,
    ...(input.source ? { source: true } : {}),
  });
  document.versions.push(entry);

  const preview = {
    caption: input.name.trim(),
    url,
  };

  if (existing) {
    // A version numbered below the latest (filling in history) is recorded
    // but doesn't take over as the one people see.
    if (isLatest) {
      existing.preview = preview;
      existing.currentVersion = versionId;
      existing.updatedAt = now();
      // Pushing to something that was removed brings it back.
      existing.archived = false;
    }
    if (input.description?.trim()) existing.description = input.description.trim();
    if (input.figmaUrl) existing.figmaUrl = cleanLink("figma", input.figmaUrl);
    if (input.notionUrl) existing.notionUrl = cleanLink("notion", input.notionUrl);
    prototypeSchema.parse(existing);
  } else {
    const prototype: PrototypeRecord = prototypeSchema.parse({
      slug,
      teamSlug: input.teamSlug,
      projectSlug: input.projectSlug ?? null,
      name: input.name.trim(),
      description: input.description?.trim() ?? "",
      owner: person,
      preview,
      currentVersion: versionId,
      created: { by: person, at: today() },
      updatedAt: now(),
      archived: false,
      figmaUrl: input.figmaUrl ? cleanLink("figma", input.figmaUrl) : undefined,
      notionUrl: input.notionUrl ? cleanLink("notion", input.notionUrl) : undefined,
    });
    document.prototypes.push(prototype);
  }

  return { slug, version, url };
}

/**
 * Save a version.
 *
 * Creates the prototype if this is the first one. Every version is one
 * commit to the content repository and is never replaced, so every version
 * stays viewable — that is what makes the history real rather than nominal.
 *
 * The entry isn't required to be self-contained. Whatever else the folder
 * held is committed alongside it, at the same relative paths, so a local
 * reference to a stylesheet, a script, an image, or something only a
 * stylesheet itself references, still resolves once served — nothing is
 * inlined and nothing is rewritten.
 *
 * This path carries the files through the studio, so it's bound by a
 * Vercel Function's 4.5MB request limit. It's for "Add prototype" in the
 * app; /push commits to GitHub itself and uses `reserveVersion` and
 * `recordPushedVersion` instead.
 */
export async function saveVersion(
  input: VersionNotes & {
    html: ArrayBuffer | string;
    /** Every other file in the folder, at its relative path. */
    assets?: { path: string; content: ArrayBuffer }[];
  },
) {
  const { slug, version } = plan(await load(), input);

  const { entryUrl } = await commitPrototypeVersion(slug, version, [
    { path: "index.html", content: input.html },
    ...(input.assets ?? []),
  ]);

  // Pinned to the number the files went in under, even if the registry moved meanwhile.
  return mutate((document) => record(document, { ...input, slug, version }, entryUrl));
}

/**
 * Save visual edits as the next version of a prototype.
 *
 * The new version starts as a copy of the one the edits were made on, so it
 * keeps its own files and the old one is untouched. Added to it are
 * `edits.json` (what changed, and which version it was made on), a script
 * that applies it, and any replaced images; the page loads that script.
 * Edits already on the version being edited are kept underneath.
 *
 * With `variant`, the edits are not applied to the version itself: they are
 * kept as a named variant, shown only when the prototype is asked for it. A
 * variant made while looking at another one (`basedOn`) starts from that one's
 * edits.
 */
export async function saveEditedVersion(input: {
  slug: string;
  baseVersionId: string;
  edits: Edit[];
  images: { path: string; content: ArrayBuffer }[];
  by: string;
  variant?: { id: string; label: string; basedOn?: string };
}) {
  const document = await load();
  const prototype = document.prototypes.find((item) => item.slug === input.slug);
  const base = document.versions.find((item) => item.id === input.baseVersionId && item.prototypeSlug === input.slug);
  if (!prototype || !base) throw new StoreError("That version isn't in the studio any more.");
  if (!input.edits.length) throw new StoreError("There's nothing to save yet.");
  if (!input.by.trim()) throw new StoreError("Add your name so the studio knows who made these edits.");

  const mine = document.versions.filter((item) => item.prototypeSlug === input.slug);
  const { slug, version } = plan(document, { name: prototype.name, slug: input.slug, version: nextMicroVersion(mine, base) });
  const segment = versionSegment(base.version);

  const entry = await fetchPrototypeFile(slug, segment, [], null);
  if (!entry) throw new StoreError(`Couldn't read the files of ${base.label ?? base.version}.`);
  const html = await entry.text();

  const earlier = await fetchPrototypeFile(slug, segment, ["edits.json"], null);
  const before = earlier ? ((await earlier.json().catch(() => null)) as EditsFile | null) : null;
  const variants: EditVariant[] = before?.variants ?? [];
  let edits = before?.edits ?? [];
  let added: EditVariant | null = null;
  if (input.variant) {
    const { id, label, basedOn } = input.variant;
    if (!variantIdPattern.test(id) || !label.trim()) throw new StoreError("Give the variant a name.");
    if (variants.some((item) => item.id === id)) throw new StoreError("There is already a variant with that name.");
    added = { id, label: label.trim(), edits: mergeEdits(variants.find((item) => item.id === basedOn)?.edits ?? [], input.edits) };
  } else {
    edits = mergeEdits(edits, input.edits);
  }
  const allVariants = added ? [...variants, added] : variants;
  const file: EditsFile = { base: base.label ?? base.version, edits, ...(allVariants.length ? { variants: allVariants } : {}) };

  const tag = '<script src="studio-edits.js"></script>';
  const page = html.includes("studio-edits.js")
    ? html
    : /<\/body>/i.test(html)
      ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, `${tag}</body>`)
      : `${html}${tag}`;

  const { entryUrl } = await commitPrototypeVersion(
    slug,
    version,
    [
      { path: "index.html", content: page },
      { path: "studio-edits.js", content: applierScript(edits, allVariants) },
      { path: "edits.json", content: `${JSON.stringify(file, null, 2)}\n` },
      ...input.images,
    ],
    base.version,
  );

  return mutate((fresh) =>
    record(
      fresh,
      {
        name: prototype.name,
        slug,
        version,
        title: added ? `Variant: ${added.label}` : "Visual edits",
        changes: added ? `Added the variant “${added.label}”. ${describeEdits(input.edits)}`.trim() : describeEdits(input.edits),
        by: input.by,
      },
      entryUrl,
    ),
  );
}

/** The flow of the prototype's newest version, so /push can carry it forward instead of asking for it again. */
async function previousFlow(document: RegistryDocument, slug: string) {
  const mine = document.versions.filter((item) => item.prototypeSlug === slug && item.version);
  if (!mine.length) return null;
  const latest = mine.reduce((top, other) =>
    compareVersions(other.label ?? other.version, top.label ?? top.version) > 0 ? other : top,
  );
  try {
    const file = await fetchPrototypeFile(slug, versionSegment(latest.version), ["studio.json"], null);
    const flow = file ? ((await file.json()) as { flow?: { screens?: unknown[] } }).flow : null;
    return flow?.screens?.length ? { version: latest.label ?? latest.version, flow } : null;
  } catch {
    return null;
  }
}

/** The controls of the newest earlier version that has any (last 6 looked at), so /push can carry them forward. */
async function previousControls(document: RegistryDocument, slug: string) {
  const newestFirst = document.versions
    .filter((item) => item.prototypeSlug === slug && item.version)
    .sort((a, b) => compareVersions(b.label ?? b.version, a.label ?? a.version))
    .slice(0, 6);
  for (const earlier of newestFirst) {
    try {
      const file = await fetchPrototypeFile(slug, versionSegment(earlier.version), ["studio.json"], null);
      const controls = file ? ((await file.json()) as { controls?: unknown[] }).controls : null;
      if (Array.isArray(controls) && controls.length) return { version: earlier.label ?? earlier.version, controls };
    } catch {
      // An unreadable studio.json counts as having none.
    }
  }
  return null;
}

/**
 * The first half of /push: which version this will be, and where its files
 * go. Nothing is written — /push commits the files to the content
 * repository itself, then calls `recordPushedVersion`.
 */
export async function reserveVersion(input: {
  name: string;
  slug?: string;
  teamSlug?: string;
  version?: string;
  /** A small edit: v3.2 becomes v3.2.1 rather than v3.3. */
  small?: boolean;
}) {
  const document = await load();
  let planned = plan(document, input);
  // A push that committed its files but never got recorded leaves a folder
  // the registry doesn't know about; a number chosen for the user skips past
  // it, or every retry would be refused as "already in the content repository".
  for (let skipped = 0; !input.version && skipped < 20 && (await prototypeVersionExists(planned.slug, planned.version)); skipped++) {
    document.versions.push({ prototypeSlug: planned.slug, version: planned.version } as VersionRecord);
    planned = plan(document, input);
  }
  const { slug, version } = planned;
  return {
    slug,
    version,
    prefix: versionPrefix(slug, version),
    previousFlow: await previousFlow(document, slug),
    previousControls: await previousControls(document, slug),
  };
}

/**
 * The second half of /push: the files are already committed, so check the
 * commit really holds them and record the version. If someone else saved
 * this prototype in between, the version number has moved on and this
 * refuses rather than recording files under the wrong number.
 */
export async function recordPushedVersion(input: VersionNotes & { version: string; commit: string }) {
  // The number was reserved before the upload. If someone else has taken it
  // since, this refuses rather than recording files under a number that now
  // means something else.
  const { slug, version } = plan(await load(), input);

  const { entryUrl, source } = await verifyPrototypeVersion(slug, version, input.commit);
  return mutate((document) => record(document, { ...input, slug, version, source }, entryUrl));
}

/**
 * Change what a prototype is called, where it sits, its links, or whether it is
 * shown. Anything left out is left alone; a link given as empty is removed.
 *
 * "Removing" a prototype only hides it. History is never deleted: its versions
 * and files stay where they are, and pushing to it again brings it back.
 */
export async function updatePrototype(input: {
  slug: string;
  name?: string;
  teamSlug?: string;
  projectSlug?: string | null;
  figmaUrl?: string;
  notionUrl?: string;
  archived?: boolean;
}) {
  // A prototype that is only a folder on this machine, never pushed, isn't in the registry, so there is nothing there to
  // change. Archiving it is kept in its own folder (`.studio/archived.json`, read by `addWorkingCopies`), nothing is deleted.
  if (input.archived !== undefined && workingCopiesOn() && !(await load()).prototypes.some((item) => item.slug === input.slug)) {
    const folder = (() => {
      try {
        return workingFolder(input.slug);
      } catch {
        return null;
      }
    })();
    if (!folder || !existsSync(folder)) throw new StoreError(`No prototype called "${input.slug}".`);
    const archived = input.archived;
    await updateStudioFile(input.slug, "archived.json", () => ({ content: JSON.stringify({ archived }) }));
    revalidatePath("/", "layout");
    return;
  }
  // The Notion brief is also kept in the prototype's folder here (`notion` in `.studio/new.json`), which is where the agent's terminal reads it from, and is all there is
  // of it for a prototype that was never pushed. A different page makes the summary written from the old one wrong, so it goes.
  if (input.notionUrl !== undefined && workingCopiesOn()) {
    const folder = (() => {
      try {
        return workingFolder(input.slug);
      } catch {
        return null;
      }
    })();
    if (folder && existsSync(folder)) {
      const link = input.notionUrl.trim() ? cleanLink("notion", input.notionUrl) : "";
      let before = "";
      await updateStudioFile(input.slug, "new.json", (text) => {
        let note: Record<string, unknown> = {};
        try {
          note = JSON.parse(text ?? "{}") as Record<string, unknown>;
        } catch {}
        before = typeof note.notion === "string" ? note.notion : "";
        if (link) note.notion = link;
        else delete note.notion;
        return { content: JSON.stringify(note, null, 2) };
      });
      if (before !== link) await rm(join(folder, ".studio", "summary.md"), { force: true });
      if (!(await load()).prototypes.some((item) => item.slug === input.slug)) {
        revalidatePath("/", "layout");
        return;
      }
    }
  }
  return mutate((document) => {
    const prototype = document.prototypes.find((item) => item.slug === input.slug);
    if (!prototype) throw new StoreError(`No prototype called "${input.slug}".`);

    if (input.name !== undefined) {
      if (!input.name.trim()) throw new StoreError("A prototype needs a name.");
      prototype.name = input.name.trim();
    }

    if (input.teamSlug !== undefined || input.projectSlug !== undefined) {
      const teamSlug = input.teamSlug ?? prototype.teamSlug;
      if (!document.teams.some((team) => team.slug === teamSlug)) {
        throw new StoreError(`No team called "${teamSlug}".`);
      }
      // Moving to another team without choosing a project leaves it unfiled.
      const projectSlug =
        input.projectSlug !== undefined
          ? input.projectSlug
          : teamSlug === prototype.teamSlug
            ? prototype.projectSlug
            : null;
      if (projectSlug && !document.projects.some((p) => p.slug === projectSlug && p.teamSlug === teamSlug)) {
        throw new StoreError("That project isn't in that team.");
      }
      prototype.teamSlug = teamSlug;
      prototype.projectSlug = projectSlug;
    }

    if (input.figmaUrl !== undefined) {
      prototype.figmaUrl = input.figmaUrl.trim() ? cleanLink("figma", input.figmaUrl) : undefined;
    }
    if (input.notionUrl !== undefined) {
      prototype.notionUrl = input.notionUrl.trim() ? cleanLink("notion", input.notionUrl) : undefined;
    }
    if (input.archived !== undefined) prototype.archived = input.archived;

    prototypeSchema.parse(prototype);
  });
}

/**
 * Removes a page from a running prototype on this machine: its route folder (`src/app/<route>`) goes to the Trash and its
 * screen leaves the flow, so the canvas and the Pages row follow. Data files the page brought stay, as other pages may use them.
 */
export async function removePage(input: { slug: string; screenId: string }) {
  if (!workingCopiesOn()) throw new StoreError("Pages can only be deleted on the machine that has the prototype.");
  const root = workingFolder(input.slug);
  const file = join(root, "public", "studio.json");
  const studio = JSON.parse(await readFile(file, "utf8").catch(() => "{}")) as { flow?: { screens: { id: string; params?: { go?: string } }[]; edges?: { from: string; to: string }[] } };
  const screen = studio.flow?.screens.find((item) => item.id === input.screenId);
  const route = screen?.params?.go?.match(/^\/([a-z0-9]+(?:-[a-z0-9]+)*)$/)?.[1];
  if (!studio.flow || !screen || !route) throw new StoreError("That isn't a page of this prototype.");

  const folder = join(root, "src", "app", route);
  if (existsSync(folder)) {
    try {
      await moveToTrash(folder, `${input.slug}-${route}-${Date.now()}`);
    } catch {
      throw new StoreError("Couldn't move the page to the Trash. Nothing was deleted.");
    }
  }
  const screens = studio.flow.screens.filter((item) => item.id !== input.screenId);
  const next = { ...studio } as Record<string, unknown>;
  if (screens.length >= 2) {
    next.flow = { ...studio.flow, screens, edges: (studio.flow.edges ?? []).filter((edge) => edge.from !== input.screenId && edge.to !== input.screenId) };
  } else delete next.flow;
  await writeFile(file, `${JSON.stringify(next, null, 2)}\n`);
}

/**
 * Delete a prototype outright, and say what went: its folder on this machine moves to the Trash (`folder`, only where
 * the studio is running here and the caller says it has one), and if it is in the registry, its record, every version's
 * files, its comments, canvas and handoff are deleted from the content repository. This is the one thing that deletes a
 * prototype's history; Archive is the way to put it out of sight. The Trash goes first because it can be undone: if
 * the repository then fails, nothing there has been touched.
 */
export async function deletePrototype(input: { slug: string; folder?: boolean }) {
  const document = await load();
  const inRegistry = document.prototypes.some((item) => item.slug === input.slug);
  const folder = (() => {
    if (!input.folder || !workingCopiesOn()) return null;
    try {
      const path = workingFolder(input.slug);
      return existsSync(path) ? path : null;
    } catch {
      return null;
    }
  })();
  if (!inRegistry && !folder) throw new StoreError(`No prototype called "${input.slug}".`);

  if (folder) {
    await endTerminal(input.slug);
    await stopDevServer(input.slug);
    try {
      await moveToTrash(folder);
    } catch {
      throw new StoreError("Couldn't move the folder to the Trash. Nothing was deleted.");
    }
  }
  // A prototype only on this machine (never pushed) still has what its canvas and comments saved to GitHub: that goes too.
  if (inRegistry || folder) {
    try {
      await removePrototype(input.slug);
      if (inRegistry) {
        await mutate((current) => {
          current.prototypes = current.prototypes.filter((item) => item.slug !== input.slug);
          current.versions = current.versions.filter((item) => item.prototypeSlug !== input.slug);
        });
      }
      await forgetActivity(input.slug).catch(() => {});
    } catch {
      throw new StoreError(`${folder ? "The folder is in the Trash, but " : ""}the prototype couldn't be deleted from GitHub. Try again.`);
    }
  }
  revalidatePath("/", "layout");
}

/**
 * Rename a version, for people. Only the name shown changes: the files stay
 * under the number they were saved as, so every link to the version keeps
 * working.
 */
export async function renameVersion(input: { slug: string; versionId: string; label: string }) {
  return mutate((document) => {
    const target = document.versions.find(
      (version) => version.id === input.versionId && version.prototypeSlug === input.slug,
    );
    if (!target) throw new StoreError("No such version.");

    const label = input.label.trim();
    if (!VERSION_PATTERN.test(label)) {
      throw new StoreError(`"${label}" isn't a version number. They look like v0.8.`);
    }

    const taken = document.versions.some(
      (other) => other !== target && other.prototypeSlug === input.slug && (other.label ?? other.version) === label,
    );
    if (taken) throw new StoreError(`${input.slug} already has a version called ${label}.`);

    // Back to the number it was saved as is the same as no rename.
    target.label = label === target.version ? undefined : label;
    versionSchema.parse(target);
  });
}

/**
 * Take a version out, for when an update was a mistake. Its record goes and so
 * do its files and comments in the content repository, so the same number can
 * be pushed again. If it was the current version, the newest one left takes over.
 */
/** Marks a version as ready for engineering, or takes the mark back. */
export async function setReadyForDev(input: { slug: string; versionId: string; ready: boolean; by: string }) {
  return mutate((document) => {
    const target = document.versions.find((version) => version.id === input.versionId && version.prototypeSlug === input.slug);
    if (!target) throw new StoreError("No such version.");
    target.readyForDev = input.ready ? { by: input.by.trim().slice(0, 80) || "Someone", at: new Date().toISOString() } : undefined;
    versionSchema.parse(target);
  });
}

export async function deleteVersion(input: { slug: string; versionId: string }) {
  // Checked against the record first, so nothing is removed for a version that can't be.
  const document = await load();
  const found = document.versions.find((version) => version.id === input.versionId && version.prototypeSlug === input.slug);
  if (!found) throw new StoreError("No such version.");
  if (document.versions.filter((version) => version.prototypeSlug === input.slug).length < 2) {
    throw new StoreError("This is the only version, so there is nothing to go back to.");
  }
  await removePrototypeVersion(input.slug, found.version);
  return mutate((document) => {
    const prototype = document.prototypes.find((item) => item.slug === input.slug);
    const target = document.versions.find((version) => version.id === input.versionId && version.prototypeSlug === input.slug);
    if (!prototype || !target) throw new StoreError("No such version.");

    const rest = document.versions.filter((version) => version.prototypeSlug === input.slug && version !== target);
    if (!rest.length) throw new StoreError("This is the only version, so there is nothing to go back to.");

    document.versions = document.versions.filter((version) => version !== target);

    if (prototype.currentVersion === target.id) {
      const latest = rest.reduce((top, other) =>
        compareVersions(other.label ?? other.version, top.label ?? top.version) > 0 ? other : top,
      );
      prototype.currentVersion = latest.id;
      prototype.preview = { ...prototype.preview, url: latest.url };
      prototypeSchema.parse(prototype);
    }
  });
}
