/**
 * Packages Studio.app (`npm run package` in desktop/): the studio as committed in this checkout (a git checkout of it, with everything it
 * installs) and the Node that runs this script, inside an Electron app. The app copies the studio out to ~/Library/Studio/studio and runs
 * it there; Settings' Update moves it on from GitHub (see main.cjs). Lands in desktop/out/Studio-darwin-<arch>/Studio.app, signed for this Mac only (no Developer ID).
 */
import { execFileSync } from "node:child_process";
import { chmodSync, cpSync, existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { packager } from "@electron/packager";

const DESKTOP = dirname(fileURLToPath(import.meta.url));
const REPO = join(DESKTOP, "..");
const STAGE = join(DESKTOP, ".stage");
const STUDIO = join(STAGE, "studio");

const step = (text) => console.log(`\n· ${text}`);
const sh = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: "inherit" });

// The studio as committed here, as a git checkout whose origin is GitHub: Settings' Update fetches only what is new on main.
step("Checking out the studio");
rmSync(STAGE, { recursive: true, force: true });
mkdirSync(STAGE);
if (execFileSync("git", ["status", "--porcelain"], { cwd: REPO, encoding: "utf8" }).trim()) console.warn("  Uncommitted changes here are not in the app: it takes what is committed.");
sh("git", ["clone", "--quiet", "--depth", "1", `file://${REPO}`, STUDIO], DESKTOP);
sh("git", ["remote", "set-url", "origin", execFileSync("git", ["remote", "get-url", "origin"], { cwd: REPO, encoding: "utf8" }).trim()], STUDIO);

step("Installing its packages");
sh("npm", ["ci", "--no-audit", "--no-fund"], STUDIO);
// npm no longer runs packages' install scripts unless allowed, and node-pty's is what makes its ready-built helper runnable: without it no terminal starts.
for (const arch of ["darwin-arm64", "darwin-x64"]) {
  const helper = join(STUDIO, "node_modules", "node-pty", "prebuilds", arch, "spawn-helper");
  if (existsSync(helper)) chmodSync(helper, 0o755);
}

// What `npm run dev` does first (predev), done once here: the app runs `next dev` itself.
step("Building the comment scripts");
sh(join(STUDIO, "node_modules", ".bin", "tsx"), ["scripts/build-anchor.ts"], STUDIO);

const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: STUDIO, encoding: "utf8" }).trim();
const build = `${commit}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
writeFileSync(join(STUDIO, ".studio-build"), `${build}\n`);

step(`Taking Node ${process.version}`);
cpSync(process.execPath, join(STAGE, "node"));
// npm and corepack (pnpm) from beside it: a Mac without its own gets these (setup.cjs makes them commands).
const lib = join(dirname(dirname(process.execPath)), "lib", "node_modules");
rmSync(join(STAGE, "node-lib"), { recursive: true, force: true });
for (const name of ["npm", "corepack"]) cpSync(join(lib, name), join(STAGE, "node-lib", name), { recursive: true, dereference: true });

step("Packaging Studio.app");
const [out] = await packager({
  dir: DESKTOP,
  out: join(DESKTOP, "out"),
  overwrite: true,
  name: "Studio",
  executableName: "Studio",
  appBundleId: "com.every.studio",
  appCategoryType: "public.app-category.developer-tools",
  icon: join(DESKTOP, "icon.icns"),
  extraResource: [STUDIO, join(STAGE, "node"), join(STAGE, "node-lib")],
  // Only the main process goes in the app itself; the studio and Node are resources beside it.
  ignore: [/^\/\.stage($|\/)/, /^\/out($|\/)/, /^\/build\.mjs$/, /^\/icon\.icns$/],
});
const bundle = join(out, "Studio.app");

// Ad hoc: good on this Mac without a Developer ID. A colleague's Mac asks once (Open Anyway, in Privacy & Security).
step("Signing it for this Mac");
sh("codesign", ["--force", "--sign", "-", bundle], DESKTOP);

console.log(`\nBuilt ${build}\n${bundle}`);
