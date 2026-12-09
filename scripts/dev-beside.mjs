/**
 * A studio to try changes in, beside the Mac app (`npm run dev:beside`, or `npm run dev:beside -- 4767` for another port): this
 * checkout's code with hot reload on :4757, and its own terminal helper on :4758, on the app's workspace (the same prototypes).
 * Ctrl-C stops both. The app keeps :4747 and :4748.
 */
import { spawn } from "node:child_process";
import { chmodSync, existsSync } from "node:fs";
import { join } from "node:path";

import { STUDIO_HOME } from "../src/lib/paths.mjs";

const port = Number(process.argv[2] ?? 4757);
if (!Number.isInteger(port) || port < 1024) throw new Error(`Not a port: ${process.argv[2]}`);
const terminal = port + 1;

const env = {
  ...process.env,
  STUDIO_LOCAL: "1",
  STUDIO_HOME,
  STUDIO_PORT: String(port),
  TERMINAL_PORT: String(terminal),
  NEXT_PUBLIC_STUDIO_PORT: String(port),
  NEXT_PUBLIC_TERMINAL_PORT: String(terminal),
};

// npm runs no package's install script unless allowed, and node-pty's is what makes its helper runnable: without it no terminal starts.
for (const arch of ["darwin-arm64", "darwin-x64"]) {
  const helper = join("node_modules", "node-pty", "prebuilds", arch, "spawn-helper");
  if (existsSync(helper)) chmodSync(helper, 0o755);
}

const children = [
  spawn("npm", ["run", "dev", "--", "-p", String(port)], { env, stdio: "inherit" }),
  spawn(process.execPath, [join("scripts", "terminal-server.mjs")], { env, stdio: "inherit" }),
];
console.log(`Studio beside the app: http://localhost:${port} (terminal :${terminal}), on ${STUDIO_HOME}`);

const stop = () => {
  for (const child of children) child.kill("SIGTERM");
  process.exit(0);
};
process.on("SIGINT", stop);
process.on("SIGTERM", stop);
for (const child of children) child.on("exit", stop);
