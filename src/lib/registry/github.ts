import "server-only";

import { workingCopiesOn } from "@/lib/local-mode";
import { WORKING_SEGMENT, workingFile } from "./local-prototypes";
import { versionSegment } from "./version";
import { InfraError } from "./errors";

/**
 * The content repository.
 *
 * A prototype's own files — never the registry, which stays on Blob — live
 * as one commit per version in a dedicated GitHub repository, written
 * through the Git Data API rather than a local `git` checkout: a blob per
 * file, one tree, one commit, move the branch ref. No clone, no working
 * tree, and nothing here ever touches this application's own repository or
 * its deploy pipeline — a prototype push must never rebuild the studio.
 *
 * A version is checked for existence before it's written and never
 * replaced, the same guarantee the store gave before — except the history
 * this leaves behind is real, inspectable git history rather than a
 * nominal one.
 */

const API = "https://api.github.com";

type Config = { token: string; owner: string; name: string; branch: string };

function config(): Config | null {
  const token = process.env.STUDIO_GITHUB_TOKEN?.trim();
  const repo = process.env.STUDIO_CONTENT_REPO?.trim();
  const branch = process.env.STUDIO_CONTENT_BRANCH?.trim() || "main";
  if (!token || !repo) return null;

  const [owner, name] = repo.split("/");
  if (!owner || !name) return null;

  return { token, owner, name, branch };
}

/** Where the content repository's files can be browsed on GitHub, or null if none is connected. */
export function contentRepoUrl() {
  const cfg = config();
  return cfg ? `https://github.com/${cfg.owner}/${cfg.name}/tree/${cfg.branch}` : null;
}

export function isContentRepoConfigured() {
  return config() !== null;
}

function requireConfig(): Config {
  const cfg = config();
  if (!cfg) {
    throw new InfraError(
      "No content repository is connected. Set STUDIO_GITHUB_TOKEN and STUDIO_CONTENT_REPO in Vercel.",
    );
  }
  return cfg;
}

/** Where a version's files sit inside the content repository. */
export function versionPrefix(slug: string, version: string) {
  return `p/${slug}/${versionSegment(version)}`;
}

function rawEntryUrl(cfg: Config, commitSha: string, prefix: string) {
  return `https://raw.githubusercontent.com/${cfg.owner}/${cfg.name}/${commitSha}/${prefix}/index.html`;
}

/**
 * The content repository, for /push to commit to directly.
 *
 * A Vercel Function can't take a request body over 4.5MB, so a prototype's
 * files never pass through the studio on their way in: /push writes them to
 * GitHub itself and the studio only records the version afterwards. Handed
 * out behind the studio password, which already authorises writing a
 * prototype — the token is scoped to the content repository and nothing
 * else, so it grants nothing that password didn't.
 */
export function contentRepoAccess() {
  const cfg = requireConfig();
  return { token: cfg.token, owner: cfg.owner, repo: cfg.name, branch: cfg.branch };
}

/**
 * With no repository connected, `next dev` serves a version's files from
 * `.local/p/<slug>/<version>/` — the same folder layout, on this machine.
 */
async function readLocalFile(slug: string, versionSegment: string, path: string[]) {
  const { readFile } = await import("node:fs/promises");
  const { join } = await import("node:path");
  const file = join(process.cwd(), ".local", "p", slug, versionSegment, ...(path.length ? path : ["index.html"]));
  const bytes = await readFile(file).catch(() => null);
  return bytes ? new Response(new Uint8Array(bytes)) : null;
}

/**
 * One file of a pushed version, straight from the content repository.
 *
 * Read by its path on the branch rather than through the registry. A
 * prototype is often a hundred files and a video is dozens of range
 * requests; looking each one up in the registry first cost two Blob
 * operations per file, which rate-limited some of them and then exhausted
 * the store entirely. Versions are never replaced, so the branch path
 * always holds exactly what was pushed — nothing needs looking up.
 *
 * Authenticated, which gives the higher rate limit and means the content
 * repository can be private. Returns null when the file isn't there, so a
 * version from before the move to GitHub can still be found another way.
 */
export async function fetchPrototypeFile(
  slug: string,
  versionSegment: string,
  path: string[],
  range: string | null,
): Promise<Response | null> {
  if (!/^[a-z0-9-]+$/.test(slug) || !/^v\d+-\d+(?:-\d+)?$/.test(versionSegment)) return null;
  if (path.some((segment) => !segment || segment === "." || segment === "..")) return null;

  // A working copy (v0.0) is on this machine: what its folder has built is what it is, whether or not a content repository is connected (which never has a v0.0).
  if (versionSegment === WORKING_SEGMENT && workingCopiesOn()) {
    const local = await workingFile(slug, path);
    if (local) return local;
  }
  const cfg = config();
  if (!cfg) {
    if (process.env.NODE_ENV === "production") return null;
    return readLocalFile(slug, versionSegment, path);
  }

  const file = (path.length ? path : ["index.html"]).map(encodeURIComponent).join("/");
  const response = await fetch(
    `https://raw.githubusercontent.com/${cfg.owner}/${cfg.name}/${cfg.branch}/p/${slug}/${versionSegment}/${file}`,
    {
      headers: { authorization: `Bearer ${cfg.token}`, ...(range ? { range } : {}) },
      cache: "no-store",
    },
  );
  return response.ok ? response : null;
}

async function entryExists(cfg: Config, prefix: string) {
  const found = await fetch(`${API}/repos/${cfg.owner}/${cfg.name}/contents/${prefix}/index.html?ref=${cfg.branch}`, {
    headers: { authorization: `Bearer ${cfg.token}`, accept: "application/vnd.github+json" },
    cache: "no-store",
  });
  return found.ok;
}

/** Whether the content repository already holds files for this version, recorded in the registry or not. */
export async function prototypeVersionExists(slug: string, version: string) {
  const cfg = config();
  if (!cfg || !/^[a-z0-9-]+$/.test(slug) || !/^v\d+[.-]\d+(?:[.-]\d+)?$/.test(version)) return false;
  return entryExists(cfg, versionPrefix(slug, version));
}

/**
 * Confirm a commit /push made really holds this version, before the
 * registry points at it. The registry never records a version whose files
 * aren't there.
 */
export async function verifyPrototypeVersion(
  slug: string,
  version: string,
  commitSha: string,
): Promise<{ entryUrl: string; source: boolean }> {
  const cfg = requireConfig();
  if (!/^[0-9a-f]{40}$/.test(commitSha)) {
    throw new Error("That isn't a commit.");
  }

  const prefix = versionPrefix(slug, version);
  const found = await fetch(
    `${API}/repos/${cfg.owner}/${cfg.name}/contents/${prefix}/index.html?ref=${commitSha}`,
    { headers: { authorization: `Bearer ${cfg.token}`, accept: "application/vnd.github+json" } },
  );
  if (!found.ok) {
    throw new Error(`Commit ${commitSha.slice(0, 7)} has no ${prefix}/index.html.`);
  }

  // A Next app is pushed with its source beside the built site; "Open in GitHub" goes straight to it.
  const source = await fetch(
    `${API}/repos/${cfg.owner}/${cfg.name}/contents/${prefix}/_source/package.json?ref=${commitSha}`,
    { headers: { authorization: `Bearer ${cfg.token}`, accept: "application/vnd.github+json" } },
  );

  return { entryUrl: rawEntryUrl(cfg, commitSha, prefix), source: source.ok };
}

async function api(path: string, cfg: Config, init: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${cfg.token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      ...(init.body ? { "content-type": "application/json" } : {}),
      ...init.headers,
    },
  });
  if (!response.ok) {
    const body = await response.text().catch(() => "");
    throw Object.assign(
      new InfraError(`GitHub ${init.method ?? "GET"} ${path} failed (${response.status}): ${body.slice(0, 300)}`),
      { status: response.status },
    );
  }
  return response.json();
}

/**
 * A file at the root of the content repository, as text. Null when it isn't
 * there yet. Read through the contents API so it is never a stale CDN copy.
 */
export async function readRepoFile(path: string): Promise<string | null> {
  const cfg = requireConfig();
  const url = `${API}/repos/${cfg.owner}/${cfg.name}/contents/${path}?ref=${cfg.branch}`;
  // What was read last, with its ETag: asked again with `If-None-Match`, an unchanged file answers 304, which GitHub doesn't count against
  // the hour's allowance. Everything that polls (the registry's stamp, comments, the bell) reads through here, so this is where it is saved.
  const kept = etags.get(url);
  const response = await fetch(
    url,
    // No `cache` option, on purpose. Next doesn't cache a fetch by default, so
    // this is read fresh whenever a page is generated — but `cache: "no-store"`
    // would also opt every page that reads the registry out of prerendering,
    // and turn each navigation into a server round trip.
    { headers: { authorization: `Bearer ${cfg.token}`, accept: "application/vnd.github.raw+json", ...(kept ? { "if-none-match": kept.etag } : {}) } },
  );
  if (response.status === 304 && kept) return kept.text;
  if (response.status === 404) {
    etags.delete(url);
    return null;
  }
  if (!response.ok) throw new InfraError(`Could not read ${path} (${response.status}).`);
  const text = await response.text();
  const etag = response.headers.get("etag");
  if (etag) {
    // Oldest out first, so a long-running server doesn't keep every file it has ever read.
    if (etags.size >= ETAGS_KEPT) etags.delete(etags.keys().next().value!);
    etags.set(url, { etag, text });
  }
  return text;
}

const ETAGS_KEPT = 200;
const etags = new Map<string, { etag: string; text: string }>();

/** A write lost a race: the file changed after it was read. */
export class RepoConflict extends Error {}

/**
 * A file and the sha it had when read, for a write that has to build on
 * exactly that. Null when it isn't there yet. The contents API only inlines
 * files up to 1MB; past that the text is fetched raw.
 */
export async function readRepoFileWithSha(path: string): Promise<{ text: string; sha: string } | null> {
  const cfg = requireConfig();
  const url = `/repos/${cfg.owner}/${cfg.name}/contents/${path}`;
  const response = await fetch(`${API}${url}?ref=${cfg.branch}`, {
    headers: { authorization: `Bearer ${cfg.token}`, accept: "application/vnd.github+json" },
    cache: "no-store",
  });
  if (response.status === 404) return null;
  if (!response.ok) throw new InfraError(`Could not read ${path} (${response.status}).`);
  const file = (await response.json()) as { sha: string; content: string; encoding: string };
  if (file.encoding === "base64") return { text: Buffer.from(file.content, "base64").toString("utf8"), sha: file.sha };
  const raw = await fetch(`${API}${url}?ref=${file.sha}`, {
    headers: { authorization: `Bearer ${cfg.token}`, accept: "application/vnd.github.raw+json" },
    cache: "no-store",
  });
  if (!raw.ok) throw new InfraError(`Could not read ${path} (${raw.status}).`);
  return { text: await raw.text(), sha: file.sha };
}

/**
 * Create or replace one file with one commit. `sha` is the sha of the copy
 * this change was made from (none for a new file): if somebody else's write
 * landed since, GitHub refuses and this throws RepoConflict rather than
 * overwriting it.
 */
export async function writeRepoFile(path: string, content: string, message: string, sha?: string) {
  const cfg = requireConfig();
  try {
    await api(`/repos/${cfg.owner}/${cfg.name}/contents/${path}`, cfg, {
      method: "PUT",
      body: JSON.stringify({ message, content: toBase64(content), branch: cfg.branch, sha }),
    });
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 409 || status === 422) {
      throw new RepoConflict("Somebody saved at the same moment. Try again.", { cause: error });
    }
    throw error;
  }
}

function toBase64(content: ArrayBuffer | string): string {
  const bytes = typeof content === "string" ? new TextEncoder().encode(content) : new Uint8Array(content);
  return Buffer.from(bytes).toString("base64");
}

/**
 * Commit every file of one version in a single commit. Returns the raw URL
 * the entry (`index.html`) is served from; sibling files are reached by
 * substituting the path in that same URL — nothing else needs to know the
 * commit this landed in.
 */
export async function commitPrototypeVersion(
  slug: string,
  version: string,
  files: { path: string; content: ArrayBuffer | string }[],
  /**
   * Start from another version's files: every file of it is carried over at
   * the same path unless `files` replaces it. In git that is a tree entry
   * pointing at the same blob, so nothing is downloaded or uploaded again.
   */
  from?: string,
): Promise<{ entryUrl: string }> {
  const cfg = config();
  if (!cfg) {
    if (process.env.NODE_ENV === "production") requireConfig();
    return commitLocalVersion(slug, version, files, from);
  }
  const prefix = versionPrefix(slug, version);

  if (await entryExists(cfg, prefix)) {
    throw new Error(`${version} of ${slug} already exists. Versions are never replaced.`);
  }

  const ref = await api(`/repos/${cfg.owner}/${cfg.name}/git/ref/heads/${cfg.branch}`, cfg);
  const baseCommitSha = ref.object.sha as string;
  const baseCommit = await api(`/repos/${cfg.owner}/${cfg.name}/git/commits/${baseCommitSha}`, cfg);
  const baseTreeSha = baseCommit.tree.sha as string;

  const replaced = new Set(files.map((file) => file.path));
  const carried: { path: string; mode: string; type: string; sha: string }[] = [];
  if (from) {
    const base = await api(
      `/repos/${cfg.owner}/${cfg.name}/git/trees/${cfg.branch}:${versionPrefix(slug, from)}?recursive=1`,
      cfg,
    );
    if (base.truncated) throw new Error(`${from} of ${slug} has too many files to copy.`);
    for (const entry of base.tree as { path: string; mode: string; type: string; sha: string }[]) {
      if (entry.type === "blob" && !replaced.has(entry.path)) {
        carried.push({ path: `${prefix}/${entry.path}`, mode: entry.mode, type: "blob", sha: entry.sha });
      }
    }
  }

  const written = await Promise.all(
    files.map(async (file) => {
      const blob = await api(`/repos/${cfg.owner}/${cfg.name}/git/blobs`, cfg, {
        method: "POST",
        body: JSON.stringify({ content: toBase64(file.content), encoding: "base64" }),
      });
      return { path: `${prefix}/${file.path}`, mode: "100644", type: "blob", sha: blob.sha as string };
    }),
  );

  const newTree = await api(`/repos/${cfg.owner}/${cfg.name}/git/trees`, cfg, {
    method: "POST",
    body: JSON.stringify({ base_tree: baseTreeSha, tree: [...carried, ...written] }),
  });

  const commit = await api(`/repos/${cfg.owner}/${cfg.name}/git/commits`, cfg, {
    method: "POST",
    body: JSON.stringify({
      message: from ? `Edit ${slug} ${from} as ${version}` : `Push ${slug} ${version}`,
      tree: newTree.sha,
      parents: [baseCommitSha],
    }),
  });

  await api(`/repos/${cfg.owner}/${cfg.name}/git/refs/heads/${cfg.branch}`, cfg, {
    method: "PATCH",
    body: JSON.stringify({ sha: commit.sha }),
  });

  return { entryUrl: rawEntryUrl(cfg, commit.sha as string, prefix) };
}

/**
 * Delete a version's files, and what was left on it (its comments, its canvas, its handoff), from the content
 * repository in one commit, so the number can be pushed again clean. A version that is already gone is not an error.
 */
export async function removePrototypeVersion(slug: string, version: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("That isn't a prototype.");
  const prefix = versionPrefix(slug, version);
  const commentsPath = `comments/${slug}/${versionSegment(version)}.json`;
  const canvasPath = `canvas/${slug}/${versionSegment(version)}.json`;
  const handoffPath = `handoff/${slug}/${versionSegment(version)}.json`;
  const cfg = config();
  if (!cfg) {
    if (process.env.NODE_ENV === "production") requireConfig();
    const { rm } = await import("node:fs/promises");
    const { join } = await import("node:path");
    const local = join(process.cwd(), ".local");
    await rm(join(local, "p", slug, versionSegment(version)), { recursive: true, force: true });
    await rm(join(local, commentsPath), { force: true });
    return;
  }

  await removeFromRepo(cfg, `Remove ${slug} ${version}`, [prefix, commentsPath, canvasPath, handoffPath]);
}

/**
 * Takes folders and files out of the content repository in one commit; any that aren't there are skipped. A folder goes
 * as one tree entry set to null, however many files it holds.
 */
async function removeFromRepo(cfg: Config, message: string, paths: string[]) {
  const repo = `/repos/${cfg.owner}/${cfg.name}`;
  const entryAt = async (path: string) => {
    const at = path.lastIndexOf("/");
    const listing = await api(`${repo}/git/trees/${cfg.branch}:${path.slice(0, at)}`, cfg).catch((error: { status?: number }) => {
      if (error.status === 404) return null;
      throw error;
    });
    const entry = ((listing?.tree ?? []) as { path: string; mode: string; type: string }[]).find((item) => item.path === path.slice(at + 1));
    return entry && { ...entry, path };
  };
  const gone = (await Promise.all(paths.map(entryAt))).filter((entry) => !!entry);
  if (!gone.length) return;

  const ref = await api(`${repo}/git/ref/heads/${cfg.branch}`, cfg);
  const baseCommitSha = ref.object.sha as string;
  const baseCommit = await api(`${repo}/git/commits/${baseCommitSha}`, cfg);
  const newTree = await api(`${repo}/git/trees`, cfg, {
    method: "POST",
    body: JSON.stringify({ base_tree: baseCommit.tree.sha, tree: gone.map((entry) => ({ path: entry.path, mode: entry.mode, type: entry.type, sha: null })) }),
  });
  const commit = await api(`${repo}/git/commits`, cfg, {
    method: "POST",
    body: JSON.stringify({ message, tree: newTree.sha, parents: [baseCommitSha] }),
  });
  await api(`${repo}/git/refs/heads/${cfg.branch}`, cfg, { method: "PATCH", body: JSON.stringify({ sha: commit.sha }) });
}

/** Everything the content repository holds for a prototype but its record in the registry: every version's files, its comments, canvas and handoff. */
export async function removePrototype(slug: string) {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("That isn't a prototype.");
  // Everything the studio keeps under a prototype's name: its versions' files, and what is said, drawn, handed off, written and asked about it.
  const paths = [`p/${slug}`, `comments/${slug}`, `canvas/${slug}`, `handoff/${slug}`, `content/${slug}`, `reviews/${slug}.json`, `copy-requests/${slug}.json`, `process/${slug}.json`];
  const cfg = config();
  if (!cfg) {
    if (process.env.NODE_ENV === "production") requireConfig();
    const { rm } = await import("node:fs/promises");
    const { join } = await import("node:path");
    for (const path of paths) await rm(join(process.cwd(), ".local", path), { recursive: true, force: true });
    return;
  }
  await removeFromRepo(cfg, `Remove ${slug}`, paths);
}

/**
 * Without a repository, `next dev` keeps a version's files in
 * `.local/p/<slug>/<version>/`, copying the version it starts from.
 */
async function commitLocalVersion(
  slug: string,
  version: string,
  files: { path: string; content: ArrayBuffer | string }[],
  from?: string,
): Promise<{ entryUrl: string }> {
  const { cp, mkdir, access, writeFile } = await import("node:fs/promises");
  const { dirname, join } = await import("node:path");
  const root = join(process.cwd(), ".local", "p", slug);
  const folder = join(root, versionSegment(version));

  if (await access(folder).then(() => true, () => false)) {
    throw new Error(`${version} of ${slug} already exists. Versions are never replaced.`);
  }
  if (from) await cp(join(root, versionSegment(from)), folder, { recursive: true });
  for (const file of files) {
    const target = join(folder, file.path);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, typeof file.content === "string" ? file.content : new Uint8Array(file.content));
  }
  return { entryUrl: `/p/${slug}/${versionSegment(version)}` };
}
