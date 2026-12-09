import "server-only";

/**
 * What links for people without the password are signed with (share links, a phone's review token): the studio password. The studio
 * on somebody's Mac runs without one (no door), so it is given the deployed studio's as `STUDIO_LINK_KEY` instead: a link made there is
 * signed as the deployed studio signs it, and opens there.
 */
export const linkSecret = () => process.env.STUDIO_LINK_KEY?.trim() || process.env.STUDIO_PASSWORD?.trim() || "studio-open";
