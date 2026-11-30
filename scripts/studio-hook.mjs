#!/usr/bin/env node
/**
 * Run by Claude Code's hooks, in the sessions the terminal helper starts (see `terminal-server.mjs`, which loads them with
 * `claude --settings`); nowhere else.
 *
 *   prompt   as a prompt is sent: asks the helper what is selected in the prototype, and prints it, which Claude Code adds
 *            to the prompt as context. Prints nothing when nothing is selected, or was already told.
 *   stop     as Claude finishes answering: tells the helper, which stops the outline pulsing.
 *   edit     before Claude edits or writes a file: tells the helper what it is about to change (the file, and where the element
 *            around the old code is written), so the studio can point at it on the page. Never blocks the edit.
 *   edited   after the edit: the pointing ends.
 *
 * Quiet and quick whatever happens: a hook that fails or hangs would hold up the prompt.
 */
import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";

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

/**
 * Where the element that holds an edit is written, as the page marks it (`data-studio-loc`, see `studio-loc-loader.cjs`): the file's path from the project's folder,
 * and the line and column of the smallest JSX element around the old code. Read from the file as it is before the edit. Undefined when there is no such element
 * (a new file, code that is not markup): there is then nothing on the page to point at.
 */
async function locOf(file, cwd, was) {
  if (!was.trim()) return undefined;
  try {
    const source = readFileSync(file, "utf8");
    const at = source.indexOf(was);
    if (at < 0) return undefined;
    const { default: ts } = await import("typescript");
    const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
    let around = null;
    const visit = (node) => {
      if ((ts.isJsxElement(node) || ts.isJsxSelfClosingElement(node)) && node.getStart(sf) <= at && node.end >= at + was.length) {
        const opening = ts.isJsxElement(node) ? node.openingElement : node;
        // Fragments are not marked, so the element around one is the one to point at.
        if (!/^(React\.)?Fragment$/.test(opening.tagName.getText(sf))) around = opening;
      }
      ts.forEachChild(node, visit);
    };
    visit(sf);
    if (!around) return undefined;
    const place = sf.getLineAndCharacterOfPosition(around.tagName.getStart(sf));
    return `${relative(cwd, file).split(sep).join("/")}:${place.line + 1}:${place.character + 1}`;
  } catch {
    return undefined;
  }
}

/** The code an edit replaces: the first of a MultiEdit's. */
const oldCodeOf = (input) => String((Array.isArray(input.edits) ? input.edits[0] : input)?.old_string ?? "");

const body = kind === "edit" || kind === "edited" ? await event() : (process.stdin.on("data", () => {}), process.stdin.on("error", () => {}), {});

if (slug && token && helper && ["prompt", "stop", "edit", "edited"].includes(kind)) {
  try {
    const input = body.tool_input ?? {};
    const response = await fetch(`http://${helper}/hook/${kind}?slug=${encodeURIComponent(slug)}`, {
      method: "POST",
      headers: { "x-studio-hook": token, ...(kind === "edit" ? { "content-type": "application/json" } : {}) },
      body: kind === "edit" ? JSON.stringify({ file: String(input.file_path ?? ""), verb: body.tool_name === "Write" ? "Writing" : "Editing", loc: await locOf(String(input.file_path ?? ""), body.cwd ?? process.cwd(), oldCodeOf(input)) }) : undefined,
      signal: AbortSignal.timeout(2000),
    });
    if (kind === "prompt" && response.ok) process.stdout.write(await response.text());
  } catch {}
}
process.exit(0);
