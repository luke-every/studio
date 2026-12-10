/**
 * Whether this is the studio running on somebody's machine (working copies, dev servers, the terminal) and not a deployment.
 * A file of its own, with nothing server-only in it, so the middleware can ask too (see `local.ts`).
 *
 * Said outright when it can be: `STUDIO_LOCAL=1` (what the desktop app sets) or `STUDIO_LOCAL=0`. Left unsaid, it is the old
 * rule, "not a production build", so `npm run dev` still works with nothing set. On Vercel it is never on, whatever else is set.
 */
export const workingCopiesOn = () => {
  if (process.env.VERCEL) return false;
  if (process.env.STUDIO_LOCAL) return process.env.STUDIO_LOCAL === "1";
  return process.env.NODE_ENV !== "production";
};
