// Looks through a running prototype and says how many of cleanup's findings it can bring to the screen:
//   NODE_OPTIONS="--conditions=react-server" npx tsx scripts/check-explore.mts <prototype folder> <origin> [route...]
// Needs a Chrome on this machine and the prototype running on <origin> (e.g. http://localhost:3000).
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { scanSource } from "../src/lib/cleanup-scan.ts";
import { explore } from "../src/lib/registry/explore.ts";

const [folder, origin, ...routes] = process.argv.slice(2);
const walk = (dir: string): string[] =>
  readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? (name === "node_modules" ? [] : walk(path)) : /\.tsx?$/.test(name) ? [path] : [];
  });
const findings = walk(join(folder, "src")).flatMap((file) => scanSource(readFileSync(file, "utf8"), file.slice(folder.length + 1), []));
const began = Date.now();
const map = await explore(origin, routes.length ? routes : ["/"], 1280);
const withLoc = findings.filter((one) => one.element);
const reached = withLoc.filter((one) => map[one.element!]);
console.log({
  seconds: Math.round((Date.now() - began) / 1000),
  elementsDrawn: Object.keys(map).length,
  findings: findings.length,
  withLoc: withLoc.length,
  reached: reached.length,
  viaPresses: reached.filter((one) => map[one.element!].steps.length).length,
});
for (const one of reached.filter((item) => map[item.element!].steps.length).slice(0, 5)) console.log(one.token, one.element, JSON.stringify(map[one.element!].steps.map((step) => step.words || step.click)));
