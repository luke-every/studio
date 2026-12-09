"use client";

import { trackPage } from "@/lib/came-from";
import { usePathname } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";

import { RouteTransition } from "@/components/motion";
import { useStudioData, useStudioStatus, useStudioActions } from "@/lib/data/studio-store";
import { useActivity } from "@/lib/use-activity";
import { usePendingPath } from "@/lib/use-pending-path";
import { useUser } from "@/lib/use-user";

import { PageSkeleton } from "./page-skeletons";
import { useShellDialogs } from "./shell-dialogs";
import { hasSidebar, Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";
import { TopNav } from "./top-nav";
import { UserPicker } from "./user-picker";

/**
 * The studio frame. From a laptop up, Home and the teams get a side nav on the left; everywhere else (and on a
 * phone) a sticky bar across the top. Either persists across navigation, so the content area is the only thing
 * that changes.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { teams } = useStudioData();
  const { error } = useStudioStatus();
  const { dismissError } = useStudioActions();
  const { ready, current } = useUser();
  const [switching, setSwitching] = useState(false);
  const feed = useActivity();
  const pathname = usePathname();
  // Where a click is going, from the click on: the frame is already that page's, with its skeleton, until the page is there.
  const pending = usePendingPath();
  const shown = pending ?? pathname;
  const side = hasSidebar(shown);
  // A prototype's own page has no top bar: it wants the whole window, and its bar carries the way back.
  const bare = /^\/prototypes\/[^/]+\/?$/.test(shown);
  const { actions, dialogs } = useShellDialogs();
  useEffect(() => trackPage(pathname), [pathname]);

  // A tapped notification can ask this page to go to a comment (see public/sw.js).
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return undefined;
    const onMessage = (event: MessageEvent) => {
      if (typeof event.data?.open === "string") window.location.assign(event.data.open);
    };
    navigator.serviceWorker.addEventListener("message", onMessage);
    navigator.serviceWorker.startMessages?.();
    return () => navigator.serviceWorker.removeEventListener("message", onMessage);
  }, []);

  return (
    <div className="flex min-h-dvh">
      {side ? <Sidebar teams={teams} unread={feed.unread} actions={actions} onSwitchUser={() => setSwitching(true)} /> : null}

      <div className="flex min-w-0 flex-1 flex-col">
        {bare ? null : <TopNav feed={feed} actions={actions} onSwitchUser={() => setSwitching(true)} hiddenOnDesktop={side} />}

        {error ? (
          <button
            type="button"
            onClick={dismissError}
            className="border-b border-border bg-surface-hover px-6 py-2 text-left text-11 text-foreground"
          >
            {error} <span className="text-foreground-subtle">Tap to dismiss</span>
          </button>
        ) : null}

        <main className={`min-w-0 flex-1 ${side ? "lg:pt-6" : ""}`}>
          {pending ? <PageSkeleton path={pending} /> : null}
          {/* Kept while a click is on its way, only hidden: a move that doesn't happen leaves the page as it was. */}
          <div className={pending ? "hidden" : "contents"}>
            <RouteTransition>{children}</RouteTransition>
          </div>
        </main>

        <TabBar unread={feed.unread} />
      </div>

      {dialogs}
      <UserPicker open={ready && (current === null || switching)} onClose={() => setSwitching(false)} />
    </div>
  );
}
