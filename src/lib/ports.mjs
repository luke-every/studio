/**
 * The two addresses on this machine: the studio itself and its helper (`scripts/terminal-server.mjs`). No imports, so a page in the
 * browser can use it as well as the server and the scripts. The desktop app can run them elsewhere (`NEXT_PUBLIC_STUDIO_PORT` and
 * `NEXT_PUBLIC_TERMINAL_PORT`), so it can be tried beside a studio already on these.
 */
export const STUDIO_PORT = Number(process.env.NEXT_PUBLIC_STUDIO_PORT || 4747);
export const TERMINAL_PORT = Number(process.env.NEXT_PUBLIC_TERMINAL_PORT || 4748);
