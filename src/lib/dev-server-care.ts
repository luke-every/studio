/** Which of the studio's own running servers to stop to make room for another: the one unused longest, never one with a session in it, and none while there is room. */
export function pickToStop(own: { slug: string; last: number }[], busy: Set<string>, most: number): string | undefined {
  if (own.length < most) return undefined;
  return own.filter((one) => !busy.has(one.slug)).sort((a, b) => a.last - b.last)[0]?.slug;
}
