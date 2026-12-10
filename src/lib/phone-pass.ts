/**
 * A phone let into the studio on a Mac. That studio has no door of its own (it is the Mac's), but over the Wi-Fi anyone could reach it,
 * so a request from anywhere but the Mac itself needs this pass: a cookie, given to a phone that scanned the code in the Mac's Settings
 * (Add to phone). The code carries a pairing key that runs out after a few minutes; the pass it is swapped for lasts a year.
 *
 * Signed with the studio's key, as a session is, but under a name of its own, so neither can stand in for the other. Web Crypto, for
 * the middleware.
 */
import { sameText, studioKey } from "./session";

export const PHONE_COOKIE = "studio.phone";
/** How long a scanned code works for. */
const PAIR_MINUTES = 10;
const PASS_DAYS = 365;

/** The Mac itself, as its own window and browser reach the studio. */
const ON_THIS_MAC = new Set(["localhost", "127.0.0.1", "[::1]", "::1"]);

/**
 * The address the device asked at (`Lukes-MacBook-Pro.local:4747` from a phone), from the request's Host. Not `request.url`: the dev
 * server gives that as localhost whoever asked, so a phone sent there would go to itself, and would pass for the Mac.
 */
export function askedAt(request: { headers: Headers }) {
  try {
    return new URL(`http://${request.headers.get("host")}`);
  } catch {
    // No Host, or not an address: never taken for the Mac.
    return new URL("http://unknown.invalid");
  }
}

/** Whether the request is from the Mac itself. */
export const fromThisMac = (request: { headers: Headers }) => ON_THIS_MAC.has(askedAt(request).hostname);

const encoder = new TextEncoder();

async function sign(kind: string, text: string, key: string) {
  const secret = await crypto.subtle.importKey("raw", encoder.encode(key), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return Buffer.from(await crypto.subtle.sign("HMAC", secret, encoder.encode(`phone-${kind}:${text}`))).toString("base64url");
}

async function seal(kind: "pair" | "pass", ms: number) {
  const key = studioKey();
  if (!key) return null;
  const expires = String(Date.now() + ms);
  return `${expires}.${await sign(kind, expires, key)}`;
}

async function holds(kind: "pair" | "pass", value: string | null | undefined) {
  const key = studioKey();
  if (!key || !value) return false;
  const [expires, signature] = value.split(".");
  return !!expires && !!signature && Number(expires) > Date.now() && sameText(signature, await sign(kind, expires, key));
}

/** The key a code carries. Null when the studio has no key to sign with. */
export const pairKey = () => seal("pair", PAIR_MINUTES * 60_000);
export const isPairKey = (value: string | null | undefined) => holds("pair", value);

/** The pass a phone keeps once it has scanned a code. */
export const phonePass = () => seal("pass", PASS_DAYS * 86_400_000);
export const hasPhonePass = (value: string | null | undefined) => holds("pass", value);

export const phoneCookie = (value: string) => ({
  value,
  httpOnly: true,
  sameSite: "lax" as const,
  // The Mac is reached over plain http on the Wi-Fi: a secure cookie would never be sent back.
  secure: false,
  path: "/",
  maxAge: PASS_DAYS * 86_400,
});
