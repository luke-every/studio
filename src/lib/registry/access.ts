import "server-only";

import { CONVENTIONS_REPO } from "@/lib/conventions";

import { readStoreFileShared, updateStoreFile } from "./store";

/**
 * Who has asked, from the Mac app's setup, to be let into the studio's repositories (the prototypes and the conventions), beside the
 * people directory. Asking is recorded by the deployed studio, for anyone signed in to GitHub who knows the password; allowing is done
 * from the notifications with the allower's own GitHub sign-in, so only someone GitHub lets add people to them can let anyone in. The
 * person's app accepts the invitations by itself.
 */
const PATH = "people/access.json";

export type AccessRequest = { login: string; name: string; at: string; allowed?: string };

const parse = (text: string | null) => (text ? (JSON.parse(text) as AccessRequest[]) : []);
const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

export const readAccessRequests = async () => parse(await readStoreFileShared(PATH));

/** Records an ask, or asks again (a request already allowed is asked afresh: the invitations may have lapsed). */
export const askAccess = (login: string, name: string) =>
  updateStoreFile(PATH, (text) => {
    const all = parse(text).filter((one) => !same(one.login, login));
    all.push({ login, name: name || login, at: new Date().toISOString() });
    return { content: JSON.stringify(all), message: `${login} asks to join the studio` };
  });

/** The repositories a person is let into. */
const repositories = () => [process.env.STUDIO_CONTENT_REPO?.trim(), CONVENTIONS_REPO].filter((repo): repo is string => Boolean(repo));

/** Invites them to each repository, with this studio's GitHub sign-in, then marks the ask allowed. */
export async function allowAccess(login: string) {
  const token = process.env.STUDIO_GITHUB_TOKEN?.trim();
  if (!token) throw new Error("This studio isn't signed in to GitHub, so it can't let anyone in.");
  for (const repo of repositories()) {
    const response = await fetch(`https://api.github.com/repos/${repo}/collaborators/${encodeURIComponent(login)}`, {
      method: "PUT",
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json", "content-type": "application/json" },
      body: JSON.stringify({ permission: "push" }),
      cache: "no-store",
    });
    if (response.status === 403 || response.status === 404) {
      throw new Error("Only whoever owns the studio's repositories on GitHub can let people in, from their own Studio app.");
    }
    if (!response.ok) throw new Error(`GitHub didn't send the invitation (${response.status}). Try again.`);
  }
  await updateStoreFile(PATH, (text) => {
    const all = parse(text).map((one) => (same(one.login, login) ? { ...one, allowed: new Date().toISOString() } : one));
    return { content: JSON.stringify(all), message: `Let ${login} into the studio` };
  });
}
