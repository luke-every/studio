#!/usr/bin/env node
/**
 * Run by Claude Code's hooks, in the sessions the terminal helper starts (see `terminal-server.mjs`, which loads them with
 * `claude --settings`); nowhere else.
 *
 *   prompt   as a prompt is sent: asks the helper what is selected in the prototype, and prints it, which Claude Code adds
 *            to the prompt as context. Prints nothing when nothing is selected, or was already told.
 *   stop     as Claude finishes answering: tells the helper, which stops the outline pulsing.
 *   edit     before Claude edits or writes a file: tells the helper what it is about to change (the words and classes in
 *            the code it replaces), so the studio can point at it on the page. Never blocks the edit.
 *   edited   after the edit: the pointing ends.
 *
 * Quiet and quick whatever happens: a hook that fails or hangs would hold up the prompt.
 */
const kind = process.argv[2];
const { STUDIO_SLUG: slug, STUDIO_HOOK_TOKEN: token, STUDIO_HELPER: helper } = process.env;

/** What Claude Code sends on stdin, when it is wanted (the event is always read, so the pipe is not closed on it). */
async function event() {
  let text = "";
  const stop = setTimeout(() => process.stdin.destroy(), 1000);
  try {
    for await (const chunk of process.stdin) text += chunk;
  } catch {}
  clearTimeout(stop);
  try {
    return JSON.parse(text);
  } catch {
    return {};
  }
}

const squash = (text) => text.replace(/\s+/g, " ").trim();
/** The words between tags in some JSX (with where they end), and the plain class lists. */
const wordsIn = (code) => [...code.matchAll(/>([^<>{}]+)</g)].filter((found) => squash(found[1]).length > 2);
const classesIn = (code) => [...code.matchAll(/className=(?:"([^"]+)"|'([^']+)')/g)].map((found) => squash(found[1] ?? found[2])).filter(Boolean);

/** The hint the page looks for (`EditHint` in `src/lib/edit-target.ts`). */
function hintOf(input) {
  const first = Array.isArray(input.edits) ? input.edits[0] : input;
  const [was, now] = [String(first?.old_string ?? ""), String(first?.new_string ?? "")];
  if (!was.trim()) return { place: null, texts: [], classes: [], climb: 0 };
  // New code around what was there: the anchor is the old code, and the edit goes after it or before it.
  const place = now.trimStart().startsWith(was.trim()) ? "after" : now.trimEnd().endsWith(was.trim()) ? "before" : "in";
  const words = wordsIn(was);
  const texts = words.map((found) => squash(found[1]));
  // After an anchor, the closing tags that follow its last words (past the one that closes the words' own element) say how far up it is the end of.
  const end = words.length ? words[words.length - 1].index + words[words.length - 1][0].length - 1 : was.length;
  const closing = place === "after" ? (was.slice(end).match(/<\//g) ?? []).length - 1 : 0;
  return { place, texts, classes: classesIn(was), climb: Math.min(Math.max(closing, 0), 4) };
}

const body = kind === "edit" || kind === "edited" ? await event() : (process.stdin.on("data", () => {}), process.stdin.on("error", () => {}), {});

if (slug && token && helper && ["prompt", "stop", "edit", "edited"].includes(kind)) {
  try {
    const input = body.tool_input ?? {};
    const response = await fetch(`http://${helper}/hook/${kind}?slug=${encodeURIComponent(slug)}`, {
      method: "POST",
      headers: { "x-studio-hook": token, ...(kind === "edit" ? { "content-type": "application/json" } : {}) },
      body: kind === "edit" ? JSON.stringify({ file: String(input.file_path ?? ""), verb: body.tool_name === "Write" ? "Writing" : "Editing", ...hintOf(input) }) : undefined,
      signal: AbortSignal.timeout(2000),
    });
    if (kind === "prompt" && response.ok) process.stdout.write(await response.text());
  } catch {}
}
process.exit(0);
