"use client";

import { createContext, useContext, useEffect, useRef, useState, type RefObject } from "react";
import { createPortal } from "react-dom";

import { Composer, Replies } from "@/components/prototype/comment-parts";
import { LikeButton } from "@/components/prototype/comment-like";
import { useComments } from "@/components/prototype/use-comments";
import { CommentIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { UserAvatar } from "@/components/shell/user-avatar";
import { LinkedText } from "@/components/ui/linked-text";
import { Stamp } from "@/components/ui/stamp";
import type { Profile } from "@/lib/avatars";
import { useUser } from "@/lib/use-user";
import type { Anchor, Comment } from "@/lib/comments";

/**
 * Comments on the copy document are the studio's own comments (see `lib/comments.ts`), left on a line of it instead of an element of the prototype: the
 * anchor's screen is `copy/<language>` and its selector `line:<key>`, the line's key in the copy file. The document is the prototype's, not a version's, so
 * they are kept for it (`DOC` in `registry/comments.ts`) and are there on every version; they can be answered and liked as any comment, and anywhere the
 * document is shown (to a writer, and by itself to somebody reading it) they are the same. A comment on the words highlighted is on those words; one left from the writer's list of changes is on the line's suggested words as a whole.
 */
export type DocComments = {
  /** Which document the comments belong to: `copy/` and the language, so another language has its own. */
  screen: string;
  /** Why the last thing posted could not be saved, in words. */
  error: string | null;
  /** The key in the copy file of a line, by its number in the version being shown. */
  keyAt: (index: number) => string | undefined;
  list: Comment[];
  replies: Record<string, Comment[]>;
  by: string;
  /** How somebody looks: their face and colour. */
  profileOf: (name: string) => Profile;
  /** Whoever it is says who they are first, when the page doesn't know. */
  onName: (name: string) => void;
  onAdd: (text: string, anchor: Anchor) => Promise<boolean>;
  onReply: (parent: Comment, text: string) => Promise<boolean>;
  onLike: (comment: Comment, liked: boolean) => void;
};

const DocCommentsContext = createContext<DocComments | null>(null);
export const DocCommentsProvider = DocCommentsContext.Provider;

/** The document's comments, as it takes them. `onName` is for a page whose reader has not said who they are. */
export function useDocComments({ slug, keys, by, language, active, onName }: { slug: string; /** Each line's key in the copy file, by its number. */ keys: ReadonlyMap<number, string>; by: string; language: string; active: boolean; onName: (name: string) => void }): DocComments {
  const { everything, replies, add, reply, like, error } = useComments(slug, "doc", by, undefined, active);
  const { profileOf } = useUser();
  return {
    screen: `copy/${language}`,
    error,
    keyAt: (index) => keys.get(index),
    list: everything,
    replies,
    by,
    profileOf,
    onName,
    onAdd: async (text, anchor) => !!(await add(text, anchor, "")),
    onReply: reply,
    onLike: like,
  };
}

/** How words that have been commented on are marked: the orange of Content mode as a ground and as a line under them. */
export const MARK = "text-inherit rounded-[var(--r-xs)] bg-[color-mix(in_oklab,var(--content)_28%,transparent)] data-[hot]:bg-[color-mix(in_oklab,var(--content)_55%,transparent)] transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] underline decoration-[var(--content)] decoration-1 underline-offset-[3px]";

/** The words of a comment, as they were highlighted, and which comment they are. */
export type Quote = { id: string; text: string; by: string; line: number };

/** Where in `text` each of the quotes is (the first time it is there), as ranges that don't overlap, in order. A quote is the words as they were highlighted, with their spaces run together. */
export function markRanges(text: string, quotes: Quote[]) {
  const found: [number, number, Quote][] = [];
  for (const quote of quotes) {
    const words = quote.text.trim().split(/\s+/).filter(Boolean);
    if (!words.length) continue;
    const at = new RegExp(words.map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("\\s+")).exec(text);
    if (at) found.push([at.index, at.index + at[0].length, quote]);
  }
  found.sort((a, b) => a[0] - b[0]);
  return found.filter((range, place) => place === 0 || range[0] >= found[place - 1][1]);
}

/** The comments on a line as a whole (unresolved ones): left without words highlighted. The first is the one its suggested words are marked for. */
export function useWholeLineComment(index: number) {
  const comments = useContext(DocCommentsContext);
  const key = comments?.keyAt(index) ?? String(index);
  return comments?.list.find((one) => one.anchor.screen === comments.screen && lineOf(one) === key && !one.resolvedAt && !one.note && !one.anchor.text);
}

/** The comments on a line (unresolved ones): the words each was left on. */
export function quotesOf(comments: DocComments | null, index: number): Quote[] {
  return comments ? comments.list.filter((one) => one.anchor.screen === comments.screen && lineOf(one) === (comments.keyAt(index) ?? String(index)) && !one.resolvedAt && !one.note && one.anchor.text).map((one) => {
        return { id: one.id, text: one.anchor.text!, by: one.author.name, line: index };
      }) : [];
}

/** Words as they are, with what has been commented on marked. */
export function Marked({ text, index }: { text: string; index: number }) {
  const quotes = quotesOf(useContext(DocCommentsContext), index);
  const ranges = quotes.length ? markRanges(text, quotes) : [];
  if (!ranges.length) return <>{text}</>;
  const out: React.ReactNode[] = [];
  let from = 0;
  ranges.forEach(([start, end, quote], place) => {
    out.push(text.slice(from, start), <mark key={place} data-comment={quote.id} className={MARK}>{text.slice(start, end)}</mark>);
    from = end;
  });
  out.push(text.slice(from));
  return <>{out}</>;
}

/**
 * Hovering words that have been commented on shows the comment under them. Choosing the words opens that same card where it is, to read, like and answer.
 */
export function HoverComment({ container, comments }: { container: RefObject<HTMLElement | null>; comments: DocComments }) {
  const [over, setOver] = useState<{ id: string; left: number; top: number } | null>(null);
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState(false);
  const card = useRef<HTMLDivElement>(null);
  const held = useRef(chosen);
  useEffect(() => {
    held.current = chosen;
  });
  // Moving from the words to the card passes over a gap: it goes a moment after the pointer has left either, unless it is on the other by then.
  const gone = useRef<number | undefined>(undefined);
  const light = (id: string | null) => {
    const root = container.current;
    root?.querySelectorAll("[data-comment][data-hot]").forEach((one) => one.removeAttribute("data-hot"));
    if (id) root?.querySelectorAll(`[data-comment="${id}"]`).forEach((one) => one.setAttribute("data-hot", ""));
  };
  const leaveSoon = () => {
    if (held.current) return;
    window.clearTimeout(gone.current);
    gone.current = window.setTimeout(() => {
      // Where the pointer is now decides, not the order the events came in: on the card, or on the words, it stays.
      if (card.current?.matches(":hover") || container.current?.querySelector("[data-comment]:hover")) return;
      setOver(null);
      light(null);
    }, 240);
  };
  const stay = () => window.clearTimeout(gone.current);
  useEffect(() => () => window.clearTimeout(gone.current), []);

  useEffect(() => {
    const root = container.current;
    if (!root) return undefined;
    const WORDS = "[data-comment]";
    const idOf = (one: Element) => one.getAttribute("data-comment");
    const place = (words: Element, id: string) => {
      window.clearTimeout(gone.current);
      const box = words.getBoundingClientRect();
      light(id);
      setOver({ id, left: box.left + box.width / 2, top: box.bottom });
    };
    const enter = (event: PointerEvent) => {
      if (held.current) return;
      const words = (event.target as Element | null)?.closest?.(WORDS);
      const id = words ? idOf(words) : null;
      // Anywhere else in the document is on the way to the card, or away from it: either way it goes a moment later, not at once.
      if (!words || !id) return leaveSoon();
      place(words, id);
    };
    const leave = (event: PointerEvent) => {
      if (held.current) return;
      if (!(event.relatedTarget as Element | null)?.closest?.(WORDS)) leaveSoon();
    };
    const choose = (event: MouseEvent) => {
      const words = (event.target as Element | null)?.closest?.(WORDS);
      const id = words ? idOf(words) : null;
      // Highlighting words is not choosing them.
      if (!words || !id || !window.getSelection()?.isCollapsed) return;
      place(words, id);
      setChosen(true);
    };
    // Open, it stays until something else is pressed or Escape.
    const away = (event: PointerEvent) => {
      if (!held.current) return;
      const target = event.target as Element | null;
      if (card.current?.contains(target) || target?.closest?.(WORDS)) return;
      setChosen(false);
      setOver(null);
      light(null);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !held.current) return;
      setChosen(false);
      setOver(null);
      light(null);
    };
    root.addEventListener("pointerover", enter);
    root.addEventListener("pointerout", leave);
    root.addEventListener("click", choose);
    document.addEventListener("pointerdown", away);
    document.addEventListener("keydown", escape);
    return () => {
      root.removeEventListener("pointerover", enter);
      root.removeEventListener("pointerout", leave);
      root.removeEventListener("click", choose);
      document.removeEventListener("pointerdown", away);
      document.removeEventListener("keydown", escape);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the handlers it uses only read refs
  }, [container]);

  // Drawn closed first, so the opening is seen.
  const overId = over?.id;
  useEffect(() => {
    if (!overId) return undefined;
    const frame = requestAnimationFrame(() => requestAnimationFrame(() => setOpen(true)));
    return () => {
      cancelAnimationFrame(frame);
      setOpen(false);
    };
  }, [overId]);

  const one = over ? comments.list.find((item) => item.id === over.id) : undefined;
  if (!over || !one) return null;
  const replies = comments.replies[one.id] ?? [];
  const half = chosen ? 168 : 136;
  return createPortal(
    <div
      ref={card}
      onPointerEnter={stay}
      onPointerLeave={leaveSoon}
      onClick={() => setChosen(true)}
      style={{ left: Math.max(half, Math.min(over.left, window.innerWidth - half)), top: Math.min(over.top, window.innerHeight - (chosen ? 240 : 120)) }}
      // The gap between the words and the card is part of the card (padding), so the pointer can cross it to reach the card.
      className={`fixed z-[var(--z-popover,50)] -translate-x-1/2 pt-2 transition-[opacity,translate] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none ${chosen ? "w-80" : "w-64 cursor-pointer"} ${open ? "translate-y-0 opacity-100" : "-translate-y-1 opacity-0"}`}
    >
      <div className="flex flex-col gap-3 rounded-2xl bg-surface p-3 shadow-[0_0_0_1px_var(--pin-stroke),0_1px_3px_var(--alpha-ink-12),0_6px_16px_var(--alpha-ink-12)]">
      <div className="flex gap-3">
        <UserAvatar name={one.author.name} className="size-7 shrink-0" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <p className="flex items-baseline justify-between gap-3 text-12 font-medium text-foreground">
            <span className="truncate">{one.author.name}</span>
            <span className="shrink-0 text-11 font-normal text-foreground-subtle">
              <Stamp iso={one.at} relative />
            </span>
          </p>
          <p className={`whitespace-pre-wrap text-14 text-foreground ${chosen ? "" : "line-clamp-4"}`}>
            <LinkedText text={one.text} />
          </p>
          {chosen ? (
            <div className="pt-1">
              <LikeButton comment={one} onLike={comments.onLike} />
            </div>
          ) : replies.length ? (
            <p className="text-12 text-foreground-subtle">{replies.length === 1 ? "1 reply" : `${replies.length} replies`}</p>
          ) : null}
        </div>
      </div>
      {chosen ? <Replies replies={replies} onReply={(text) => comments.onReply(one, text)} onUndo={() => undefined} /> : null}
      </div>
    </div>,
    document.body,
  );
}

const lineOf = (comment: Comment) => /^line:(.+)$/.exec(comment.anchor.selector ?? "")?.[1];
const elementOf = (node: Node | null) => (node && node.nodeType === 1 ? (node as Element) : (node?.parentElement ?? null));

/** Words highlighted in the document offer a way to comment on them, as in Notion: a button over the words, which opens a box for the comment. */
export function SelectionComment({ container, comments }: { container: RefObject<HTMLElement | null>; comments: DocComments }) {
  const [picked, setPicked] = useState<{ line: number; quote: string; x: number; y: number } | null>(null);
  const [writing, setWriting] = useState(false);
  const [name, setName] = useState("");
  const keep = useRef(writing);
  useEffect(() => {
    keep.current = writing;
  });

  useEffect(() => {
    const read = () => {
      if (keep.current) return;
      const selection = window.getSelection();
      const root = container.current;
      if (!selection || selection.isCollapsed || !selection.rangeCount || !root) return setPicked(null);
      const range = selection.getRangeAt(0);
      const start = elementOf(range.startContainer)?.closest("[data-row]");
      const end = elementOf(range.endContainer)?.closest("[data-row]");
      const quote = selection.toString().replace(/\s+/g, " ").trim();
      // Within one line of the table, and not in what is already said about it.
      if (!start || start !== end || !root.contains(start) || !quote || elementOf(range.startContainer)?.closest("[data-thread]")) return setPicked(null);
      const box = range.getBoundingClientRect();
      setPicked({ line: Number(start.getAttribute("data-row")), quote, x: box.left + box.width / 2, y: box.bottom });
    };
    const soon = () => window.setTimeout(read, 0);
    // Whenever the highlight settles (a finger can't be seen lifting from it), and when it goes.
    let settle: number | undefined;
    const gone = () => {
      window.clearTimeout(settle);
      if (!keep.current && window.getSelection()?.isCollapsed) setPicked(null);
      else settle = window.setTimeout(read, 300);
    };
    const away = () => {
      if (!keep.current) setPicked(null);
    };
    document.addEventListener("pointerup", soon);
    document.addEventListener("keyup", soon);
    document.addEventListener("selectionchange", gone);
    window.addEventListener("scroll", away, true);
    return () => {
      window.clearTimeout(settle);
      document.removeEventListener("pointerup", soon);
      document.removeEventListener("keyup", soon);
      document.removeEventListener("selectionchange", gone);
      window.removeEventListener("scroll", away, true);
    };
  }, [container]);

  if (!picked) return null;
  const close = () => {
    setWriting(false);
    setPicked(null);
    window.getSelection()?.removeAllRanges();
  };
  const post = async (text: string) => {
    const anchor: Anchor = { screen: comments.screen, selector: `line:${comments.keyAt(picked.line) ?? picked.line}`, ...(picked.quote ? { text: picked.quote.slice(0, 80) } : {}), x: 0, y: 0, fx: 0, fy: 0 };
    close();
    await comments.onAdd(text, anchor);
  };
  const asking = !comments.by;

  return createPortal(
    <div
      // Pressing in here must not take the highlight away from the words.
      onMouseDown={(event) => (event.target as HTMLElement).closest("textarea,input") ? undefined : event.preventDefault()}
      style={{ left: Math.max(16, Math.min(picked.x, window.innerWidth - 16)), top: Math.max(8, Math.min(picked.y + 8, window.innerHeight - (writing ? 240 : 56))) }}
      className="fixed z-[var(--z-popover,50)] -translate-x-1/2"
    >
      {writing ? (
        <div className="flex w-72 flex-col gap-2 rounded-[var(--r-lg)] border border-border bg-surface p-3 shadow-[var(--shadow-popover,0_8px_24px_rgb(0_0_0/0.12))]">
          {picked.quote ? <p className="line-clamp-2 border-l-2 border-border-strong pl-2 text-12 text-foreground-subtle">{picked.quote}</p> : null}
          {asking ? (
            <>
              <input
                autoFocus
                value={name}
                maxLength={80}
                placeholder="Your name"
                aria-label="Your name"
                onChange={(event) => setName(event.target.value)}
                onKeyDown={(event) => {
                  event.stopPropagation();
                  if (event.key === "Escape") close();
                  if (event.key === "Enter" && name.trim()) comments.onName(name.trim());
                }}
                className="w-full rounded-[var(--r-md)] bg-surface-inset p-2 text-12 text-foreground outline-none placeholder:text-foreground-subtle focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
              />
              <div className="flex justify-end gap-2">
                <IconButton onClick={close}>Cancel</IconButton>
                <IconButton variant="primary" disabled={!name.trim()} onClick={() => comments.onName(name.trim())}>
                  Continue
                </IconButton>
              </div>
            </>
          ) : (
            <Composer onPost={(text) => void post(text)} onCancel={close} />
          )}
        </div>
      ) : (
        <IconButton variant="primary" onClick={() => setWriting(true)}>
          <CommentIcon className="size-4" />
          Comment
        </IconButton>
      )}
    </div>,
    document.body,
  );
}
