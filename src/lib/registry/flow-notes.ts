import "server-only";

import { spawn } from "node:child_process";

import { MOST_NOTES, NOTE_KINDS, type FlowToNote, type NoteDraft, type NoteKind } from "@/lib/flow-notes";

import { claudeBinary } from "./claude-binary";
import { workingCopiesOn, workingFolder } from "./local-prototypes";

/** Claude reads the prototype's own files and nothing else: no shell, no edits, no other services. */
const TOOLS = "Read,Grep,Glob";
const BUDGET_USD = "1.5";
const MOST_MS = 4 * 60 * 1000;

/** The studio's own environment out of it, as for any other program it starts (see `copy-docs.ts`). */
const cleanEnv = () =>
  Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(__NEXT_|NEXT_|TURBOPACK|NODE_ENV$|PORT$|INIT_CWD$|npm_)/.test(key))) as NodeJS.ProcessEnv;

const HINT: Record<NoteKind, string> = {
  interaction: "interaction: motion and timing (a transition, a delay before it moves on, what scales or slides, with the real values from the code: ms, px, easing)",
  behaviour: "behaviour: a rule or a condition (what has to be chosen before something shows, what a tap does besides moving on, what happens going back)",
  content: "content: a rule about the words (limits, what is shown when something is missing)",
  data: "data: what is remembered or tracked, and what it is used for",
};

function promptFor(flow: FlowToNote) {
  const screens = flow.screens.map((one) => `- ${one.id}: "${one.label}" at ${one.url}${Object.keys(one.params).length ? ` ${JSON.stringify(one.params)}` : ""}${one.steps.length ? `, opened by pressing ${one.steps.join(" then ")}` : ""}`).join("\n");
  const taps = flow.taps.map((one) => `- on ${one.on}, tapping "${one.words}" (selector ${one.selector}) leads to ${one.to}`).join("\n");
  return `You are writing notes for the developers who will build this flow in the real product. The designer recorded it by using a prototype; the prototype's code is the folder you are in.

Flow: "${flow.name}"

Screens, in order:
${screens}

Taps that lead from one screen to the next:
${taps || "(none)"}

Read the code that makes each screen and each tap work (the page, its components, the handlers, timers, animations, conditions and anything it records). Then write a note only where the code does something a developer would not see from a picture of the screen:
${flow.kinds.map((kind) => `- ${HINT[kind]}`).join("\n")}
Write only these sorts of note.

Leave out anything that is only how the design system's components already behave. Each note is one or two plain sentences, concrete, about this prototype, with no filler and no mention of the code's file names. If you are not sure what something is for, say what it does and stop.

Pin a note to a tap when it is about that element: use that tap's "on" screen id and its selector, exactly as written above. For something about the screen as a whole, use that screen's id and a null selector. At most ${MOST_NOTES} notes.

Answer with JSON only, in this shape, and nothing else:
{"notes":[{"screen":"<screen id>","selector":"<selector or null>","kind":"${flow.kinds.join("|")}","text":"<the note>"}]}`;
}

export function parseNotes(printed: string, flow: FlowToNote): NoteDraft[] {
  const start = printed.indexOf("{");
  const end = printed.lastIndexOf("}");
  if (start < 0 || end <= start) return [];
  let parsed: { notes?: { screen?: unknown; selector?: unknown; kind?: unknown; text?: unknown }[] };
  try {
    parsed = JSON.parse(printed.slice(start, end + 1));
  } catch {
    return [];
  }
  const screens = new Set(flow.screens.map((one) => one.id));
  const tapped = new Set(flow.taps.map((one) => `${one.on}\n${one.selector}`));
  const drafts: NoteDraft[] = [];
  for (const one of parsed.notes ?? []) {
    if (typeof one.screen !== "string" || !screens.has(one.screen) || typeof one.text !== "string" || !one.text.trim()) continue;
    const kind = NOTE_KINDS.includes(one.kind as NoteKind) ? (one.kind as NoteKind) : flow.kinds[0];
    if (!flow.kinds.includes(kind)) continue;
    // Only a tap that was recorded can be pinned to: anything else is the screen as a whole.
    const selector = typeof one.selector === "string" && tapped.has(`${one.screen}\n${one.selector}`) ? one.selector : null;
    drafts.push({ id: `note-${drafts.length}-${Math.random().toString(36).slice(2, 6)}`, screen: one.screen, selector, kind, text: one.text.trim().slice(0, 600) });
    if (drafts.length >= MOST_NOTES) break;
  }
  return drafts;
}

/** Notes drafted for a flow that has just been recorded: read from the prototype's code on this machine, nothing saved. */
export async function draftFlowNotes(slug: string, flow: FlowToNote): Promise<NoteDraft[]> {
  if (!workingCopiesOn()) throw new Error("Notes are only written on this machine, where the prototype's files are.");
  if (!flow.screens.length) return [];
  const binary = await claudeBinary();
  if (!binary) throw new Error("Claude Code isn't installed where the studio can find it.");
  const answer = await new Promise<{ ok: boolean; text: string }>((resolve) => {
    const child = spawn(
      binary,
      ["--print", "--model", "sonnet", "--output-format", "json", "--tools", TOOLS, "--allowedTools", TOOLS, "--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence", "--permission-mode", "default", "--permission-prompts", "none", "--max-budget-usd", BUDGET_USD],
      { cwd: workingFolder(slug), stdio: ["pipe", "pipe", "ignore"], env: cleanEnv() },
    );
    let out = "";
    const timer = setTimeout(() => child.kill(), MOST_MS);
    child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString()));
    child.on("error", () => {
      clearTimeout(timer);
      resolve({ ok: false, text: "Claude Code couldn't be started." });
    });
    child.on("close", () => {
      clearTimeout(timer);
      try {
        const result = JSON.parse(out) as { result?: string; is_error?: boolean };
        resolve({ ok: !result.is_error, text: result.result ?? "" });
      } catch {
        resolve({ ok: false, text: "It stopped before it finished." });
      }
    });
    child.stdin.on("error", () => {});
    child.stdin.end(promptFor(flow));
  });
  if (!answer.ok) throw new Error(answer.text.length < 160 ? answer.text : "Claude couldn't write the notes.");
  return parseNotes(answer.text, flow);
}
