"use client";

import Link from "next/link";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";
import { Stamp } from "@/components/ui/stamp";
import type { AccessRequest } from "@/lib/registry/access";
import type { ActivityFeed, Entry } from "@/lib/use-activity";

import { CheckIcon, CommentIcon, HeartIcon, PencilIcon, PlusIcon, ReplyIcon } from "./nav-icons";
import { UserAvatar } from "./user-avatar";

type Kind = Entry["kind"] | "ask";

/**
 * What a notification is, as a small icon before the words that say it ("2 comments", "Submitted copy"), so the kind reads first. Quiet, in the
 * line's own colour: the words say the rest.
 */
const ICONS: Record<Kind, React.ReactNode> = {
  comment: <CommentIcon className="size-3.5" />,
  reply: <ReplyIcon className="size-3.5" />,
  like: <HeartIcon className="size-3.5" />,
  copy: <PencilIcon className="size-3.5" />,
  note: <PencilIcon className="size-3.5" />,
  review: <CheckIcon className="size-3.5" />,
  ask: <PlusIcon className="size-3.5" />,
};

/** The kind's icon, then what happened · where. */
function What({ kind, children }: { kind: Kind; children: React.ReactNode }) {
  return (
    <p className="flex min-w-0 items-center gap-1.5 text-12 text-foreground">
      <span aria-hidden className="shrink-0 text-foreground-muted">{ICONS[kind]}</span>
      <span className="truncate">{children}</span>
    </p>
  );
}

/** Unread, on the far left: its column is kept when read, so every row lines up. */
function Unread({ on }: { on: boolean }) {
  return <span aria-label={on ? "New" : undefined} className={`mt-3.5 size-2 shrink-0 rounded-full ${on ? "bg-accent" : ""}`} />;
}

/** Today, Yesterday or Earlier: where a notification sits in the list. */
function dayOf(iso: string) {
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((start(new Date()) - start(new Date(iso))) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : "Earlier";
}

/** A row: one entry, or several of the same kind by the same person on the same prototype on the same day (comments, replies, likes). */
type Row = { entries: Entry[]; day: string };

function rowsOf(entries: Entry[]): Row[] {
  const rows: Row[] = [];
  for (const entry of entries) {
    const day = dayOf(entry.at);
    const last = rows[rows.length - 1];
    const lead = last?.entries[0];
    if (lead && last.day === day && lead.author === entry.author && lead.slug === entry.slug && lead.kind === entry.kind && (entry.kind === "comment" || entry.kind === "reply" || entry.kind === "like")) {
      last.entries.push(entry);
    } else rows.push({ entries: [entry], day });
  }
  return rows;
}

/** What happened, before the prototype's name: "Commented", or "4 comments" for a row of them. */
function whatOf(kind: Entry["kind"], count: number, text?: string) {
  if (kind === "comment") return count > 1 ? `${count} comments` : "Commented";
  if (kind === "reply") return count > 1 ? `${count} replies` : "Replied";
  if (kind === "like") return count > 1 ? `Liked ${count} of your comments` : "Liked your comment";
  if (kind === "copy") return "Submitted copy";
  if (kind === "note") return "Left a note on the copy";
  return text ? `Reviewed: ${text}` : "Finished reviewing";
}

/** The latest from the team: who, what and where, the words themselves, and for copy or a review, a way straight to it. */
export function NotificationList({
  feed,
  onNavigate,
  listClassName = "max-h-[min(24rem,70dvh)] overflow-y-auto",
}: {
  feed: ActivityFeed;
  onNavigate: () => void;
  /** The popover caps the list and scrolls it; a page lets it run. */
  listClassName?: string;
}) {
  if (!feed.entries.length && !feed.asks.length) {
    return <p className="px-3 py-6 text-center text-12 text-foreground-muted">No notifications yet. Comments, replies, copy and reviews of your prototypes arrive here.</p>;
  }

  // The prototype page reads the comment it is asked for when it loads, so this is a full load, like a tapped notification.
  const go = (href: string) => {
    onNavigate();
    window.location.assign(href);
  };
  const rows = rowsOf(feed.entries);

  return (
    <ul className={`flex flex-col ${listClassName}`}>
      {feed.asks.map((ask) => (
        <li key={ask.login}>
          <Ask ask={ask} allow={feed.allow} />
        </li>
      ))}
      {rows.map((row, at) => {
        const lead = row.entries[0];
        const heading = at === 0 ? (feed.asks.length || row.day !== "Today" ? row.day : null) : rows[at - 1].day !== row.day ? row.day : null;
        const unread = row.entries.some(feed.isNew);
        // Only while there is still something to look at: once it has been reviewed, the row is enough.
        const needsReview = (lead.kind === "copy" || lead.kind === "review") && !!lead.pending;
        // A like says which comment; a review its verdict, which is already in the line above.
        const words = lead.kind === "review" ? null : lead.text;
        return (
          // A row that starts a day is marked, so a list drawn with lines between its rows can leave out the one that would close the day before.
          <li key={lead.id} data-day={heading ? "" : undefined} className="relative">
            {heading ? <p className="px-2.5 pb-1 pt-3 text-11 text-foreground-subtle">{heading}</p> : null}
            <div className="relative my-1 flex items-start gap-2 rounded-[var(--r-control)] py-2.5 pl-1 pr-2.5 hover:bg-surface-hover">
              {/* The whole row opens it; the Review button sits above that. */}
              <Link
                href={lead.href}
                aria-label={`${lead.author}: ${whatOf(lead.kind, row.entries.length, lead.text)} on ${lead.prototype}`}
                onClick={(event) => {
                  if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
                  event.preventDefault();
                  go(lead.href);
                }}
                className="absolute inset-0 rounded-[var(--r-control)]"
              />
              <Unread on={unread} />
              <UserAvatar name={lead.author} className="size-8" />
              <div className="min-w-0 flex-1 pl-1">
                <p className="flex items-baseline justify-between gap-3">
                  <span className="truncate text-14 font-medium text-foreground">{lead.author}</span>
                  <span className="shrink-0 text-12 text-foreground-subtle"><Stamp iso={lead.at} relative /></span>
                </p>
                <What kind={lead.kind}>
                  {whatOf(lead.kind, row.entries.length, lead.text)} · {lead.prototype}
                </What>
                {words ? <p className="mt-1 line-clamp-3 break-words text-12 text-foreground-muted">{words}</p> : null}
                {needsReview ? (
                  <div className="relative mt-2">
                    <IconButton variant="primary" size="sm" tooltip={false} onClick={() => go(lead.reviewHref ?? lead.href)}>
                      Review
                    </IconButton>
                  </div>
                ) : null}
              </div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

/** Someone asking, from the Mac app's setup, to be let into the studio's repositories: Allow invites them, and their app carries on. */
function Ask({ ask, allow }: { ask: AccessRequest; allow: (login: string) => Promise<string | null> }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function letIn() {
    setBusy(true);
    setProblem(null);
    const error = await allow(ask.login).catch(() => "The studio didn't answer. Try again.");
    setProblem(error);
    setBusy(false);
  }

  return (
    <div className="flex items-start gap-2 rounded-[var(--r-control)] py-2.5 pl-1 pr-2.5">
      <Unread on />
      <UserAvatar name={ask.name} className="size-8" />
      <div className="min-w-0 flex-1 pl-1">
        <p className="flex items-baseline justify-between gap-3">
          <span className="truncate text-14 font-medium text-foreground">{ask.name}</span>
          <span className="shrink-0 text-12 text-foreground-subtle"><Stamp iso={ask.at} relative /></span>
        </p>
        <What kind="ask">Wants to join the studio · {ask.login}</What>
        {problem ? <p className="mt-1 text-11 text-destructive">{problem}</p> : null}
      </div>
      <IconButton variant="primary" size="sm" loading={busy} onClick={() => void letIn()} tooltip={false}>
        Allow
      </IconButton>
    </div>
  );
}
