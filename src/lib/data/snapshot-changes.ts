import type { Prototype, PrototypeVersion } from "@/lib/registry/types";

/** A save, as a change to the snapshot's prototypes, so it can be shown before it lands (see `Patch` in studio-store). */
export const onPrototype = (slug: string, edit: (prototype: Prototype) => Prototype) => (prototypes: Prototype[]) =>
  prototypes.map((prototype) => (prototype.slug === slug ? edit(prototype) : prototype));

export const onVersion = (slug: string, versionId: string, edit: (version: PrototypeVersion) => PrototypeVersion) =>
  onPrototype(slug, (prototype) => ({
    ...prototype,
    versions: prototype.versions.map((version) => (version.id === versionId ? edit(version) : version)),
    current: prototype.current.id === versionId ? edit(prototype.current) : prototype.current,
  }));

/** What a change made somewhere else brought, said in a line: a new prototype, a new version, or just that it is up to date. */
export function whatChanged(before: Prototype[], after: Prototype[]): { message: string; slug?: string } {
  const was = new Map(before.map((prototype) => [prototype.slug, prototype]));
  const added = after.find((prototype) => !prototype.archived && !was.has(prototype.slug));
  if (added) return { message: `${added.name} was added`, slug: added.slug };
  const grown = after.find((prototype) => !prototype.archived && prototype.versions.length > (was.get(prototype.slug)?.versions.length ?? Infinity));
  if (grown) return { message: `${grown.name} has a new version, ${grown.versions[0].version}`, slug: grown.slug };
  return { message: "Updated" };
}
