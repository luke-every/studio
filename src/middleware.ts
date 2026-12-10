import { NextResponse, type NextRequest } from "next/server";

import { workingCopiesOn } from "@/lib/local-mode";
import { hasPhonePass, ON_THIS_MAC, PHONE_COOKIE } from "@/lib/phone-pass";
import { doorOn, openSession, SESSION_COOKIE } from "@/lib/session";

/**
 * The door, checked here and only here: signed in with GitHub (lib/session), wherever the studio is deployed.
 *
 * It used to be verified in the root layout as well, which meant every page read a cookie, and a page that reads a cookie cannot be
 * prerendered: every navigation became a server round trip. Middleware runs before the page and has no such cost, so the check lives
 * here and the pages stay static.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  const exempt =
    pathname === "/unlock" ||
    // The same welcome, to look at without leaving the studio.
    pathname === "/splash" ||
    // Prototypes are deliberately outside the door, and the API checks for itself (a session, or the studio's key).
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
    // The star on the door, seen before anyone is signed in.
    pathname === "/studio-mark.png" ||
    pathname.startsWith("/icons/") ||
    // A notification's picture, fetched by the browser without the cookie.
    pathname.startsWith("/avatars/") ||
    pathname.startsWith("/skill/") ||
    pathname.startsWith("/remix/") ||
    // A share link carries its own signature: one version, for somebody outside the studio.
    pathname.startsWith("/s/") ||
    // A review link carries a key of its own, for one person on one request: they need no sign-in either.
    pathname.startsWith("/r/") ||
    // So does a copy request's: one person, one request.
    pathname.startsWith("/c/") ||
    // A copy document to read, by a share link's signed token: one version, no sign-in.
    pathname.startsWith("/d/") ||
    pathname === "/favicon.ico";

  // The studio on a Mac, reached from another device on the Wi-Fi (a phone): only one given a pass by the Mac's Add to phone code. Its
  // pages and its API both; what a prototype's page loads from here, and the code's own landing, stay open as for everyone.
  if (workingCopiesOn() && !ON_THIS_MAC.has(request.nextUrl.hostname)) {
    const open = pathname === "/phone" || pathname === "/api/phone/pair" || (exempt && !pathname.startsWith("/api/"));
    if (!open && !(await hasPhonePass(request.cookies.get(PHONE_COOKIE)?.value))) {
      if (pathname.startsWith("/api/")) return new NextResponse("Not found.", { status: 404 });
      return NextResponse.redirect(new URL("/phone?locked=1", request.url));
    }
    return NextResponse.next();
  }

  if (exempt) return NextResponse.next();

  if (!doorOn()) return NextResponse.next();
  if (await openSession(request.cookies.get(SESSION_COOKIE)?.value)) return NextResponse.next();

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
