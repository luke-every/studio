import "server-only";

import { readAccessRequests } from "./registry/access";
import { readDirectory } from "./registry/directory";

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * Whether a GitHub account is in the studio: someone who can open its content repository, or someone it has let in from the
 * notifications (whose invitation they may not have accepted yet). Asked with the studio's own GitHub sign-in, so the person's needs no
 * access to anything.
 */
export async function isMember(login: string): Promise<boolean> {
  const repo = process.env.STUDIO_CONTENT_REPO?.trim();
  const token = process.env.STUDIO_GITHUB_TOKEN?.trim();
  if (repo && token) {
    const response = await fetch(`https://api.github.com/repos/${repo}/collaborators/${encodeURIComponent(login)}`, {
      headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
      cache: "no-store",
    }).catch(() => null);
    if (response?.status === 204) return true;
  }
  const asked = await readAccessRequests().catch(() => []);
  return asked.some((one) => same(one.login, login) && Boolean(one.allowed));
}

/** A GitHub account as it is known in the studio: the person in the directory with that account, else one with the same name, else its own name. */
export async function studioPerson(account: { login: string; name: string; avatar: string | null }) {
  const people = await readDirectory().catch(() => []);
  const found = people.find((one) => one.github && same(one.github, account.login)) ?? people.find((one) => same(one.name, account.name));
  return { login: account.login, name: found?.name ?? account.name, avatar: found?.image ?? account.avatar };
}

/** Who a GitHub sign-in belongs to, or null if GitHub doesn't recognise it. */
export async function githubAccount(token: string) {
  const response = await fetch("https://api.github.com/user", {
    headers: { authorization: `Bearer ${token}`, accept: "application/vnd.github+json" },
    cache: "no-store",
  }).catch(() => null);
  if (!response?.ok) return null;
  const user = (await response.json()) as { login: string; name: string | null; avatar_url?: string };
  return { login: user.login, name: user.name?.trim() || user.login, avatar: user.avatar_url ?? null };
}
