/**
 * Packages Studio.app (`npm run package` in desktop/): the studio as it is in this checkout, with everything it installs, and the
 * Node that runs this script, inside an Electron app. The app copies the studio out to ~/Library/Studio/server and runs it there
 * (see main.cjs). Lands in desktop/out/Studio-darwin-<arch>/Studio.app, signed for this Mac only (no Developer ID).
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

/** What the studio reads or runs while it runs: its code, its scripts, the seed registry, and the skills it hands out. */
const PARTS = ["package.json", "package-lock.json", "next.config.ts", "tsconfig.json", "postcss.config.mjs", "src", "public", "scripts", "registry", join(".claude", "skills")];

const step = (text) => console.log(`\n· ${text}`);
const sh = (command, args, cwd) => execFileSync(command, args, { cwd, stdio: "inherit" });

step("Staging the studio");
rmSync(STAGE, { recursive: true, force: true });
mkdirSync(STUDIO, { recursive: true });
for (const part of PARTS) {
  if (!existsSync(join(REPO, part))) throw new Error(`${part} is missing from the checkout.`);
  cpSync(join(REPO, part), join(STUDIO, part), { recursive: true, verbatimSymlinks: true });
}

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

const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: REPO, encoding: "utf8" }).trim();
const build = `${commit}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
writeFileSync(join(STUDIO, ".studio-build"), `${build}\n`);

step(`Taking Node ${process.version}`);
cpSync(process.execPath, join(STAGE, "node"));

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
  extraResource: [STUDIO, join(STAGE, "node")],
  // Only the main process goes in the app itself; the studio and Node are resources beside it.
  ignore: [/^\/\.stage($|\/)/, /^\/out($|\/)/, /^\/build\.mjs$/, /^\/icon\.icns$/],
});
const bundle = join(out, "Studio.app");

// Ad hoc: good on this Mac without a Developer ID. A colleague's Mac asks once (Open Anyway, in Privacy & Security).
step("Signing it for this Mac");
sh("codesign", ["--force", "--sign", "-", bundle], DESKTOP);

console.log(`\nBuilt ${build}\n${bundle}`);
