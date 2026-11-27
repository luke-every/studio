"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { IconButton } from "@/components/ui/button";
import { useStarts } from "@/lib/terminal";
import type { ActivityFeed } from "@/lib/use-activity";

import { Breadcrumbs } from "./breadcrumbs";
import { Logo } from "./logo";
import { PlusIcon, SearchIcon } from "./nav-icons";
import { NotificationsMenu } from "./notifications-menu";
import { DesignQaLink, StorybookLink, TeamMenu, TeamRow } from "./team-menu";
import type { ShellActions } from "./shell-dialogs";
import { UserMenu } from "./user-menu";

/**
 * The studio's one bar: the name and where you are on the left (a Home menu of
 * teams on Home, breadcrumbs everywhere else), and on the
 * right search, notifications and the user, whose menu holds setup. On a
 * phone those three share one menu, and where you are drops to a row below: breadcrumbs, or on Home a scrolling row of the teams. It sticks to the
 * top of the window while the page scrolls under it. Search is a button that
 * opens a floating search over the page.
 */
export function TopNav({ feed, actions, onSwitchUser, hiddenOnDesktop = false }: { feed: ActivityFeed; actions: ShellActions; onSwitchUser: () => void; hiddenOnDesktop?: boolean }) {
  const pathname = usePathname();
  const atHome = pathname === "/" || pathname === "/pulse" || pathname === "/storybook" || pathname === "/design-qa" || pathname === "/components";
  const onPrototype = pathname.startsWith("/prototypes/");
  // Starting a prototype is something the helper on this machine does, so the button is only there when it is reachable.
  const starts = useStarts();

  return (
    <header className={`${hiddenOnDesktop ? "lg:hidden " : ""}sticky top-0 z-[var(--z-sticky)] bg-background max-lg:in-data-fullscreen:hidden lg:transition-[translate,margin] lg:duration-[var(--dur-standard)] lg:ease-[var(--curve-standard)] lg:in-data-fullscreen:-mt-[var(--nav-height)] lg:in-data-fullscreen:-translate-y-full`}>
      <div className="flex h-[var(--nav-height)] items-center justify-between gap-3 px-4 sm:px-6">
        <div className="flex min-w-0 items-center gap-4 justify-self-start">
          <Link href="/" aria-label="Studio home" className="shrink-0">
            <Logo />
          </Link>
          <div className="flex min-w-0 items-center gap-1 max-sm:hidden">
            {atHome ? (
              <>
                <TeamMenu />
                <DesignQaLink />
                <StorybookLink />
              </>
            ) : (
              <Breadcrumbs />
            )}
            <div data-nav-slot className="flex shrink-0 items-center gap-1 empty:hidden" />
          </div>
        </div>

        <nav aria-label="Studio" className="flex items-center gap-1 max-sm:hidden">
          {!onPrototype ? (
            <IconButton onClick={actions.create} disabled={!starts}>
              <PlusIcon className="size-4" />
              New
            </IconButton>
          ) : null}
          <IconButton label="Search" variant="ghost" tooltipAlign="end" onClick={actions.search}>
            <SearchIcon className="size-[1.125rem]" />
          </IconButton>
          <NotificationsMenu feed={feed} />
          <UserMenu onSwitch={onSwitchUser} onSetup={actions.setup} onSettings={actions.settings} onEditProfile={actions.profile} />
        </nav>
      </div>

      {/* On a phone there is no room beside the name, so where you are gets a row of its own. */}
      <div className="flex min-w-0 items-center gap-1 px-4 pb-2 empty:hidden sm:hidden">
        {atHome ? <TeamRow /> : <Breadcrumbs />}
        <div data-nav-slot className="flex shrink-0 items-center gap-1 empty:hidden" />
      </div>

    </header>
  );
}
