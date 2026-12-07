/**
 * A link to a section of the copy on the canvas of a shared version: the share link's page, which finds the section in the design by a few of its lines
 * (`find`, see `Group.find`) and zooms to it, and shows the whole screen when it can't. The same address the Claude and Notion docs carry for each section.
 */
export function sectionLink(token: string, find: string[] | undefined) {
  const lines = (find ?? []).filter((line) => !line.includes("|"));
  if (!lines.length) return null;
  return `/s/${token}?find=${lines.map((line) => encodeURIComponent(line).replace(/\(/g, "%28").replace(/\)/g, "%29")).join("%7C")}#canvas`;
}
