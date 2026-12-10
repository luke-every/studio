/**
 * The order a copy file's sections are shown in. The file's own order is the fallback; where something says what comes first (the lines the page shows,
 * in the order it draws them, or the lines somebody chose, in the order they were listed) the sections follow it, a section by its earliest line. Sections
 * nothing mentions keep their file order after the rest. One rule for the chooser, the copy document and the copywriter's page.
 */
export function sectionsInOrder<G extends { entries: { key: string }[] }>(groups: readonly G[], keys: readonly string[]): G[] {
  const at = new Map(keys.map((key, index) => [key, index]));
  const rank = (group: G) => Math.min(...group.entries.map((entry) => at.get(entry.key) ?? Infinity));
  return groups
    .map((group, index) => ({ group, index, rank: rank(group) }))
    .sort((a, b) => (a.rank === b.rank ? a.index - b.index : a.rank - b.rank))
    .map((one) => one.group);
}

/** The keys of the lines the page shows, in the order it draws them: `seen` are their numbers in the file, in that order. */
export function keysOnPage(groups: readonly { entries: { key: string; index: number }[] }[], seen: Iterable<number>): string[] {
  const byIndex = new Map(groups.flatMap((group) => group.entries.map((entry) => [entry.index, entry.key] as const)));
  return [...seen].flatMap((index) => byIndex.get(index) ?? []);
}

/**
 * The copy lines a page's HTML shows, by their numbers in the copy file, in the order it shows them: each line carries an invisible tag (see the
 * starter's `studio-copy.ts`) in development, and in a build pushed with them. Only the page's own text is read, not its scripts and styles.
 * The same reading as /push's (`push.mjs`), which keeps it with a pushed version as `copy-order.json`.
 */
export function linesInPage(html: string): number[] {
  const text = (html.match(/<body\b[^>]*>([\s\S]*)<\/body>/i)?.[1] ?? html)
    .replace(/<(script|style|noscript|template)\b[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<[^>]+>/g, "");
  return [...new Set([...text.matchAll(/\u2060([\u200c\u200d]{16})\u2060/g)].map((found) => parseInt([...found[1]].map((bit) => (bit === "\u200d" ? "1" : "0")).join(""), 2)))];
}
