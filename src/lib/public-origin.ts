/**
 * Where a link for somebody else points. On this machine the studio's own address is localhost, which nobody else can open, so a link
 * made here goes to the deployed studio (`VERCEL_PROJECT_PRODUCTION_URL`, set by Vercel and, on a Mac, in .env.local). Anywhere else
 * (the deployed studio, a preview) it is the page's own address.
 */
export function publicOrigin() {
  const { hostname, origin } = window.location;
  const here = hostname === "localhost" || hostname === "127.0.0.1" || hostname.endsWith(".local");
  const live = process.env.NEXT_PUBLIC_STUDIO_URL;
  return here && live ? `https://${live}` : origin;
}
