import { getPrototype } from "@/lib/registry";
import { resolveShareToken } from "@/lib/share";

/** The prototype a share link opens, and its version: the latest, or the one version the link was pinned to. */
export async function shared(token: string) {
  const named = await resolveShareToken(token);
  if (!named) return null;
  const prototype = await getPrototype(named.slug);
  const version = prototype?.versions.find((item) => item.key === named.key);
  return prototype && version?.url ? { prototype, version, dev: named.dev } : null;
}
