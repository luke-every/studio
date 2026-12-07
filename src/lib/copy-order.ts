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
