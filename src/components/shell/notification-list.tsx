"use client";

import Link from "next/link";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";

import { Stamp } from "@/components/ui/stamp";
import type { Activity } from "@/lib/activity";
import type { AccessRequest } from "@/lib/registry/access";
import type { ActivityFeed } from "@/lib/use-activity";

import { CommentIcon, HeartIcon, PencilIcon, PlusIcon, ReplyIcon } from "./nav-icons";
import { UserAvatar } from "./user-avatar";

type Kind = "comment" | "reply" | "like" | "copy" | "ask";
const kindOf = (item: Activity): Kind => (item.content ? "copy" : item.like ? "like" : item.reply ? "reply" : "comment");

/**
 * What a notification is, on the corner of the face, so the kind reads before the sentence does. Colour only where it already means something in the
 * studio: copy is Content mode's amber, a like the heart's red; a comment, a reply and someone asking to join stay quiet.
 */
const BADGES: Record<Kind, { icon: React.ReactNode; tone: string; label: string }> = {
  comment: { icon: <CommentIcon className="size-2.5" />, tone: "bg-surface-elevated text-foreground", label: "Comment" },
  reply: { icon: <ReplyIcon className="size-2.5" />, tone: "bg-surface-elevated text-foreground", label: "Reply" },
  like: { icon: <HeartIcon filled className="size-2.5" />, tone: "bg-destructive text-[var(--destructive-foreground)]", label: "Like" },
  copy: { icon: <PencilIcon className="size-2.5" />, tone: "bg-[var(--content)] text-[var(--content-foreground)]", label: "Copy" },
  ask: { icon: <PlusIcon className="size-2.5" />, tone: "bg-surface-elevated text-foreground", label: "Wants to join" },
};

function Face({ name, kind }: { name: string; kind: Kind }) {
  const badge = BADGES[kind];
  return (
    <span className="relative shrink-0">
      <UserAvatar name={name} className="size-8" />
      <span aria-label={badge.label} className={`absolute -bottom-1 -right-1 grid size-4 place-items-center rounded-[var(--r-full)] ring-2 ring-background ${badge.tone}`}>
        {badge.icon}
      </span>
    </span>
  );
}

/** Today, Yesterday or Earlier: where a notification sits in the list. */
function dayOf(iso: string) {
  const day = new Date(iso);
  const today = new Date();
  const start = (date: Date) => new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const days = Math.round((start(today) - start(day)) / 86_400_000);
  return days <= 0 ? "Today" : days === 1 ? "Yesterday" : "Earlier";
}

/** The latest comments from the team, each opening the prototype it is on. */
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
  if (!feed.items.length && !feed.asks.length) {
    return <p className="px-3 py-6 text-center text-12 text-foreground-muted">No notifications yet. Comments, replies and copy for your prototypes arrive here.</p>;
  }

  return (
    <ul className={`flex flex-col ${listClassName}`}>
      {feed.asks.map((ask) => (
        <li key={ask.login}>
          <Ask ask={ask} allow={feed.allow} />
        </li>
      ))}
      {feed.items.map((item: Activity, at) => {
        const day = dayOf(item.at);
        const heading = at === 0 ? (feed.asks.length || day !== "Today" ? day : null) : dayOf(feed.items[at - 1].at) !== day ? day : null;
        return (
        <li key={item.id}>
          {heading ? <p className="px-2.5 pb-1 pt-3 text-11 text-foreground-subtle">{heading}</p> : null}
          <Link
            href={`/prototypes/${item.slug}?v=${item.version}${item.content ? "&content=1" : item.comment ? `&comment=${item.comment}` : ""}`}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey || event.button !== 0) return;
              // The prototype page reads the comment it is asked for when it loads, so this is a full load, like a tapped notification.
              event.preventDefault();
              onNavigate();
              window.location.assign(event.currentTarget.href);
            }}
            className="flex items-start gap-3 rounded-[var(--r-control)] px-2.5 py-2 hover:bg-surface-hover"
          >
            <Face name={item.author} kind={kindOf(item)} />
            <div className="min-w-0 flex-1">
              <p className="text-12 text-foreground">
                <span className="font-medium">{item.author}</span> {item.content ? "submitted copy for" : item.like ? "liked your comment on" : item.reply ? "replied on" : "commented on"}{" "}
                <span className="font-medium">{item.prototype}</span>
              </p>
              <p className="line-clamp-2 text-12 text-foreground-muted">{item.text}</p>
              <p className="mt-0.5 text-11 text-foreground-subtle"><Stamp iso={item.at} relative /></p>
            </div>
            {feed.isNew(item) ? <span aria-label="New" className="mt-1.5 size-2 shrink-0 rounded-full bg-destructive" /> : null}
          </Link>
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
    <div className="flex items-start gap-3 rounded-[var(--r-control)] px-2.5 py-2">
      <Face name={ask.name} kind="ask" />
      <div className="min-w-0 flex-1">
        <p className="text-12 text-foreground">
          <span className="font-medium">{ask.name}</span> ({ask.login}) wants to join the studio
        </p>
        <p className="mt-0.5 text-11 text-foreground-subtle"><Stamp iso={ask.at} relative /></p>
        {problem ? <p className="mt-1 text-11 text-destructive">{problem}</p> : null}
      </div>
      <IconButton variant="primary" size="sm" loading={busy} onClick={() => void letIn()} tooltip={false}>
        Allow
      </IconButton>
    </div>
  );
}
