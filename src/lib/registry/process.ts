import "server-only";

import { stepsFileSchema, type ProcessStep } from "@/lib/process";

import { isStoreConfigured, readStoreFileShared, updateStoreFile } from "./store";
import { named } from "./write";

/** A prototype's own steps (see `lib/process.ts`), one file each, read-modify-write like its requests. */

function pathFor(slug: string) {
  // This comes from the browser and becomes a path, so it is checked here.
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) throw new Error("That isn't a prototype.");
  return `process/${slug}.json`;
}

export async function listSteps(slug: string): Promise<ProcessStep[]> {
  const text = await readStoreFileShared(pathFor(slug));
  return text ? stepsFileSchema.parse(JSON.parse(text)) : [];
}

export async function addStep(slug: string, kind: ProcessStep["kind"], name: string, by?: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  const title = name.trim();
  if (!title) throw new Error("Name the step.");
  const step: ProcessStep = { id: crypto.randomUUID(), kind, name: title.slice(0, 80), by: named(by).name, at: new Date().toISOString() };
  await updateStoreFile(pathFor(slug), (text) => ({
    content: JSON.stringify([...(text ? stepsFileSchema.parse(JSON.parse(text)) : []), step]),
    message: `Process of ${slug}: ${step.name}`,
  }));
  return step;
}

/** Finishes a step, or takes that back. */
export async function setStepClosed(slug: string, id: string, closed: boolean) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? stepsFileSchema.parse(JSON.parse(text)) : [];
    if (!all.some((item) => item.id === id)) throw new Error("That step isn't here any more.");
    const at = new Date().toISOString();
    return { content: JSON.stringify(all.map((item) => (item.id === id ? { ...item, closedAt: closed ? (item.closedAt ?? at) : undefined } : item))), message: `Process of ${slug}: ${closed ? "finished" : "reopened"} a step` };
  });
}

/** Notes that a handoff was updated: the date and who did it. */
export async function updateStep(slug: string, id: string, by?: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? stepsFileSchema.parse(JSON.parse(text)) : [];
    if (!all.some((item) => item.id === id)) throw new Error("That step isn't here any more.");
    const update = { at: new Date().toISOString(), by: named(by).name };
    return { content: JSON.stringify(all.map((item) => (item.id === id ? { ...item, updates: [...(item.updates ?? []), update] } : item))), message: `Process of ${slug}: updated the handoff` };
  });
}

/** Renames a step. */
export async function renameStep(slug: string, id: string, name: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  const title = name.trim();
  if (!title) throw new Error("Name the step.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? stepsFileSchema.parse(JSON.parse(text)) : [];
    if (!all.some((item) => item.id === id)) throw new Error("That step isn't here any more.");
    return { content: JSON.stringify(all.map((item) => (item.id === id ? { ...item, name: title.slice(0, 80) } : item))), message: `Process of ${slug}: renamed a step` };
  });
}

/** Takes a step out of the trail, for good. Asked for by name, and confirmed, by the person who looks after it. */
export async function deleteStep(slug: string, id: string) {
  if (!isStoreConfigured()) throw new Error("No content repository is connected, so nothing can be saved.");
  await updateStoreFile(pathFor(slug), (text) => {
    const all = text ? stepsFileSchema.parse(JSON.parse(text)) : [];
    return { content: JSON.stringify(all.filter((item) => item.id !== id)), message: `Process of ${slug}: removed a step` };
  });
}
