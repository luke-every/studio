import "server-only";

import { studioKey } from "./session";

/**
 * What links for people outside the studio are signed with (share links, a phone's review token): the studio's key (see `studioKey`). The
 * studio on somebody's Mac is given the deployed studio's as `STUDIO_LINK_KEY`, so a link made there is signed as the deployed studio
 * signs it, and opens there. With no key at all (a studio only ever run locally) links are signed with a word anyone could know.
 */
export const linkSecret = () => studioKey() || "studio-open";
