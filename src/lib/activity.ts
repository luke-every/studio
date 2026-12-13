/** One thing that happened in the studio that somebody may want to hear about: a comment, a reply, or a like. */
export type Activity = {
  id: string;
  at: string;
  /** Who left it. */
  author: string;
  slug: string;
  /** Dotted, as comments are filed: v0.2. */
  version: string;
  prototype: string;
  text: string;
  reply: boolean;
  /** Somebody liked a comment of the reader's, rather than leaving one. `text` is the comment liked. */
  like?: boolean;
  /** Who it is for, when it is for one person (a like): only they see it. Everyone else sees what has no one in particular. */
  to?: string;
  /**
   * Who hears about it, by name or GitHub login: the prototype's owner, and on a reply everyone who has written in the thread (the author
   * left out). Entries from before it was kept have none, and go by `to` alone.
   */
  for?: string[];
  /** The comment to open: the thread the comment or reply belongs to. Absent on the oldest entries. */
  comment?: string;
  /** Not a comment: somebody submitted this many changes of copy (Content mode) for review. Opens the prototype in Content mode. */
  content?: number;
  /** Not a comment: a note left on a line of copy (the rebrief of a line). Opens the prototype in Content mode. */
  note?: boolean;
  /** A comment on the copy document, which is kept for the prototype: it opens the prototype in Content mode, as a note does. */
  doc?: boolean;
};

/** Whether an entry is for this person (`me`: their name, and their GitHub login when known): never their own doing. */
export function isFor(item: Pick<Activity, "author" | "to" | "for">, me: { name: string; login?: string }) {
  const same = (a: string, b?: string) => !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
  if (same(item.author, me.name)) return false;
  if (item.to) return same(item.to, me.name);
  if (item.for) return item.for.some((one) => same(one, me.name) || same(one, me.login));
  return true;
}
