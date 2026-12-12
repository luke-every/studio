import type { RegistrySnapshot } from "./types";

/**
 * The registry as the last request read it, for the studio running on this machine (see `readRegistry`). Here, and not in
 * `read.ts`, so what changes the registry can say so without importing what reads it.
 */
type RegistryCache = { snapshot: RegistrySnapshot | null; at: number; refreshing: Promise<unknown> | null; /** Counts the times it was forgotten, so a read that began before a change can't put its old answer back. */ generation: number };
// On globalThis: the route that forgets it and the page that reads it can be separate copies of this file in the dev server.
const shared = globalThis as { __registryCache?: RegistryCache };
export const registryCache: RegistryCache = (shared.__registryCache ??= { snapshot: null, at: 0, refreshing: null, generation: 0 });

/** Something has changed the registry, or what a working copy is doing: the next read is a fresh one. */
export function forgetRegistry() {
  registryCache.snapshot = null;
  registryCache.generation += 1;
}
