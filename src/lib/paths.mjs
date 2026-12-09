/**
 * Where the studio's files live on this machine. Every folder it reads or writes outside its own repo is named here and
 * nowhere else, so moving them all (into an app's own folder, say) is one change. Plain `.mjs`, because both the studio
 * and its helper scripts (`scripts/*.mjs`, run with bare node) import it.
 *
 * Not here, on purpose: `~/.claude` (skills, settings and the `claude` binary), which Claude Code itself reads from there.
 */
import { homedir } from "node:os";
import { join } from "node:path";

/** Everything the studio keeps for the person, in one folder: the Mac app's workspace, which a studio run from a checkout shares. `STUDIO_HOME` moves all of it. */
export const STUDIO_HOME = process.env.STUDIO_HOME ?? join(homedir(), "Library", "Studio", "workspace");

/** Working copies: a folder per prototype. */
export const PROTOTYPES = process.env.PROTOTYPES_DIR ?? join(STUDIO_HOME, "prototypes");
/** Design QA's copies of the website, one folder per branch being checked. */
export const DESIGN_QA = join(STUDIO_HOME, "design-qa");
/** The team's starter app, conventions and Storybook settings. */
export const CONVENTIONS = join(STUDIO_HOME, "team-conventions");
/** The website's real code, read for its components and colours. */
export const PRODUCTION = process.env.EVERY_WEBSITE_DIR ?? join(STUDIO_HOME, "every-website-main");
/** The website's git checkout, which design QA branches from. */
export const WEBSITE_REPO = join(STUDIO_HOME, "every-website");

/** What the studio makes and can make again (the components catalogue's pictures). */
export const STUDIO_DATA = process.env.STUDIO_DATA ?? join(STUDIO_HOME, "catalogue");
