// Fills a template's copy file with the words of a Storyblok story, each line keyed by the story's own names, and writes the pairing beside it.
// Read-only towards Storyblok. Run: node --experimental-strip-types --no-warnings scripts/seed-copy-from-story.mjs --story <id> --template <folder> [--space <id>] [--skip a,b] [--drop group,group] [--trim-from group:key,key]
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { buildSnapshot, copyTree, renderCopy, storyFields, tidy } from "../src/lib/storyblok.ts";

const arg = (name, fallback) => {
  const at = process.argv.indexOf(`--${name}`);
  return at >= 0 ? process.argv[at + 1] : fallback;
};
const storyId = Number(arg("story"));
const space = Number(arg("space", "291086118523370"));
const folder = arg("template");
const skip = (arg("skip", "") || "").split(",").filter(Boolean);
const drop = (arg("drop", "") || "").split(",").filter(Boolean);
if (!storyId || !folder) throw new Error("Give --story and --template.");

const token = readFileSync(new URL("../.env.local", import.meta.url), "utf8").match(/^STORYBLOK_TOKEN=(.*)$/m)?.[1]?.trim();
if (!token) throw new Error("No Storyblok token in .env.local.");
const get = async (path) => {
  const response = await fetch(`https://mapi.storyblok.com/v1/spaces/${space}${path}`, { headers: { Authorization: token } });
  if (!response.ok) throw new Error(`Storyblok said ${response.status} for ${path}`);
  return response.json();
};
const { story } = await get(`/stories/${storyId}`);
const { components } = await get("/components");
const schemas = Object.fromEntries(components.map((c) => [c.name, c.schema]));
const snapshot = buildSnapshot(schemas, null, new Date().toISOString());

const all = storyFields(story.content, schemas, snapshot);
const fields = all.filter((f) => !skip.some((prefix) => f.key === prefix || f.key.startsWith(`${prefix}.`)));
console.log(`${story.name}: ${all.length} copy fields, ${fields.length} after skipping ${skip.join(", ") || "nothing"}`);

// The template's copy file: its top-level groups, so the ones the story now holds can be swapped for it.
const file = join(folder, "src", "lib", "copy.ts");
const text = readFileSync(file, "utf8");
const open = text.indexOf("tagged({\n") + "tagged({\n".length;
const close = text.lastIndexOf("\n});");
const head = text.slice(0, open);
const body = text.slice(open, close);
const tail = text.slice(close);
// A group starts at two spaces and a name; the comment before `images` belongs to it.
const starts = [...body.matchAll(/^ {2}(?:\/\/[^\n]*\n {2})*(\w+): /gm)];
const chunks = starts.map((m, i) => ({ name: m[1], text: body.slice(m.index, i + 1 < starts.length ? starts[i + 1].index : body.length).replace(/,?\s*$/, "") }));

const seeded = renderCopy(copyTree(fields.map((f) => ({ key: f.key, text: f.text })))).slice(2, -2); // the object's entries, without its braces
const kept = chunks.filter((c) => !drop.includes(c.name));
const at = kept.findIndex((c) => c.name === "experts");
const parts = kept.map((c) => c.text);
parts.splice(at < 0 ? parts.length - 1 : at, 0, seeded.replace(/^ {2}/gm, "  ").trimEnd());
writeFileSync(file, `${head}${parts.join(",\n")}${tail}`);

const map = fields.map((f) => ({ key: f.key, uid: f.uid, field: f.field, label: f.label, baseline: tidy(f.text), rich: f.rich }));
writeFileSync(join(folder, "storyblok-map.json"), JSON.stringify({ spaceId: space, storyId, name: story.name, fullSlug: story.full_slug, readAt: new Date().toISOString(), fields: map }, null, 2));
console.log(`wrote ${file} and storyblok-map.json (${map.length} fields)`);
console.log("groups now:", [...kept.map((c) => c.name), ...Object.keys(copyTree(fields.map((f) => ({ key: f.key, text: f.text }))))].join(", "));
