"use server";

import { isLanguage } from "@/lib/languages";
import { revalidatePath } from "next/cache";

import { isUnlocked } from "@/lib/gate";
import { studioKey } from "@/lib/session";
import { mintReviewToken } from "@/lib/review";
import { LATEST, mintShareToken, resolveShareToken } from "@/lib/share";

import { EDIT_IMAGE_DIR, editsSchema, type Edit } from "@/lib/edits";

import * as access from "./access";
import * as activity from "./activity";
import * as canvases from "./canvas";
import * as cleanup from "./cleanup";
import * as comments from "./comments";
import * as flowNotes from "./flow-notes";
import * as content from "./content";
import * as copyDocs from "./copy-docs";
import * as copyRequests from "./copy-requests";
import * as processSteps from "./process";
import * as designQa from "./design-qa";
import * as system from "./design-system";
import * as handoff from "./handoff";
import * as changeSet from "./change-set";
import * as liveEdits from "./live-edits";
import * as push from "./push";
import * as directory from "./directory";
import * as reviews from "./reviews";
import * as slack from "./slack";
import * as storyblok from "./storyblok";
import * as typeStyleInstall from "./type-styles-install";
import { workingFolder } from "./local-prototypes";
import { PRODUCTION } from "@/lib/paths.mjs";
import { makeVariant, renameVariant } from "@/lib/variant-copy";
import * as registry from "./write";
import { getRegistrySnapshot } from "./index";
import { IMAGE_MAX_BYTES } from "@/lib/image";
import { userMessage } from "./errors";
import * as imageExport from "./export-images";

/**
 * Writes.
 *
 * Every one of these writes to the store and revalidates, so the change is
 * live for everyone within seconds — nothing is rebuilt and nothing is
 * redeployed. Failures are returned rather than thrown, so the interface can
 * say what went wrong without losing what somebody typed.
 */

export type WriteResult<T = unknown> = ({ ok: true } & T) | { ok: false; error: string };

async function attempt<T>(
  work: () => Promise<T>,
  paths: string[],
): Promise<WriteResult<{ value: T }>> {
  if (!(await isUnlocked())) {
    return { ok: false, error: "The studio is locked." };
  }

  try {
    const value = await work();
    paths.forEach((path) => revalidatePath(path, "layout"));
    return { ok: true, value };
  } catch (error) {
    return { ok: false, error: userMessage(error) };
  }
}

export async function createTeam(input: {
  name: string;
  remit: string;
  description: string;
}) {
  return attempt(() => registry.createTeam(input), ["/"]);
}

export async function createProject(input: { teamSlug: string; name: string }) {
  return attempt(() => registry.createProject(input), ["/", `/teams/${input.teamSlug}`]);
}

export async function filePrototype(input: {
  prototypeSlug: string;
  projectSlug: string | null;
}) {
  return attempt(() => registry.filePrototype(input), ["/"]);
}

export async function updatePrototype(input: Parameters<typeof registry.updatePrototype>[0]) {
  return attempt(() => registry.updatePrototype(input), ["/"]);
}

export async function renameVersion(input: Parameters<typeof registry.renameVersion>[0]) {
  return attempt(() => registry.renameVersion(input), ["/"]);
}

export async function removePage(input: Parameters<typeof registry.removePage>[0]) {
  return attempt(() => registry.removePage(input), ["/"]);
}

export async function deletePrototype(input: Parameters<typeof registry.deletePrototype>[0]) {
  return attempt(() => registry.deletePrototype(input), ["/"]);
}

export async function setReadyForDev(input: Parameters<typeof registry.setReadyForDev>[0]) {
  return attempt(() => registry.setReadyForDev(input), ["/"]);
}

export async function deleteVersion(input: Parameters<typeof registry.deleteVersion>[0]) {
  return attempt(() => registry.deleteVersion(input), ["/"]);
}

/**
 * Adding a prototype by hand, from an HTML file. The file is uploaded to the
 * store and served from there, so the prototype is genuinely here — and
 * nothing is redeployed to make it appear.
 */
export async function createPrototype(form: FormData) {
  const file = form.get("html");
  if (!(file instanceof File) || file.size === 0) {
    return { ok: false as const, error: "Choose an HTML file to upload." };
  }
  if (file.size > IMAGE_MAX_BYTES) {
    return { ok: false as const, error: "That file is larger than 4MB." };
  }

  const bytes = await file.arrayBuffer();

  return attempt(
    () =>
      registry.saveVersion({
        name: String(form.get("name") ?? ""),
        description: String(form.get("description") ?? ""),
        changes: String(form.get("changes") ?? ""),
        teamSlug: String(form.get("teamSlug") ?? ""),
        projectSlug: (form.get("projectSlug") as string) || null,
        by: String(form.get("by") ?? ""),
        html: bytes,
      }),
    ["/"],
  );
}

/**
 * Saving visual edits as a new version. The edits arrive as JSON, and each
 * replaced image as a file named by the path it will be kept at.
 */
export async function saveEdits(form: FormData) {
  const images: { path: string; content: ArrayBuffer }[] = [];
  for (const [key, value] of form.entries()) {
    if (!key.startsWith(`${EDIT_IMAGE_DIR}/`) || !(value instanceof File)) continue;
    if (!/^_edits\/[\w.-]+$/.test(key)) return { ok: false as const, error: "That image has an odd name." };
    if (value.size > IMAGE_MAX_BYTES) return { ok: false as const, error: "Images can be up to 4MB each." };
    images.push({ path: key, content: await value.arrayBuffer() });
  }

  const slug = String(form.get("slug") ?? "");
  let edits: Edit[];
  try {
    edits = editsSchema.parse(JSON.parse(String(form.get("edits") ?? "[]")));
  } catch {
    return { ok: false as const, error: "Those edits couldn't be read." };
  }

  return attempt(
    () =>
      registry.saveEditedVersion({
        slug,
        baseVersionId: String(form.get("baseVersionId") ?? ""),
        edits,
        images,
        by: String(form.get("by") ?? ""),
        variant: form.get("variantLabel")
          ? {
              id: String(form.get("variantId") ?? ""),
              label: String(form.get("variantLabel")).slice(0, 60),
              basedOn: String(form.get("variantBasedOn") ?? "") || undefined,
            }
          : undefined,
      }),
    ["/"],
  );
}

/** Comments on one version of a prototype. They are not in any prerendered page, so nothing is revalidated. */
export async function listComments(slug: string, version: string) {
  return attempt(() => comments.readComments(slug, version), []);
}

export async function addComment(input: Parameters<typeof comments.addComment>[0]) {
  return attempt(() => comments.addComment(input), []);
}

/** A review link's token for a version, for the QR code: a phone that scans it can leave comments. `version` is the folder form (v0-2). */
export async function reviewToken(slug: string, version: string, forever = false) {
  return attempt(async () => mintReviewToken(slug, version, { forever }), []);
}

/** The link to a version's copy document on its own page, which opens without the password. `key` is the version it is stored under (v2.0). */
export async function copyDocLink(slug: string, key: string) {
  return attempt(async () => `/d/${mintShareToken(slug, key)}`, []);
}

/** A link that opens without the password, for sharing outside the studio. It follows the latest version, or with `key` (the version it is stored under, v2.0) stays on that one. */
export async function shareLink(slug: string, key?: string, dev?: boolean) {
  return attempt(async () => `/s/${mintShareToken(slug, key ?? LATEST, undefined, dev)}`, []);
}

/**
 * What somebody with a share link may do to the comments on that one version:
 * read them, add one, reply, like. The token names the prototype and the
 * version, so none of these can reach anything else, and none needs the door.
 * Resolving and deleting stay with the studio.
 */
async function shared<T>(token: string, work: (at: { slug: string; version: string }) => Promise<T>): Promise<WriteResult<{ value: T }>> {
  const named = await resolveShareToken(token);
  if (!named) return { ok: false, error: "This share link isn't valid." };
  try {
    return { ok: true, value: await work({ slug: named.slug, version: named.key }) };
  } catch (error) {
    return { ok: false, error: userMessage(error) };
  }
}

/** `doc`: the comments of the copy document, which belongs to the prototype, not to the version the link opens. */
export async function listSharedComments(token: string, doc = false) {
  return shared(token, (at) => comments.readComments(at.slug, doc ? comments.DOC : at.version));
}

export async function addSharedComment(token: string, input: Omit<Parameters<typeof comments.addComment>[0], "slug" | "version">, doc = false) {
  return shared(token, (at) => comments.addComment({ ...input, ...at, version: doc ? comments.DOC : at.version }));
}

export async function likeSharedComment(token: string, input: Omit<Parameters<typeof comments.setLiked>[0], "slug" | "version">, doc = false) {
  return shared(token, (at) => comments.setLiked({ ...input, ...at, version: doc ? comments.DOC : at.version }));
}

/** The wording suggested for a version's text (Content mode), by someone with its share link: read it, change it. It is kept beside the version, never in it. */
export async function listSharedContent(token: string, language = "en") {
  return shared(token, (at) => content.readContent(at.slug, at.version, false, language));
}

export async function changeSharedContent(token: string, op: unknown, by: string, language = "en") {
  return shared(token, (at) => content.changeContent(at.slug, at.version, op, by, language));
}

/** The words of the version a share link opens, for the document in Content mode (null when it carries none). */
export async function listSharedCopy(token: string, language = "en", scoped = false, since?: string) {
  return shared(token, (at) => content.readCopyLines(at.slug, at.version, language, scoped ? "asked" : "doc", since));
}

/** The version a share link opens now (a link to the latest moves on at each push): what a reader has seen once they have read the document. */
export async function sharedCopyVersion(token: string) {
  return shared(token, async (at) => at.version);
}

/** The words writers have handed in for a pushed version, as the rows the copy review takes (see `suggestedCopyRows`), and which suggestion each is. */
export async function suggestedCopy(slug: string, version: string, language = "en") {
  return attempt(() => copyDocs.suggestedCopyRows(slug, version, language), []);
}

/** The lines writers handed in for a version, to review: only lines with words that differ from the page's, as the store keeps them. Readable anywhere; taking them into the prototype is a different step. */
export async function copyToReview(slug: string, version: string, language = "en") {
  return attempt(async () => {
    const lines = await content.readContent(slug, version, true, language);
    return lines.filter((line) => line.line !== null && line.options.some((option) => option.sent && option.text.trim() && option.text.trim() !== line.was.trim()));
  }, []);
}

/** A comment on a line of copy from the person looking after it: a note on the line, which the writer sees in their link, and a message on Slack to them. */
export async function commentOnCopy(slug: string, version: string, where: { line: number | null; selector: string; node?: number; was: string }, text: string, by: string, writer?: string, language = "en", question = false) {
  return attempt(async () => {
    await content.changeContent(slug, version, { kind: "note", ...where, id: crypto.randomUUID(), text, question: question || undefined }, by, language);
    // The writer is told on Slack. Never the reason the comment is lost.
    if (writer) await copyRequests.tellWriterOfComment(slug, version, writer, where.was, text.trim(), by).catch((error) => console.error("telling the writer failed", error));
  }, []);
}

/** Decides on suggestions (or takes the decision back): saved anywhere, written into the prototype's files later from the machine that has them. */
export async function acceptCopy(slug: string, version: string, ids: string[], by: string, undo = false, language = "en") {
  return attempt(async () => {
    await content.changeContent(slug, version, { kind: "accept", ids, undo }, by, language);
  }, []);
}

/** Marks suggestions as taken into the prototype's words, by the person looking after the copy, so they stop waiting to be looked at. */
export async function approveSuggestions(slug: string, version: string, ids: string[], by: string, language = "en") {
  return attempt(async () => {
    await content.changeContent(slug, version, { kind: "approve", ids }, by, language);
  }, []);
}

/** What to choose from when sending a prototype to a copywriter: the pushed version's lines, and the lines chosen last time. */
export async function copywriterChoices(slug: string) {
  return attempt(() => content.copyChoices(slug), []);
}

/** What the copy document can show, and what it shows now. */
export async function docLines(slug: string, version: string) {
  return attempt(() => content.docLineChoices(slug, version), []);
}

/** Chooses which lines the version's copy document shows (null: all). */
export async function setDocLines(slug: string, version: string, keys: string[] | null) {
  return attempt(() => content.chooseDocLines(slug, version, keys), []);
}

/** Asks people to write the chosen lines of the latest pushed version. Saved first; Slack tells them after. */
export async function requestCopy(input: Parameters<typeof copyRequests.requestCopy>[0]) {
  return attempt(() => copyRequests.requestCopy(input), []);
}

/** A prototype's copy requests, newest first, without anybody's personal key. */
export async function listCopyRequests(slug: string) {
  return attempt(() => copyRequests.listCopyRequests(slug), []);
}

/** A person's personal link to a review or copy request, to send by other means than Slack. Behind the door: a key is for the one person it is in. */
export async function requestLink(kind: "review" | "copy", slug: string, id: string, name: string) {
  return attempt(() => (kind === "review" ? reviews.reviewerLink(slug, id, name) : copyRequests.writerLink(slug, id, name)), []);
}

/** Every prototype's copy requests, for the Collaborate page. */
export async function listAllCopyRequests() {
  return attempt(() => copyRequests.listAllCopyRequests(), []);
}

/** Puts a copy request away, or takes it back out. */
export async function setCopyClosed(slug: string, id: string, closed: boolean) {
  return attempt(() => copyRequests.setCopyClosed(slug, id, closed), []);
}

/** Changes the message with a copy request. */
export async function editCopyRequest(slug: string, id: string, message: string) {
  return attempt(() => copyRequests.editCopyRequest(slug, id, message), []);
}

/** Takes a copy request away for good. */
export async function deleteCopyRequest(slug: string, id: string) {
  return attempt(() => copyRequests.deleteCopyRequest(slug, id), []);
}

/** Changes a review request's message and due day. */
export async function editReview(slug: string, id: string, input: { message: string; due?: string; dueBy?: "lunch" | "eod" }) {
  return attempt(() => reviews.editReview(slug, id, input), []);
}

/** Takes a review request away for good. */
export async function deleteReview(slug: string, id: string) {
  return attempt(() => reviews.deleteReview(slug, id), []);
}

/** Renames a step of the process. */
export async function renameStep(slug: string, id: string, name: string) {
  return attempt(() => processSteps.renameStep(slug, id, name), []);
}

/** Takes a step out of the process for good. */
export async function deleteStep(slug: string, id: string) {
  return attempt(() => processSteps.deleteStep(slug, id), []);
}

/** Puts a review request away, or takes it back out. */
export async function setReviewClosed(slug: string, id: string, closed: boolean) {
  return attempt(() => reviews.setReviewClosed(slug, id, closed), []);
}

/** A writer opening their personal link: the key says who they are and is looked for in the stored request, so it needs no door. */
export async function openCopyAs(slug: string, id: string, key: string) {
  return asReviewer(() => copyRequests.openCopyAs(slug, id, key));
}

/** The same, from inside the studio, where the door is what lets it in. */
export async function listContent(slug: string, version: string) {
  return attempt(() => content.readContent(slug, version), []);
}

export async function changeContent(slug: string, version: string, op: unknown, by: string) {
  return attempt(() => content.changeContent(slug, version, op, by), []);
}

/** A version's canvas: where its screens, frames and layers were put. Saved by the studio, read by the studio and, view only, by a share link. */
export async function loadCanvas(slug: string, version: string) {
  return attempt(() => canvases.readCanvas(slug, version), []);
}

/** What changed on a canvas since the cloud's copy (see `canvas-doc.ts`), merged into what is saved. */
export async function patchCanvas(slug: string, version: string, patch: Parameters<typeof canvases.saveCanvasPatch>[2], by?: string) {
  return attempt(() => canvases.saveCanvasPatch(slug, version, patch, by), []);
}

export async function loadCanvasImage(slug: string, name: string) {
  return attempt(() => canvases.readCanvasImage(slug, name), []);
}

export async function storeCanvasImage(slug: string, name: string, data: string) {
  return attempt(() => canvases.saveCanvasImage(slug, name, data), []);
}

/**
 * A share link's sticky notes: the one thing a link may add to a canvas (a Dev link may not). What it can change is only the notes its browser made
 * (see `saveSharedStickies`); the link names the version, so it can't be pointed at another.
 */
export async function patchSharedCanvas(token: string, patch: unknown, owner: string, by?: string): Promise<WriteResult<{ value: string }>> {
  const named = await resolveShareToken(token);
  if (!named || named.dev) return { ok: false, error: "This share link can't leave notes." };
  try {
    return { ok: true, value: await canvases.saveSharedStickies(named.slug, named.key, patch, owner, by) };
  } catch (error) {
    return { ok: false, error: userMessage(error, "The note couldn't be saved.") };
  }
}

/** The canvas a share link opens on, and its pictures: read only, and only of the version the link names. */
export async function loadSharedCanvas(token: string) {
  return shared(token, (at) => canvases.readCanvas(at.slug, at.version));
}

export async function loadSharedCanvasImage(token: string, name: string) {
  return shared(token, (at) => canvases.readCanvasImage(at.slug, name));
}

export async function likeComment(input: Parameters<typeof comments.setLiked>[0]) {
  return attempt(() => comments.setLiked(input), []);
}

/** A live version's design-system components, and when one is named, its props (see `design-system.ts`). */
export async function designSystemOf(slug: string, name?: string) {
  return attempt(() => system.designSystem(slug, name), []);
}

/** The same for a share link, which names the prototype and nothing else. */
export async function sharedDesignSystem(token: string) {
  return shared(token, (at) => system.designSystem(at.slug));
}

/** A version's colour tokens, from its design system's stylesheet (see `designTokens`). */
export async function designTokensOf(slug: string) {
  return attempt(() => system.designTokens(slug), []);
}

/**
 * A version's handoff (see `handoff.ts`), and the designer's decisions on it. Read by the browser, like comments, so the
 * page stays prerendered; nothing prerendered shows it, so nothing is revalidated. `key` is the version's stored key.
 */
export async function readHandoff(slug: string, key: string) {
  return attempt(() => handoff.readHandoff(slug, key), []);
}

export async function handoffPublicOf(slug: string, key: string) {
  return attempt(() => handoff.handoffPublic(slug, key), []);
}

export async function handoffStatusOf(slug: string, key: string) {
  return attempt(() => handoff.handoffStatus(slug, key), []);
}

export async function decideFinding(input: Parameters<typeof handoff.decide>[0]) {
  return attempt(() => handoff.decide(input), []);
}

/** A component marked as new on the canvas, or taken off again (see `markComponent`). */
export async function markHandoffComponent(input: Parameters<typeof handoff.markComponent>[0]) {
  return attempt(() => handoff.markComponent(input), []);
}

export async function unmarkHandoffComponent(input: Parameters<typeof handoff.unmarkComponent>[0]) {
  return attempt(() => handoff.unmarkComponent(input), []);
}

export async function signOffHandoff(input: Parameters<typeof handoff.signOff>[0]) {
  return attempt(() => handoff.signOff(input), []);
}

/** Does what the decisions say that a script can, in the prototype's code on this machine; and takes it back. */
export async function applyHandoffDecisions(input: Parameters<typeof handoff.applyHandoff>[0]) {
  return attempt(() => handoff.applyHandoff(input), []);
}

export async function undoHandoffDecisions(input: Parameters<typeof handoff.undoHandoffApply>[0]) {
  return attempt(() => handoff.undoHandoffApply(input), []);
}

/** What this prototype changes against production, for the handoff (see `change-set.ts`). Only on this machine, where the files are. */
export async function buildHandoffPackage(slug: string, name: string) {
  return attempt(() => changeSet.buildChangeSet(slug, name), []);
}

/** Notes for the developers, drafted for a flow just recorded (see `flow-notes.ts`): read from the prototype's code on this machine, nothing saved. */
export async function draftNotesForFlow(slug: string, flow: import("@/lib/flow-notes").FlowToNote) {
  return attempt(() => flowNotes.draftFlowNotes(slug, flow), []);
}
/** Cleanup (see `cleanup.ts`): what in the prototype's own files has a name in its design system, what to keep as it is, and the fixes chosen. Only on this machine, where the files are. */
export async function scanCleanup(slug: string, only?: string[]) {
  return attempt(() => cleanup.scanPrototype(slug, only), []);
}
export async function keepCleanup(slug: string, ids: string[]) {
  return attempt(() => cleanup.keepFindings(slug, ids), []);
}
/** Puts the type styles' classes in the prototype's stylesheet (see `type-styles-install.ts`), for a text on the canvas that names one. */
export async function installTypeStyles(slug: string) {
  return attempt(async () => typeStyleInstall.installTypeStyles(workingFolder(slug)), []);
}
/** A new variant of the prototype's main frame, a copy of it (or of another variant) in code, picked with the Variant control (see `variant-copy.ts`). */
export async function makeFrameVariant(slug: string, from: string, label?: string) {
  return attempt(() => makeVariant(workingFolder(slug), PRODUCTION, from, label), []);
}
/** A variant's name, which is its layer's and the control's option. */
export async function renameFrameVariant(slug: string, id: string, label: string) {
  return attempt(() => renameVariant(workingFolder(slug), id, label), []);
}
export async function applyCleanupFixes(slug: string, chosen: { id: string; option: number }[], only?: string[]) {
  return attempt(() => cleanup.applyCleanup(slug, chosen, only), []);
}

/** Puts back the last thing the studio wrote into this live version's files, or writes it again (see `written-history.ts`). */
export async function stepWritten(slug: string, direction: "undo" | "redo") {
  return attempt(() => liveEdits.stepLiveWrite(slug, direction), []);
}

/** Writes the edits made on a live version into its source, on this machine (see `live-edits.ts`). Pictures arrive as files named by the path their edit uses. */
export async function saveLiveEdits(form: FormData) {
  let edits: Edit[];
  try {
    edits = editsSchema.parse(JSON.parse(String(form.get("edits") ?? "[]")));
  } catch {
    return { ok: false as const, error: "Those edits couldn't be read." };
  }
  const uploads = new Map<string, liveEdits.Upload>();
  for (const [key, value] of form.entries()) {
    if (!key.startsWith(`${EDIT_IMAGE_DIR}/`) || !(value instanceof File)) continue;
    if (!/^_edits\/[\w.-]+$/.test(key)) return { ok: false as const, error: "That image has an odd name." };
    if (value.size > IMAGE_MAX_BYTES) return { ok: false as const, error: "Images can be up to 4MB each." };
    uploads.set(key, { name: value.name, bytes: Buffer.from(await value.arrayBuffer()) });
  }
  const language = form.get("lang") ?? "en";
  if (!isLanguage(language)) return { ok: false as const, error: "That isn't a language the studio knows." };
  return attempt(() => liveEdits.saveLiveEdits(String(form.get("slug") ?? ""), edits, uploads, language), []);
}

/** Puts back what Claude changed for one of its replies on a live version, or makes the change again. */
export async function undoClaudeChange(input: Parameters<typeof comments.undoClaudeChange>[0]) {
  return attempt(() => comments.undoClaudeChange(input), []);
}

export async function deleteComment(input: Parameters<typeof comments.removeComment>[0]) {
  return attempt(() => comments.removeComment(input), []);
}

export async function editNote(input: Parameters<typeof comments.setNoteText>[0]) {
  return attempt(() => comments.setNoteText(input), []);
}

export async function resolveComment(input: Parameters<typeof comments.setResolved>[0]) {
  return attempt(() => comments.setResolved(input), []);
}

/**
 * The studio's key, for the setup guide to show to someone signed in: the installer asks for it once.
 * It is asked for rather than written into the page, so it stays out of the code that is sent to everyone.
 */
export async function studioPassword() {
  if (!(await isUnlocked())) return "";
  return studioKey() ?? "";
}

/** What a browser needs to subscribe this device to notifications. */
export async function pushKey() {
  return attempt(async () => push.pushPublicKey(), []);
}

export async function enablePush(subscription: unknown, name: string) {
  return attempt(() => push.addDevice(subscription, name), []);
}

export async function disablePush(endpoint: string) {
  return attempt(() => push.removeDevice(endpoint), []);
}

/** The latest comments across the studio, for the bell. */
/** The registry's fingerprint, for an open tab to ask whether it is behind (see `RegistrySnapshot.stamp`). */
export async function registryStamp() {
  return attempt(async () => (await getRegistrySnapshot()).stamp, []);
}

export async function listActivity() {
  return attempt(() => activity.readActivity(), []);
}

/** Who has asked from the Mac app's setup to be let into the studio's repositories, and hasn't been yet. */
export async function listAccessRequests() {
  return attempt(async () => (await access.readAccessRequests()).filter((ask) => !ask.allowed), []);
}

/** Lets them in: invites them to the repositories with this studio's GitHub sign-in (their app accepts by itself). */
export async function allowAccessRequest(login: string) {
  if (!/^[a-z\d](?:[a-z\d-]{0,38})$/i.test(login)) return { ok: false as const, error: "That isn't a GitHub username." };
  return attempt(() => access.allowAccess(login), []);
}

/** Sends this device a test notification, so a refusal can be seen. */
export async function testPush(endpoint: string) {
  return attempt(() => push.sendTest(endpoint), []);
}

/** Whether Slack is connected, the names of everyone who can be told on it, and the caller's own member id. */
export async function slackState(name: string) {
  return attempt(async () => {
    const people = await slack.slackPeople();
    return { connected: slack.slackConnected(), people: Object.values(people).map((person) => person.name), mine: people[name.trim().toLowerCase()]?.id ?? "" };
  }, []);
}

/** Saves which Slack member a person is; empty takes it away. */
export async function saveSlackId(name: string, id: string) {
  return attempt(() => slack.setSlackId(name, id), []);
}

/** Sends a person a test message on Slack, so a refusal can be seen. */
export async function testSlack(name: string) {
  return attempt(() => slack.sendSlackTest(name), []);
}

/** A prototype's review requests, newest first, without anybody's personal key. */
export async function listReviews(slug: string) {
  return attempt(async () => reviews.publicReviews(await reviews.readReviews(slug)), []);
}

/** The review requests the Feedback page doesn't have yet: all of them without a `since`, else only those that changed after it. */
export async function reviewChanges(since?: string) {
  return attempt(() => reviews.feedbackSince(since), []);
}

/** The studio's people: names, and a Slack photo for those who have one. */
export async function listPeople() {
  return attempt(async () => (await directory.readDirectory()).map(({ name, image }) => ({ name, image })), []);
}

/** Everyone in the Slack workspace who can be asked to review. */
export async function slackMembers() {
  return attempt(() => slack.slackMembers(), []);
}

/**
 * What the person a review link is for may do: see where they have got to, open it, send their review. The link's key says who
 * they are and is looked for in the stored request, so none of these needs the door, and none reaches anybody else's part.
 */
async function asReviewer<T>(work: () => Promise<T>): Promise<WriteResult<{ value: T }>> {
  try {
    return { ok: true, value: await work() };
  } catch (error) {
    return { ok: false, error: userMessage(error) };
  }
}

export const reviewStateAs = async (slug: string, id: string, key: string) => asReviewer(() => reviews.reviewerState(slug, id, key));
export const openReviewAs = async (slug: string, id: string, key: string) => asReviewer(() => reviews.openReviewAs(slug, id, key));
export const finishReviewAs = async (slug: string, id: string, key: string, response: string) => asReviewer(() => reviews.finishReviewAs(slug, id, key, response));

/** Asks people to review a version. Saved first; Slack tells them after. */
export async function requestReview(input: Parameters<typeof reviews.requestReview>[0]) {
  return attempt(() => reviews.requestReview(input), []);
}

/** Design QA, on this machine only (see `design-qa.ts`). */
export async function listQaBranches() {
  return attempt(() => designQa.listBranches(), []);
}
export async function listQaItems() {
  return attempt(() => designQa.listItems(), []);
}
export async function newQaItem(branch: string, ticketUrl: string) {
  return attempt(() => designQa.createItem(branch, ticketUrl), []);
}
export async function startQaItem(id: string) {
  return attempt(() => designQa.startItem(id), []);
}
export async function stopQaItem(id: string) {
  return attempt(() => designQa.stopItem(id), []);
}
export async function pullQaItem(id: string, mode: "check" | "overwrite" | "keep") {
  return attempt(() => designQa.pullItem(id, mode), []);
}
export async function archiveQaItem(id: string, archived: boolean) {
  return attempt(() => designQa.archiveItem(id, archived), []);
}
export async function discardQaItem(id: string) {
  return attempt(() => designQa.discardFailed(id), []);
}
export async function openQaInITerm(id: string) {
  return attempt(() => designQa.openInITerm(id), []);
}
export async function revealQaFolder(id: string) {
  return attempt(() => designQa.revealItem(id), []);
}

/** A prototype's copy documents, made on this machine only (see `copy-docs.ts`). */
export async function readCopyDocs(slug: string) {
  return attempt(() => copyDocs.readCopyDocs(slug), []);
}
export async function createCopyDoc(slug: string, name: string, kind: copyDocs.CopyKind, notionUrl?: string, keys?: string[], languages?: string[]) {
  return attempt(() => copyDocs.createCopyDoc(slug, name, kind, notionUrl, keys, languages), []);
}
/** Keeps the live version's copy order, as read from its page (see `content.saveCopyOrder`). */
export async function saveCopyOrder(slug: string, lines: number[]) {
  return attempt(() => content.saveCopyOrder(slug, lines), []);
}
export async function readCopySections(slug: string) {
  return attempt(() => copyDocs.readCopySections(slug), []);
}
export async function linkCopyDoc(slug: string, name: string, kind: copyDocs.CopyKind, url: string) {
  return attempt(() => copyDocs.linkCopyDoc(slug, name, kind, url), []);
}
export async function deleteCopyDoc(slug: string, kind: copyDocs.CopyKind) {
  return attempt(() => copyDocs.deleteCopyDoc(slug, kind), []);
}
export async function forgetCopyDoc(slug: string, kind: copyDocs.CopyKind) {
  return attempt(() => copyDocs.forgetCopyDoc(slug, kind), []);
}
export async function clearCopyDocsTask(slug: string, kind: copyDocs.CopyKind) {
  return attempt(() => copyDocs.clearCopyDocsTask(slug, kind), []);
}
export async function previewCopyImport(slug: string, rows: Parameters<typeof copyDocs.previewCopyImport>[1], language = "en") {
  return attempt(() => copyDocs.previewCopyImport(slug, rows, language), []);
}
export async function applyCopyImport(slug: string, changes: Parameters<typeof copyDocs.applyCopyImport>[1], language = "en") {
  return attempt(() => copyDocs.applyCopyImport(slug, changes, language), []);
}
export async function previewClaudeUpdate(slug: string) {
  return attempt(() => copyDocs.previewClaudeUpdate(slug), []);
}
export async function updateClaudeDoc(slug: string, keys: string[]) {
  return attempt(() => copyDocs.updateClaudeDoc(slug, keys), []);
}
export async function retryCopyDocDelete(slug: string, kind: copyDocs.CopyKind) {
  return attempt(() => copyDocs.retryCopyDocDelete(slug, kind), []);
}
export async function dismissCopyDocDelete(slug: string, kind: copyDocs.CopyKind) {
  return attempt(() => copyDocs.dismissCopyDocDelete(slug, kind), []);
}
export async function pullCopyFromDoc(slug: string) {
  return attempt(() => copyDocs.pullClaudeDoc(slug), []);
}

/** The sections of a prototype's copy, to say which one each of its pictures is in (see `export-images.ts`). */
export async function listCopySections(slug: string) {
  return attempt(() => imageExport.copySections(slug), []);
}

/** A prototype's own steps: a handoff, or any other named step. Copy and review steps are its requests. */
export async function listSteps(slug: string) {
  return attempt(() => processSteps.listSteps(slug), []);
}

/** Adds a step to a prototype's process. */
export async function addStep(slug: string, kind: "handoff" | "other", name: string, by?: string) {
  return attempt(() => processSteps.addStep(slug, kind, name, by), []);
}

/** Notes that a handoff was updated. */
export async function updateHandoffStep(slug: string, id: string, by?: string) {
  return attempt(() => processSteps.updateStep(slug, id, by), []);
}

/** Finishes a step, or takes that back. */
export async function setStepClosed(slug: string, id: string, closed: boolean) {
  return attempt(() => processSteps.setStepClosed(slug, id, closed), []);
}

/** The Storyblok story a prototype is linked to, or nothing. */
export async function readStoryblokLink(slug: string) {
  return attempt(() => storyblok.linked(slug), []);
}

/** Which fields of Storyblok's components are copy: the ones waiting for a decision, and the ones taken as settings. */
export async function readStoryblokFields() {
  return attempt(() => storyblok.readFields(), []);
}

/** Says whether a field of a Storyblok component is copy. */
export async function setStoryblokField(component: string, field: string, flag: "copy" | "skip" | "check") {
  return attempt(() => storyblok.setFlag(component, field, flag), []);
}

/** Pulls a section of the copy into the linked story, or puts it back among the other sections, and reads the story again. */
export async function includeStoryblokSection(slug: string, section: string, on: boolean) {
  return attempt(() => storyblok.setIncluded(slug, section, on), []);
}

/** What sending the chosen lines would change in the story, from the story as it is now. Writes nothing. */
export async function planStoryblokPush(slug: string) {
  return attempt(() => storyblok.planPush(slug), []);
}

/** Saves the chosen lines into the story as a draft. Never publishes. */
export async function sendStoryblokDraft(slug: string) {
  return attempt(() => storyblok.sendDraft(slug), []);
}

/** The lines chosen to send to the story. */
export async function chooseStoryblokLines(slug: string, keys: string[]) {
  return attempt(() => storyblok.choose(slug, keys), []);
}

/** Reads a Storyblok story (the one pasted, or the one already linked) and matches its words to the prototype's copy. Writes nothing to Storyblok. */
export async function pullStoryblok(slug: string, address?: string) {
  return attempt(() => storyblok.pull(slug, address), []);
}
