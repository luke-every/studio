"use client";

import { trackPage } from "@/lib/came-from";
import { usePathname } from "next/navigation";
import { useEffect, type ReactNode } from "react";

import { RouteTransition } from "@/components/motion";
import { useStudioData, useStudioStatus, useStudioActions } from "@/lib/data/studio-store";
import { defaultProfile } from "@/lib/avatars";
import { useAccount } from "@/lib/use-account";
import { useActivity } from "@/lib/use-activity";
import { usePendingPath } from "@/lib/use-pending-path";
import { useUser } from "@/lib/use-user";

import { PageSkeleton } from "./page-skeletons";
import { useShellDialogs } from "./shell-dialogs";
import { ShellFrame } from "./shell-frame";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";
import { TopNav } from "./top-nav";
import { UserPicker } from "./user-picker";

/**
 * The studio frame. From a laptop up, every page has the side nav on the left, with the page in a lighter box set into the dark
 * ground beside it (`ShellFrame`); a prototype's own page slides the nav away and takes the whole window. On a phone there is a bar
 * across the top and the tab bar. Either persists across navigation, so the content area is the only thing that changes.
 */
export function AppShell({ children }: { children: ReactNode }) {
  const { teams } = useStudioData();
  const { error } = useStudioStatus();
  const { dismissError } = useStudioActions();
  const { ready, current, people, choose, update } = useUser();
  const account = useAccount();
  // Whoever is signed in is who is using the studio: their name credits what they do, with their picture.
  useEffect(() => {
    if (!account || !ready) return;
    const known = people.find((one) => one.name === account.name);
    if (!known || (account.image && known.image !== account.image)) update(account.name, { ...(known ?? defaultProfile(account.name)), image: account.image ?? known?.image });
    if (current !== account.name) choose(account.name);
  }, [account, ready, people, current, choose, update]);
  const feed = useActivity();
  const pathname = usePathname();
  // Where a click is going, from the click on: the frame is already that page's, with its skeleton, until the page is there.
  const pending = usePendingPath();
  const shown = pending ?? pathname;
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
    <>
      <ShellFrame side={<Sidebar teams={teams} unread={feed.unread} actions={actions} away={bare} />} bare={bare}>
        {bare ? null : <TopNav feed={feed} actions={actions} />}

        {error ? (
          <button
            type="button"
            onClick={dismissError}
            className="border-b border-border bg-surface-hover px-6 py-2 text-left text-11 text-foreground"
          >
            {error} <span className="text-foreground-subtle">Tap to dismiss</span>
          </button>
        ) : null}

        <main className={`min-w-0 flex-1 ${bare ? "md:min-h-0" : "lg:pt-6"}`}>
          {pending ? <PageSkeleton path={pending} /> : null}
          {/* Kept while a click is on its way, only hidden: a move that doesn't happen leaves the page as it was. */}
          <div className={pending ? "hidden" : "contents"}>
            <RouteTransition>{children}</RouteTransition>
          </div>
        </main>

        <TabBar unread={feed.unread} />
      </ShellFrame>

      {dialogs}
      {/* Only where nobody is signed in and nothing says who they are: a studio run without a GitHub sign-in. */}
      <UserPicker open={ready && account === null && current === null} onClose={() => undefined} />
    </>
  );
}
