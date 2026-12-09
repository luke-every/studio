"use client";

import Link from "next/link";
import { useState } from "react";

import { IconButton } from "@/components/ui/button";

import { Stamp } from "@/components/ui/stamp";
import type { Activity } from "@/lib/activity";
import type { AccessRequest } from "@/lib/registry/access";
import type { ActivityFeed } from "@/lib/use-activity";

import { UserAvatar } from "./user-avatar";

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
    return <p className="px-3 py-6 text-center text-12 text-foreground-muted">Nothing yet. Comments from your team show up here.</p>;
  }

  return (
    <ul className={`flex flex-col ${listClassName}`}>
      {feed.asks.map((ask) => (
        <li key={ask.login}>
          <Ask ask={ask} allow={feed.allow} />
        </li>
      ))}
      {feed.items.map((item: Activity) => (
        <li key={item.id}>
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
            <UserAvatar name={item.author} className="size-8" />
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
      ))}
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
      <UserAvatar name={ask.name} className="size-8" />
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
