import "server-only";

import { createHash } from "node:crypto";
import { unstable_cache } from "next/cache";

import { isStoreConfigured, readRegistryDocument, REGISTRY_TAG, type RegistryDocument } from "./store";
import { contentRepoUrl, isContentRepoConfigured } from "./github";
import { versionSegment } from "./version";
import { linkProblem } from "@/lib/links";
import { workingCopiesOn } from "@/lib/local-mode";
import { readStudioFile, WORKING_VERSION, workingCopies } from "./local-prototypes";
import { aliased } from "./people";
import { prototypeSchema, teamsFileSchema, versionSchema } from "./schema";
import type { Person, Project, Prototype, PrototypeVersion, RegistrySnapshot, Team } from "./types";
import { InfraError } from "./errors";
import { registryCache } from "./registry-cache";

/**
 * Reading the registry.
 *
 * From the content repository when it is configured, which is everywhere
 * that matters, and from the files in `registry/` otherwise — enough to run the interface
 * locally without a store.
 *
 * Everything is validated on the way in. Invalid data throws rather than
 * being repaired: a studio that quietly shows the wrong history is worse
 * than one that will not start.
 */

/**
 * The seed.
 *
 * The teams that ship with the repository. Used when the store has nothing
 * in it yet — which is how a fresh studio comes up with somewhere to put a
 * prototype, rather than refusing the first push for want of a team — and
 * when there is no store at all, so the interface can be worked on locally.
 */
export async function readSeed(): Promise<RegistryDocument> {
  const { readFile, readdir } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const root = join(process.cwd(), "registry");

  const readJson = async (path: string) => JSON.parse(await readFile(path, "utf8"));

  const { teams, projects } = teamsFileSchema.parse(await readJson(join(root, "teams.json")));
  const prototypesRoot = join(root, "prototypes");

  // An empty seed has no prototypes directory to trace into the deployment,
  // which is normal rather than a failure.
  const slugs = await readdir(prototypesRoot, { withFileTypes: true })
    .then((entries) => entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name))
    .catch(() => [] as string[]);

  const document: RegistryDocument = { teams, projects, prototypes: [], versions: [] };

  for (const slug of slugs) {
    const dir = join(prototypesRoot, slug);
    document.prototypes.push(prototypeSchema.parse(await readJson(join(dir, "prototype.json"))));
    const files = (await readdir(join(dir, "versions"))).filter((name) => name.endsWith(".json"));
    for (const file of files) {
      document.versions.push(versionSchema.parse(await readJson(join(dir, "versions", file))));
    }
  }

  return document;
}

/** The registry, and a short fingerprint of what is saved in it (working copies left out: they are this machine's, not a change anyone made). */
export async function loadRegistry(): Promise<{ document: RegistryDocument; stamp: string }> {
  // An empty studio and a broken one look identical to somebody using it,
  // so a read that fails is thrown rather than quietly returning nothing.
  const raw = isStoreConfigured() ? ((await readRegistryDocument()) ?? (await readSeed())) : await readSeed();

  const document: RegistryDocument = {
    teams: raw.teams.map((team) => teamsFileSchema.shape.teams.element.parse(team)),
    projects: raw.projects.map((project) =>
      teamsFileSchema.shape.projects.element.parse(project),
    ),
    prototypes: raw.prototypes.map((prototype) => prototypeSchema.parse(prototype)),
    versions: raw.versions.map((version) => versionSchema.parse(version)),
  };

  const stamp = createHash("sha1").update(JSON.stringify(document)).digest("base64url").slice(0, 12);
  await addWorkingCopies(document);

  const problems = checkRelationships(document);
  if (problems.length > 0) {
    throw new InfraError(
      `Registry is invalid:\n${problems.map((problem) => `  • ${problem}`).join("\n")}`,
    );
  }

  return { document, stamp };
}

/** The name and team chosen in the studio's New prototype dialog (`.studio/new.json`), and whether it has been archived (`.studio/archived.json`: a prototype never pushed has no registry entry to say so). */
async function madeHere(slug: string) {
  const read = async (name: "new.json" | "archived.json") => {
    try {
      return JSON.parse((await readStudioFile(slug, name)) ?? "") as { name?: unknown; team?: unknown; archived?: unknown; notion?: unknown };
    } catch {
      return {};
    }
  };
  const [made, kept, summary] = await Promise.all([read("new.json"), read("archived.json"), readStudioFile(slug, "summary.md")]);
  // The Notion brief given for it, and what its agent wrote from the page (the description, until it is pushed with one).
  const notion = typeof made.notion === "string" && !linkProblem("notion", made.notion) ? made.notion : undefined;
  return { name: typeof made.name === "string" ? made.name : undefined, team: typeof made.team === "string" ? made.team : undefined, archived: kept.archived === true, notion, summary: summary?.trim() || undefined };
}

/** On this machine, the built folders in ~/Library/Studio/workspace/prototypes, as prototypes of their own (see `local-prototypes.ts`). A prototype the registry already has gets the working copy as one more version, `v0.0`, which opens by default while its dev server is running. */
async function addWorkingCopies(document: RegistryDocument) {
  const team = document.teams.find((item) => !item.archived);
  if (!team) return;
  for (const { slug, builtAt, live, port, qa, blank, made: startedHere } of await workingCopies()) {
    // A prototype started from the studio keeps the name and team it was given there.
    const made = await madeHere(slug);
    const home = document.teams.find((item) => item.slug === made.team && !item.archived) ?? team;
    const existing = document.prototypes.find((item) => item.slug === slug);
    const known = !!existing;
    // With the content repository connected, what isn't running is read from there: the latest push, not a stale build. A prototype made here that has not been pushed has nothing there to read,
    // so it stays as the folder it is: leaving it out is how a project went missing the moment its server stopped.
    if (!live && !blank && isContentRepoConfigured() && (known || !startedHere)) continue;
    const id = `${slug}-${WORKING_VERSION}`;
    const at = builtAt.toISOString();
    // The working copy is the prototype's own owner's, not the team lead's: otherwise one person shows up twice, under two logins.
    const author = existing?.owner ?? home.lead;
    if (known && document.versions.some((item) => item.id === id || (item.prototypeSlug === slug && item.version === WORKING_VERSION))) continue;
    if (!known) document.prototypes.push(
      prototypeSchema.parse({
        slug,
        teamSlug: home.slug,
        name: qa ?? made.name ?? slug.replace(/-/g, " ").replace(/^./, (letter) => letter.toUpperCase()),
        // A branch being checked is kept out of the feed and the teams, like an archived prototype, and opened from Design QA.
        archived: qa !== undefined || made.archived,
        description: made.summary ?? (qa
          ? `A design QA of ${qa}.`
          : blank
          ? "A canvas, with no prototype in it yet."
          : live
          ? "Running on this Mac, so a change shows as soon as you save it."
          : "Built on this Mac, so a rebuild is all it takes to see a change."),
        ...(made.notion ? { notionUrl: made.notion } : {}),
        owner: home.lead,
        preview: { caption: slug },
        currentVersion: id,
        created: { by: home.lead, at: at.slice(0, 10) },
        updatedAt: at,
      }),
    );
    document.versions.push(
      versionSchema.parse({
        id,
        prototypeSlug: slug,
        version: WORKING_VERSION,
        title: blank ? "Canvas" : live ? "Live" : "Working copy",
        changes: blank ? "Only a canvas so far." : live ? "The dev server running in the folder, as it is now." : "What is in the folder's last build.",
        author,
        createdAt: at,
        // No address is what makes a version canvas-only: there is nothing to serve.
        url: blank ? undefined : `/p/${slug}/v0-0`,
        blank: blank || undefined,
        live: live || undefined,
        liveUrl: live && port ? `http://localhost:${port}` : undefined,
      }),
    );
    // A dev server that is running is what is being worked on, so it is what opens.
    if (live) {
      const prototype = document.prototypes.find((item) => item.slug === slug);
      if (prototype) prototype.currentVersion = id;
    }
  }
}

/** Relationships the schemas cannot express. */
export function checkRelationships(data: RegistryDocument): string[] {
  const problems: string[] = [];
  const teamSlugs = new Set(data.teams.map((team) => team.slug));
  const projectSlugs = new Set(data.projects.map((project) => project.slug));

  for (const project of data.projects) {
    if (!teamSlugs.has(project.teamSlug)) {
      problems.push(`Project ${project.slug} references unknown team "${project.teamSlug}"`);
    }
  }

  for (const prototype of data.prototypes) {
    if (!teamSlugs.has(prototype.teamSlug)) {
      problems.push(`Prototype ${prototype.slug} references unknown team "${prototype.teamSlug}"`);
    }
    if (prototype.projectSlug && !projectSlugs.has(prototype.projectSlug)) {
      problems.push(
        `Prototype ${prototype.slug} is filed into unknown project "${prototype.projectSlug}"`,
      );
    }

    const mine = data.versions.filter((version) => version.prototypeSlug === prototype.slug);
    if (mine.length === 0) problems.push(`Prototype ${prototype.slug} has no versions`);
    if (!mine.some((version) => version.id === prototype.currentVersion)) {
      problems.push(
        `Prototype ${prototype.slug} points at unknown version "${prototype.currentVersion}"`,
      );
    }

    const seen = new Set<string>();
    for (const version of mine) {
      if (seen.has(version.version)) {
        problems.push(`Version ${version.version} is used twice in ${prototype.slug}`);
      }
      seen.add(version.version);
    }
  }

  return problems;
}

async function buildRegistry(): Promise<RegistrySnapshot> {
  const { document: data, stamp } = await loadRegistry();

  const teams: Team[] = data.teams.map((team) => ({
    slug: team.slug,
    name: team.name,
    remit: team.remit,
    description: team.description,
    lead: aliased(team.lead),
    members: team.members.map(aliased),
    createdBy: aliased(team.created.by),
    createdAt: team.created.at,
    archived: team.archived,
  }));

  const projects: Project[] = data.projects.map((project) => ({
    slug: project.slug,
    teamSlug: project.teamSlug,
    name: project.name,
    createdBy: aliased(project.created.by),
    createdAt: project.created.at,
  }));

  const prototypes: Prototype[] = data.prototypes.map((record) => {
    const versions: PrototypeVersion[] = data.versions
      .filter((version) => version.prototypeSlug === record.slug)
      .sort((a, b) => compareVersions(b.label ?? b.version, a.label ?? a.version))
      .map((version) => ({
        id: version.id,
        version: version.label ?? version.version,
        key: version.version,
        title: version.title,
        changes: version.changes,
        author: aliased(version.author),
        createdAt: version.createdAt,
        // Served from the studio rather than straight from the store: the
        // store sends HTML as a download, which no frame can show.
        url: version.url ? servedPath(record.slug, version.version) : undefined,
        fileUrl: version.url,
        source: version.source,
        live: version.live,
        liveUrl: version.liveUrl,
        blank: version.blank,
        readyForDev: version.readyForDev,
      }));

    const current = versions.find((version) => version.id === record.currentVersion) ?? versions[0];


    return {
      slug: record.slug,
      teamSlug: record.teamSlug,
      projectSlug: record.projectSlug,
      name: record.name,
      description: record.description,
      owner: aliased(record.owner),
      preview: {
        ...record.preview,
        url: current?.url ?? undefined,
      },
      versions,
      current,
      createdBy: aliased(record.created.by),
      createdAt: record.created.at,
      updatedAt: record.updatedAt,
      archived: record.archived,
      figmaUrl: record.figmaUrl,
      notionUrl: record.notionUrl,
      repositoryPath: record.repositoryPath,
    };
  });

  const seen = new Map<string, Person>();
  const note = (person: Person) => seen.set(person.login, person);
  teams.forEach((team) => {
    note(team.lead);
    team.members.forEach(note);
  });
  prototypes.forEach((prototype) => {
    note(prototype.owner);
    prototype.versions.forEach((version) => note(version.author));
  });

  return {
    stamp,
    repoUrl: contentRepoUrl(),
    people: [...seen.values()].sort((a, b) => a.name.localeCompare(b.name)),
    teams,
    projects,
    prototypes,
  };
}

/**
 * In production, one read shared by every page that is made and every check for changes, until the registry is written
 * (a write clears the tag) — so a save costs one GitHub read, not one per page. The five minutes only matter if
 * registry.json is ever changed on GitHub by hand.
 */
const sharedRegistry = unstable_cache(buildRegistry, ["registry-snapshot"], { tags: [REGISTRY_TAG], revalidate: 300 });

/** How long, on this machine, a read of the registry is used as it is before the next one is started behind it. */
const STALE_MS = 5_000;

/**
 * The registry. Built and prerendered, it is read fresh, once. On this machine every page is made when it is asked for, and
 * reading the content repository and the working copies each time is most of the wait before the feed shows. So the last
 * read is answered at once, and once it is a few seconds old the next one is started behind it: a refresh shows what was
 * read last, and the one after it what has changed since. Anything that changes the registry forgets it (`forgetRegistry`).
 */
export async function readRegistry(): Promise<RegistrySnapshot> {
  // A build of the Mac app is production too, but its registry moves with working copies and dev servers: read as in development.
  if (process.env.NODE_ENV === "production" && !workingCopiesOn()) return sharedRegistry();

  const refresh = () => {
    const generation = registryCache.generation;
    return (registryCache.refreshing ??= buildRegistry()
      .then((snapshot) => {
        if (generation !== registryCache.generation) return;
        registryCache.snapshot = snapshot;
        registryCache.at = Date.now();
      })
      .catch(() => {})
      .finally(() => {
        registryCache.refreshing = null;
      }));
  };

  if (!registryCache.snapshot) {
    // Nothing kept yet, or something has just changed it: this one is waited for. An error is thrown, as it always was.
    const generation = registryCache.generation;
    const snapshot = await buildRegistry();
    if (generation === registryCache.generation) {
      registryCache.snapshot = snapshot;
      registryCache.at = Date.now();
    }
    return snapshot;
  }
  if (Date.now() - registryCache.at > STALE_MS) void refresh();
  return registryCache.snapshot;
}

/** Where a version is served from. Paths use v0-2 so a dot never needs escaping. */
export function servedPath(slug: string, version: string) {
  return `/p/${slug}/${versionSegment(version)}`;
}

/** "v0.10" is after "v0.9", which a string sort would get backwards. */
export function compareVersions(a: string, b: string) {
  const parse = (value: string) => {
    const [major, minor, micro = 0] = value.replace(/^v/, "").split(".").map(Number);
    return [major, minor, micro];
  };
  const [x, y] = [parse(a), parse(b)];
  return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
}
