/**
 * Who is signed in to the studio: their GitHub account, in a cookie signed with the studio's key. Web Crypto, not node:crypto, because the
 * middleware that checks it runs on the edge.
 *
 * The door is on wherever the studio is deployed (or GitHub sign-in is set up). A studio on somebody's Mac has no door: it is theirs, and
 * it knows who they are from the GitHub sign-in the Mac app gave it.
 */

export const SESSION_COOKIE = "studio.session";
/** Someone signed in to GitHub who isn't in the studio yet: who they are, while they ask to join. */
export const ASKING_COOKIE = "studio.asking";
export const SESSION_DAYS = 365;

export type Session = { login: string; name: string; avatar: string | null; exp: number };

/**
 * The studio's own secret: what sessions and links are signed with, and what the Mac app and the skills send as their key. It is the old
 * studio password's value, kept as `STUDIO_LINK_KEY` (`STUDIO_PASSWORD` is still read, so nothing breaks while it is renamed).
 */
export const studioKey = () => process.env.STUDIO_LINK_KEY?.trim() || process.env.STUDIO_PASSWORD?.trim() || null;

/** Where to go once in: a page of this studio, never somewhere else. */
export const destination = (next: string | null | undefined) => (next && next.startsWith("/") && !next.startsWith("//") && !next.startsWith("/\\") ? next : "/");

export const doorOn = () => Boolean(process.env.VERCEL || process.env.STUDIO_GITHUB_CLIENT_ID?.trim());

const encoder = new TextEncoder();

async function sign(text: string, key: string) {
  const secret = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", secret, encoder.encode(`session:${text}`))).toString("base64url");
}

/** The same length and the same characters, compared without stopping at the first difference. */
export function sameText(a: string, b: string) {
  if (a.length !== b.length) return false;
  let differ = 0;
  for (let i = 0; i < a.length; i += 1) differ |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return differ === 0;
}

/** A cookie's value for someone: null when the studio has no key to sign it with (then nobody can be let in). */
export async function sealSession(who: Omit<Session, "exp">, days = SESSION_DAYS): Promise<string | null> {
  const key = studioKey();
  if (!key) return null;
  const payload = Buffer.from(JSON.stringify({ ...who, exp: Date.now() + days * 86_400_000 })).toString("base64url");
  return `${payload}.${await sign(payload, key)}`;
}

/** Who a cookie says is signed in, if it is one this studio signed and it hasn't run out. */
export async function openSession(value: string | undefined): Promise<Session | null> {
  const key = studioKey();
  if (!key || !value) return null;
  const [payload, signature] = value.split(".");
  if (!payload || !signature || !sameText(signature, await sign(payload, key))) return null;
  try {
    const session = JSON.parse(Buffer.from(payload, "base64url").toString()) as Session;
    return typeof session.login === "string" && session.exp > Date.now() ? session : null;
  } catch {
    return null;
  }
}

export const sessionCookie = (value: string, days = SESSION_DAYS) => ({
  value,
  httpOnly: true,
  sameSite: "lax" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: days * 86_400,
});
