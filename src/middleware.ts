import { NextResponse, type NextRequest } from "next/server";

/**
 * The door, checked here and only here.
 *
 * This used to be verified in the root layout as well, which meant every
 * page read a cookie — and a page that reads a cookie cannot be
 * prerendered. With a password set in production that quietly turned the
 * whole studio dynamic: every navigation became a server round trip, which
 * is exactly the delay it felt like.
 *
 * Middleware runs before the page and has no such cost, so the check lives
 * here and the pages stay static. Web Crypto rather than node:crypto,
 * because middleware runs on the edge runtime.
 */

const encoder = new TextEncoder();

function base64url(bytes: ArrayBuffer) {
  return Buffer.from(bytes).toString("base64url");
}

/** Must match the signature written by lib/gate. */
async function signature(password: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(password),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return base64url(await crypto.subtle.sign("HMAC", key, encoder.encode("prototype-studio")));
}

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const exempt =
    pathname === "/unlock" ||
    // The same welcome, to look at without leaving the studio.
    pathname === "/splash" ||
    // Prototypes are deliberately outside the door, and the API carries
    // the password itself rather than a cookie.
    pathname.startsWith("/p/") ||
    pathname.startsWith("/api/") ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/fonts/") ||
    // The installer and the skill files it fetches, run from a terminal.
    pathname === "/install.sh" ||
    // The comment script a review link adds to a prototype, and the anchor code it uses, fetched by the prototype's page.
    pathname === "/studio-review.js" ||
    pathname === "/studio-anchor.js" ||
    // The same anchor code for a live version on its own dev server, loaded by its page when the studio asks.
    pathname === "/studio-comments.js" ||
    // The reader that turns a screen of a live version into a copy, loaded the same way.
    pathname === "/studio-snapshot.js" ||
    // A text or image placed on a canvas, drawn in a frame of the page.
    pathname === "/canvas-layer.html" ||
    // The service worker and manifest are fetched by the browser without the cookie.
    pathname === "/sw.js" ||
    pathname === "/manifest.webmanifest" ||
    pathname === "/apple-icon.png" ||
    pathname.startsWith("/icons/") ||
    // A notification's picture, fetched by the browser without the cookie.
    pathname.startsWith("/avatars/") ||
    pathname.startsWith("/skill/") ||
    pathname.startsWith("/remix/") ||
    // A share link carries its own signature: one version, for somebody without the password.
    pathname.startsWith("/s/") ||
    // A review link carries a key of its own, for one person on one request: they need no password either.
    pathname.startsWith("/r/") ||
    // So does a copy request's: one person, one request.
    pathname.startsWith("/c/") ||
    // A copy document to read, by a share link's signed token: one version, no password.
    pathname.startsWith("/d/") ||
    pathname === "/favicon.ico";

  if (exempt) return NextResponse.next();

  const password = process.env.STUDIO_PASSWORD?.trim();
  if (!password) return NextResponse.next();

  const cookie = request.cookies.get("proto.open")?.value;
  if (cookie && cookie === (await signature(password))) return NextResponse.next();

  // Remember where they were headed, so the door leads there and not just home.
  const door = new URL("/unlock", request.url);
  if (pathname !== "/") door.searchParams.set("next", pathname + request.nextUrl.search);
  return NextResponse.redirect(door);
}

export const config = {
  // Not the image export either: a request middleware sees is held in memory and cut off at 10MB, and an export is often more (it checks the door itself).
  // Nor a prototype's own files (`/p/`), which are let through anyway: a prototype is often a hundred files and a video dozens of byte ranges, each of which
  // would otherwise start the middleware only to be waved on.
  matcher: ["/((?!_next/static|_next/image|api/export-images|p/).*)"],
};
