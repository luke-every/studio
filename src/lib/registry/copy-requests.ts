import "server-only";

import { after } from "next/server";

import { copyRequestsFileSchema, type CopyRequest, type CopyRequestView, type CopyStage } from "@/lib/copy-requests";
import { isLanguage, languageName } from "@/lib/languages";
import { getPrototype } from "@/lib/registry";

import { chooseCopyLines, readContent } from "./content";
import { rememberPeople } from "./directory";
import { linkLine, liveUrl, matchMember, slackMembers, tellOnSlack, tellSlackId } from "./slack";
import { isStoreConfigured, readStoreFileShared, updateStoreFile } from "./store";
import { named } from "./write";

/** Copy requests, one file per prototype beside the review requests (see `lib/copy-requests.ts`). Read-modify-write like them. */

function pathFor(slug: string) {
  // This comes from the browser and becomes a path, so it is checked here.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("That isn't a prototype.");
  return `copy-requests/${slug}.json`;
}

async function readRequests(slug: string): Promise<CopyRequest[]> {
  const text = await readStoreFileShared(pathFor(slug));
  return text ? copyRequestsFileSchema.parse(JSON.parse(text)) : [];
}

/** Which prototypes have any copy requests, so the studio-wide page reads those files and not every prototype's. */
const INDEX = "copy-requests/_index.json";

async function noteIndexed(slug: string) {
  try {
    await updateStoreFile(INDEX, (text) => {
      const slugs = text ? (JSON.parse(text) as string[]) : [];
      return { content: JSON.stringify(slugs.includes(slug) ? slugs : [...slugs, slug]), message: `Copy requests on ${slug}` };
    });
  } catch (error) {
    console.error("noting a copy request failed", error);
  }
}

/** Every prototype's copy requests, for the Collaborate page: newest first, each with its prototype. */
export async function listAllCopyRequests() {
  const text = await readStoreFileShared(INDEX);
  const slugs = text ? (JSON.parse(text) as string[]) : [];
  const all = await Promise.all(slugs.map(async (slug) => (await listCopyRequests(slug).catch(() => [])).map((request) => ({ ...request, slug }))));
  return all.flat().sort((a, b) => b.at.localeCompare(a.at));
}

/** The person who asked puts a request away, or takes it back out. Nobody is told. */
export async function setCopyClosed(slug: string, id: string, closed: boolean) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? copyRequestsFileSchema.parse(JSON.parse(text)) : [];
    if (!all.some((item) => item.id === id)) throw new Error("That copy request isn't here any more.");
    const at = new Date().toISOString();
    return { content: JSON.stringify(all.map((item) => (item.id === id ? { ...item, closedAt: closed ? (item.closedAt ?? at) : undefined } : item))), message: `Copy of ${slug}: ${closed ? "closed" : "reopened"}` };
  });
}

/** Changes what was said with a request. Nobody is told. */
export async function editCopyRequest(slug: string, id: string, message: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? copyRequestsFileSchema.parse(JSON.parse(text)) : [];
    if (!all.some((item) => item.id === id)) throw new Error("That copy request isn't here any more.");
    return { content: JSON.stringify(all.map((item) => (item.id === id ? { ...item, message: message.trim().slice(0, 2000) } : item))), message: `Copy of ${slug}: edited a request` };
  });
}

/** Takes a request away for good: its links stop working. The words writers handed in stay with the version. Nobody is told. */
export async function deleteCopyRequest(slug: string, id: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? copyRequestsFileSchema.parse(JSON.parse(text)) : [];
    return { content: JSON.stringify(all.filter((item) => item.id !== id)), message: `Copy of ${slug}: removed a request` };
  });
}

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/**
 * A prototype's copy requests, newest first, without anybody's key. A writer's stage comes from the version's suggestions: submitted is when
 * words or notes of theirs were last handed in (and how many lines they touch), so it can't disagree with what is there to review.
 */
export async function listCopyRequests(slug: string): Promise<CopyRequestView[]> {
  const requests = await readRequests(slug);
  // What was written for a request is read from the language it asked for: the words of a request for translations are kept apart from the English ones.
  const content = new Map<string, Awaited<ReturnType<typeof readContent>>>();
  const wanted = (request: CopyRequest) => (request.languages?.length ? request.languages : ["en"]);
  for (const request of requests) {
    const key = `${request.version}|${wanted(request).join(",")}`;
    if (!content.has(key)) content.set(key, (await Promise.all(wanted(request).map((language) => readContent(slug, request.version, false, language)))).flat());
  }
  return requests.map((request) => {
    const lines = content.get(`${request.version}|${wanted(request).join(",")}`) ?? [];
    const writing = (name: string) => request.writers.some((writer) => same(writer.name, name));
    // As `awaitingReview` says it (submitted, not taken, different from what the line says), for the words of these writers.
    const waiting = lines.filter((line) => line.line !== null && line.options.some((option) => writing(option.by) && option.sent && !option.approved && option.text.trim() && option.text.trim() !== line.was.trim())).length;
    return {
      id: request.id,
      version: request.version,
      message: request.message,
      by: request.by,
      at: request.at,
      closedAt: request.closedAt,
      languages: request.languages,
      lineCount: request.keys.length,
      waiting,
      writers: request.writers.map((writer) => {
        const sent = lines.flatMap((line) => [...line.options, ...line.notes].filter((item) => same(item.by, writer.name) && item.sent).map((item) => ({ line, at: item.sent! })));
        const submittedAt = sent.map((one) => one.at).sort().at(-1);
        const stage: CopyStage = submittedAt ? "submitted" : writer.openedAt ? "opened" : "sent";
        return { name: writer.name, stage, openedAt: writer.openedAt, submittedAt, lines: new Set(sent.map((one) => one.line)).size };
      }),
    };
  });
}

type Input = { slug: string; keys: string[]; /** Languages to translate into, besides English: makes it a request for translations. */ languages?: string[]; message: string; writers: { name: string; slackId?: string }[]; by?: string; /** Not told on Slack: the person who asked sends the links themselves. */ quiet?: boolean };

/** Asks people to write the chosen lines of the latest pushed version. Saved first; Slack tells them after. */
export async function requestCopy(input: Input) {
  const [prototype, chosenLines] = await Promise.all([getPrototype(input.slug), chooseCopyLines(input.slug, input.keys)]);
  if (!prototype) throw new Error("That prototype isn't here any more.");
  const by = named(input.by);
  // Each person once, by who they are on Slack when that is known, else by name.
  const seen = new Set<string>();
  const people = input.writers.flatMap((one) => {
    const name = one.name.trim();
    const slackId = one.slackId?.trim() || undefined;
    if (slackId && !/^[UW][A-Z0-9]{6,}$/.test(slackId)) throw new Error("One of the people chosen isn't on Slack as that. Choose them again.");
    const id = slackId ?? name.toLowerCase();
    if (!name || seen.has(id)) return [];
    seen.add(id);
    return [{ name, slackId }];
  });
  if (!people.length) throw new Error("Choose who should write it.");
  const { version, keys } = chosenLines;
  const languages = [...new Set((input.languages ?? []).filter(isLanguage).filter((one) => one !== "en"))];

  const request: CopyRequest = {
    id: crypto.randomUUID(),
    version: version.version,
    message: input.message.trim(),
    ...(languages.length ? { languages } : {}),
    keys,
    by: by.name,
    at: new Date().toISOString(),
    writers: people.map((one) => ({ ...one, key: crypto.randomUUID() })),
  };
  await updateStoreFile(pathFor(input.slug), (text) => ({
    content: JSON.stringify([request, ...(text ? copyRequestsFileSchema.parse(JSON.parse(text)) : [])]),
    message: `Copy of ${input.slug} ${request.version} requested of ${people.map((one) => one.name).join(", ")}`,
  }));

  // Everybody on it joins the studio's people, like a review's, and the prototype is indexed. Never the reason a request fails, and not waited for by the links.
  const bookkeeping = (async () => {
    try {
      const workspace = await slackMembers().catch(() => []);
      const photo = (id?: string) => workspace.find((member) => member.id === id)?.image;
      const asking = matchMember(by.name, workspace);
      await Promise.all([
        noteIndexed(input.slug),
        rememberPeople([...people.map((one) => ({ name: one.name, slackId: one.slackId, image: photo(one.slackId) })), { name: by.name, slackId: asking?.id, image: asking?.image }]),
      ]);
    } catch (error) {
      console.error("remembering people failed", error);
    }
  })();

  const links = request.writers.map((one) => {
    const path = `/c/${input.slug}/${request.id}?k=${one.key}&content=1`;
    return { name: one.name, url: liveUrl(path) ?? path };
  });
  if (input.quiet) {
    after(() => bookkeeping);
    return { id: request.id, links };
  }

  await Promise.all([
    bookkeeping,
    ...request.writers.map((one) => {
      const link = linkLine(`/c/${input.slug}/${request.id}?k=${one.key}&content=1`, "Open the copy");
      const text = `*${by.name}* asked you to ${languages.length ? `translate the copy into ${languages.map(languageName).join(", ")} for` : "write the copy for"} *${prototype.name}* ${request.version} (${keys.length} ${keys.length === 1 ? "line" : "lines"}).${request.message ? `\n>${request.message.replace(/\n/g, "\n>")}` : ""}${link}`;
      return one.slackId ? tellSlackId(one.slackId, text) : tellOnSlack(one.name, text);
    }),
  ]);
  return { id: request.id, links };
}

/** The request and person a personal link is for, or an error that can be read. The key is theirs alone and is looked for in the stored request. */
export async function copyWriterFor(slug: string, id: string, key: string) {
  const request = (await readRequests(slug)).find((item) => item.id === id);
  const writer = key ? request?.writers.find((person) => person.key === key) : undefined;
  if (!request || !writer) throw new Error("This link isn't valid.");
  return { request, writer };
}

/** A writer has opened their link. Only the first time is kept, and only the first time tells the person who asked. */
export async function openCopyAs(slug: string, id: string, key: string) {
  const { writer } = await copyWriterFor(slug, id, key);
  if (writer.openedAt) return;
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  let first = false;
  let request!: CopyRequest;
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? copyRequestsFileSchema.parse(JSON.parse(text)) : [];
    request = all.find((item) => item.id === id)!;
    const mine = request?.writers.find((person) => person.key === key);
    if (!mine) throw new Error("This link isn't valid.");
    first = !mine.openedAt;
    const at = new Date().toISOString();
    return {
      content: JSON.stringify(all.map((item) => (item.id === id ? { ...item, writers: item.writers.map((person) => (person.key === key ? { ...person, openedAt: person.openedAt ?? at } : person)) } : item))),
      message: `Copy of ${slug} ${request.version}: ${writer.name} opened it`,
    };
  });
  if (!first) return;
  const prototype = await getPrototype(slug);
  await tellOnSlack(request.by, `*${writer.name}* opened the copy request for *${prototype?.name ?? slug}* ${request.version}.${linkLine(`/prototypes/${slug}/copy`, "See the copy requests")}`);
}

/** One person's personal link to a request, to send by other means than Slack: the live address when it is known, else the path alone. */
export async function writerLink(slug: string, id: string, name: string) {
  const request = (await readRequests(slug)).find((item) => item.id === id);
  const one = request?.writers.find((person) => same(person.name, name));
  if (!one?.key) throw new Error("That person has no link on this request.");
  const path = `/c/${slug}/${id}?k=${one.key}&content=1`;
  return liveUrl(path) ?? path;
}

/**
 * Tells the copywriters on Slack about a comment on the copy document: a new one reaches every writer on an open request for the prototype, a reply
 * the writers who are in its thread, never whoever wrote it. Each gets their own link to the document. Never the reason a comment is lost.
 */
export async function tellWritersOfDocComment(slug: string, input: { by: string; text: string; quote?: string; reply: boolean; thread: string[] }) {
  try {
    const open = (await readRequests(slug)).filter((request) => !request.closedAt);
    const seen = new Set<string>();
    const prototype = await getPrototype(slug);
    for (const request of open) {
      for (const writer of request.writers) {
        const id = writer.name.trim().toLowerCase();
        if (!writer.key || seen.has(id) || same(writer.name, input.by)) continue;
        if (input.reply && !input.thread.some((name) => same(name, writer.name))) continue;
        seen.add(id);
        const link = linkLine(`/c/${slug}/${request.id}?k=${writer.key}&content=1&doc=1`, "Open the doc");
        const quote = input.quote ? `\n>${input.quote.replace(/\n/g, "\n>")}` : "";
        const text = `*${named(input.by).name}* ${input.reply ? "replied in" : "commented on"} the copy doc for *${prototype?.name ?? slug}*:${quote}\n${input.text.trim()}${link}`;
        await (writer.slackId ? tellSlackId(writer.slackId, text) : tellOnSlack(writer.name, text));
      }
    }
  } catch (error) {
    console.error("telling the writers of a comment failed", error);
  }
}

/** Tells a writer on Slack that the person looking after the copy commented on one of their lines, with their own link back to it. Nothing is said when they weren't asked through a request. */
export async function tellWriterOfComment(slug: string, version: string, writerName: string, was: string, comment: string, by: string) {
  const request = (await readRequests(slug)).find((item) => item.version === version && item.writers.some((person) => same(person.name, writerName)));
  const writer = request?.writers.find((person) => same(person.name, writerName));
  if (!request || !writer?.key) return;
  const prototype = await getPrototype(slug);
  const link = linkLine(`/c/${slug}/${request.id}?k=${writer.key}&content=1`, "Open the copy");
  const text = `*${named(by).name}* commented on your copy for *${prototype?.name ?? slug}* ${version}.\n>${was.replace(/\n/g, "\n>")}\n${comment}${link}`;
  await (writer.slackId ? tellSlackId(writer.slackId, text) : tellOnSlack(writer.name, text));
}
