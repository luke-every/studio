import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { NextResponse } from "next/server";

import { guessContentType } from "@/lib/registry/content-type";
import { checkReviewToken } from "@/lib/review";
import { fetchPrototypeFile, prototypeVersionExists } from "@/lib/registry/github";
import { getPrototype } from "@/lib/registry";
import { liveOrigin, QA_PREFIX, WORKING_SEGMENT, workingFolder } from "@/lib/registry/local-prototypes";
import { localPicture, savedLocalPicture } from "@/lib/registry/local-preview";

/** What the studio reads beside a prototype's page (see `lib/controls.ts`, `lib/edits.ts`, `lib/flow.ts`), and the tile's picture. */
const STUDIO_FILES = new Set(["studio.json", "edits.json", "studio-preview.jpg"]);

/**
 * Serving a prototype.
 *
 * A version is a real folder of files, not necessarily one. This route
 * serves any path inside it — `/p/slug/v0-2` for the entry, or
 * `/p/slug/v0-2/style.css` for anything alongside it — and returns it
 * inline with a content type worked out from its own extension.
 *
 * It goes straight to the content repository by path, without reading the
 * registry. A prototype is routinely a hundred files, and Safari asks for a
 * video in dozens of byte ranges; reading the registry from Blob for every
 * one of those was what rate-limited some of them into failing and then ran
 * the store out altogether. Only a version from before the move to GitHub,
 * whose files are still in Blob, is looked up in the registry.
 *
 * Content served straight from GitHub answers `text/plain` with `nosniff`
 * for everything, which a browser won't execute as a script or apply as a
 * stylesheet — so this always proxies rather than redirecting, and always
 * sets its own content type rather than trusting the one upstream sent.
 *
 * The body is streamed, never buffered, which is what lets a file past a
 * Vercel Function's 4.5MB response limit through. A range request is passed
 * on as one, because Safari won't play a video from a server that can't
 * answer a byte range.
 */
/**
 * A font may be read from any page: a handoff draws a design-system component in a sandboxed frame of no address of its
 * own, in the prototype's fonts, and a browser only lets a page like that use a font that says so.
 */
const fontAccess = (path: string): Record<string, string> => (/\.(woff2?|ttf|otf)$/i.test(path) ? { "access-control-allow-origin": "*" } : {});

export async function GET(
  request: Request,
  { params }: { params: Promise<{ slug: string; version: string; path?: string[] }> },
) {
  const { slug, version, path = [] } = await params;
  let relativePath = path.join("/") || "index.html";
  const range = request.headers.get("range");

  // A prototype being worked on here is its running dev server. The page itself is that server's own address, so its
  // scripts and assets load as they do in development; what the studio reads beside it (studio.json) is passed through.
  // The stage that draws the canvas's components is the exception: it is always served from its build, on the studio's own address, so the canvas can read into it
  // (a page it can't read is drawn as a soft, scaled frame instead of a sharp copy). `npm run studio` in its folder makes the build.
  const live = version === WORKING_SEGMENT && slug !== "stage" ? await liveOrigin(slug) : null;
  // A tile's picture of a working copy whose dev server has stopped is still on disk: it is served as it is, and nothing is started for it.
  if (!live && version === WORKING_SEGMENT && slug !== "stage" && !slug.startsWith(QA_PREFIX) && path.length === 1 && path[0] === "studio-preview.jpg") {
    const bytes = await savedLocalPicture(slug);
    if (!bytes) return new NextResponse("Not found.", { status: 404, headers: { "cache-control": "no-store" } });
    return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": "image/jpeg", "cache-control": "no-store" } });
  }
  if (live) {
    const { search } = new URL(request.url);
    // Opened from a phone, "localhost" is the phone: send it to the host it used to reach the studio. That is the Host header: Next reports request.url as localhost.
    const host = request.headers.get("host")?.replace(/:\d+$/, "") || "localhost";
    // A design QA can open on a page of the website: `go` is its path and query. Only a path on that server is taken, never another address.
    // The canvas's one-app page is the prototype's own /screens page, which any working copy may be asked for.
    const asked = new URL(request.url).searchParams.get("go");
    const go = slug.startsWith(QA_PREFIX) || (asked && /^\/screens(\?studio(&snapshot=https?:\/\/[^&\s]+)?)?$/.test(asked)) ? asked : null;
    // A page added to the prototype (a route of its own, `/cart`): a screen of it opens with `go`, and the rest of the query goes along.
    const page = asked && /^\/[\w-]+(?:\/[\w-]+)*\/?$/.test(asked) ? asked : null;
    if (page && !path.length) {
      const rest = new URLSearchParams(search);
      rest.delete("go");
      return NextResponse.redirect(`${live.replace("localhost", host)}${page}${rest.size ? `?${rest}` : ""}`);
    }
    if (!path.length) return NextResponse.redirect(`${live.replace("localhost", host)}${go && /^\/(?!\/)/.test(go) ? go : `/${search}`}`);
    // The website a design QA runs has none of these, and asked for one it draws a whole page (seconds each, five of them as the
    // prototype opens), which holds up the page itself on the same server. They can only be files in its folder, so they are read there.
    if (slug.startsWith(QA_PREFIX) && path.length === 1 && STUDIO_FILES.has(path[0])) {
      const bytes = await readFile(join(workingFolder(slug), "public", path[0])).catch(() => null);
      if (!bytes) return new NextResponse("Not found.", { status: 404, headers: { "cache-control": "no-store" } });
      return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": guessContentType(path[0]), "cache-control": "no-store" } });
    }
    // A tile's picture of the working copy: one the studio took and keeps (see local-preview.ts), or a quick "not yet", never the dev server's 404 page.
    if (!slug.startsWith(QA_PREFIX) && path.length === 1 && path[0] === "studio-preview.jpg") {
      const bytes = await localPicture(slug);
      if (!bytes) return new NextResponse("Not found.", { status: 404, headers: { "cache-control": "no-store" } });
      return new NextResponse(new Uint8Array(bytes), { headers: { "content-type": "image/jpeg", "cache-control": "no-store" } });
    }
    const response = await fetch(`${live}/${path.map(encodeURIComponent).join("/")}`, { headers: range ? { range } : {}, cache: "no-store" }).catch(() => null);
    if (!response?.ok) return new NextResponse("Not found.", { status: 404 });
    return new NextResponse(response.body, {
      status: response.status,
      headers: { "content-type": response.headers.get("content-type") ?? guessContentType(path.join("/")), "cache-control": "no-store", ...fontAccess(relativePath) },
    });
  }

  let upstream = await fetchPrototypeFile(slug, version, path, range);
  // A page of an exported app: /about is about/index.html (or about.html).
  if (!upstream && path.length && !path[path.length - 1].includes(".")) {
    upstream =
      (await fetchPrototypeFile(slug, version, [...path, "index.html"], range)) ??
      (await fetchPrototypeFile(slug, version, [...path.slice(0, -1), `${path[path.length - 1]}.html`], range));
    if (upstream) relativePath += ".html";
  }
  // A miss only needs the registry for a version from before the move to
  // GitHub, and a version GitHub holds an index.html for isn't one. Other
  // files of a version are the common miss, so that is checked first.
  if (!upstream && (relativePath === "index.html" || !(await prototypeVersionExists(slug, version)))) {
    upstream = await fromRegistry(slug, version, relativePath, range);
  }
  if (!upstream) {
    // Briefly cached, so a link to something that isn't there doesn't cost
    // GitHub calls every time; short, so a version just pushed shows up.
    return new NextResponse("Not found.", { status: 404, headers: { "cache-control": version === WORKING_SEGMENT ? "no-store" : "public, max-age=60" } });
  }

  const headers = new Headers({
    "content-type": relativePath === "index.html" ? "text/html; charset=utf-8" : guessContentType(relativePath),
    // A version's files never change, so a whole file is cached hard and
    // forever. A byte range is kept only by the browser that asked, briefly:
    // Safari opens a video by asking for its first two bytes, and a shared
    // cache that kept that answer would hand the same two bytes to everyone.
    // A working copy (v0.0) is rebuilt in place, so it is never kept: a browser holding last build's page would draw the old one.
    "cache-control": version === WORKING_SEGMENT ? "no-store" : upstream.status === 206 ? "private, max-age=3600" : "public, max-age=31536000, immutable",
    "accept-ranges": "bytes",
    // Nothing here should end up in a search index.
    "x-robots-tag": "noindex",
    ...fontAccess(relativePath),
  });
  // `max-age` alone is only for the browser: Vercel's CDN keeps a response only when told to itself, so a whole file of a
  // pushed version is kept there too, and the next person to open it is answered without a function or a GitHub read.
  if (version !== WORKING_SEGMENT && upstream.status === 200) headers.set("cdn-cache-control", "public, max-age=31536000, immutable");
  // A tile's preview asks for `?preview`: the page as normal, minus video and
  // audio, which are usually the bulk of what a prototype loads and are no
  // use in a thumbnail. The policy on the page governs everything it loads.
  if (relativePath === "index.html" && new URL(request.url).searchParams.has("preview")) {
    headers.set("content-security-policy", "media-src 'none'");
  }
  // fetch has already decompressed a gzipped body, so its length only
  // holds when upstream sent it uncompressed.
  const passThrough = upstream.headers.get("content-encoding") ? ["content-range"] : ["content-length", "content-range"];
  for (const name of passThrough) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }

  // The page itself is served at /p/slug/v0-1 — Next won't serve the version
  // with a trailing slash — so a relative link in it (style.css, img/a.png)
  // would be looked for one folder too high. Pinning the base to the version's
  // own folder fixes every prototype at once, and anything that already sets
  // a base is left alone.
  if (relativePath === "index.html" && path.length === 0 && upstream.status === 200) {
    const base = withBase(await upstream.text(), `/p/${slug}/${version}/`);
    // A preview (a canvas screen, a tile) shows what its address says and nothing else: many of them run side by side
    // in one tab, and what one remembers in storage would change what the next one shows.
    const html = new URL(request.url).searchParams.has("preview") ? withFirst(base, PRIVATE_STORAGE) : base;
    headers.delete("content-length");
    // A review link (from the studio's QR code) adds the comment script. The address alone never does, so a link
    // shared for testing is the prototype and nothing else, and what is served here is never cached for everyone.
    const token = new URL(request.url).searchParams.get("review");
    if (token && checkReviewToken(token, slug, version)) {
      headers.set("cache-control", "private, no-store");
      headers.delete("cdn-cache-control");
      // Opened from a share link on a phone: which one, for the studio's layer over the page (only its shape is checked here; the layer's
      // own page looks the link up, and shows nothing for one that isn't).
      const share = new URL(request.url).searchParams.get("share");
      return new NextResponse(withReview(html, { slug, version, token, share: share && /^[\w.-]{1,300}$/.test(share) ? share : null }), { status: 200, headers });
    }
    return new NextResponse(html, { status: 200, headers });
  }

  return new NextResponse(upstream.body, { status: upstream.status, headers });
}

/** Storage of its own for a preview, in memory, gone when it closes: before any of the page's scripts can reach the real one. */
const PRIVATE_STORAGE = `<script>(function(){function m(){var d=new Map();return{get length(){return d.size},key:function(i){return Array.from(d.keys())[i]??null},getItem:function(k){return d.has(String(k))?d.get(String(k)):null},setItem:function(k,v){d.set(String(k),String(v))},removeItem:function(k){d.delete(String(k))},clear:function(){d.clear()}}}try{Object.defineProperty(window,"localStorage",{value:m(),configurable:true});Object.defineProperty(window,"sessionStorage",{value:m(),configurable:true})}catch(e){}})();</script>`;

/** Something to run before anything else in the page: just inside its head, after the base. */
function withFirst(html: string, tag: string) {
  const at = html.match(/<base[^>]*>/i) ?? html.match(/<head[^>]*>/i);
  return at ? html.replace(at[0], `${at[0]}${tag}`) : `${tag}${html}`;
}

/** `<base href>` as the first thing in the head, unless the page already has one. */
function withBase(html: string, href: string) {
  if (/<base[\s>]/i.test(html)) return html;
  const tag = `<base href="${href}">`;
  const head = html.match(/<head[^>]*>/i);
  if (head) return html.replace(head[0], `${head[0]}${tag}`);
  const root = html.match(/<html[^>]*>/i);
  return root ? html.replace(root[0], `${root[0]}${tag}`) : `${tag}${html}`;
}

/**
 * The comment script, last thing in the page, told which version it is on and what it may do there. The studio's own
 * description of where a comment is (`src/lib/anchor.ts`, built into studio-anchor.js) comes first, for it to use.
 */
function withReview(html: string, review: { slug: string; version: string; token: string; share: string | null }) {
  const share = review.share ? ` data-share="${review.share}"` : "";
  const tag = `<script src="/studio-anchor.js"></script><script src="/studio-review.js" data-slug="${review.slug}" data-version="${review.version}" data-token="${review.token}"${share}></script>`;
  const close = html.lastIndexOf("</body>");
  return close === -1 ? `${html}${tag}` : `${html.slice(0, close)}${tag}${html.slice(close)}`;
}

/** A version pushed before the move to GitHub, whose files are in Blob. */
async function fromRegistry(slug: string, version: string, relativePath: string, range: string | null) {
  const prototype = await getPrototype(slug).catch(() => undefined);
  // Paths use v0-2 rather than v0.2, so a dot never has to be escaped.
  const wanted = version.replace("-", ".");
  const record = prototype?.versions.find((candidate) => candidate.version === wanted);
  // A working copy's record points at the studio's own page (`/p/…/v0-0`), which is no file to fetch from: it is served by its dev server or not at all.
  if (!record?.fileUrl || record.fileUrl.startsWith("/")) return null;

  const targetUrl =
    relativePath === "index.html" ? record.fileUrl : record.fileUrl.replace(/index\.html$/, relativePath);
  const upstream = await fetch(targetUrl, range ? { headers: { range }, cache: "no-store" } : { cache: "no-store" }).catch(() => null);
  return upstream?.ok ? upstream : null;
}
