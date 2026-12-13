"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState, type CSSProperties, type ReactNode } from "react";

import { useUser } from "@/lib/use-user";

import { BellIcon, HomeIcon, LiveIcon, SearchIcon } from "./nav-icons";
import { UnreadBadge } from "./notifications-menu";
import { UserAvatar } from "./user-avatar";
import { LOCAL_STUDIO } from "@/lib/local-mode";

/** Local only: the tab is not built into the live studio, which has no dev servers to show. */
export const SHOW_LIVE = LOCAL_STUDIO;

const tab = "relative z-10 flex flex-1 flex-col items-center justify-center gap-1 rounded-[var(--r-full)] text-11 font-medium";

function Tab({ label, href, active, icon, onChoose }: { label: string; href: string; active: boolean; icon: ReactNode; onChoose: () => void }) {
  return (
    <Link href={href} onClick={onChoose} className={`${tab} ${active ? "text-foreground" : "text-foreground-muted"}`} aria-current={active ? "page" : undefined}>
      {icon}
      {label}
    </Link>
  );
}

/**
 * The phone's way around: Home, Live (on this machine only), Search, Notifications and Me, each a page of its own. Plain links, with the current tab worked
 * out from the path, so it needs nothing from the server and is on screen before anything else is. A floating pill, inset from the edges, with a pill under the current tab that slides to the one you tap. Gone on a
 * prototype's own page, which wants the whole screen.
 */
export function TabBar({ unread = 0 }: { unread?: number }) {
  const pathname = usePathname();
  const { name } = useUser();
  // The tab tapped, until its page is there: the pill moves on the tap, not when the page arrives.
  const [chosen, setChosen] = useState<{ from: string; tab: string } | null>(null);
  if (pathname.startsWith("/prototypes/")) return null;
  // On a Mac's studio, what is running on it comes first: it is what the phone is for there.
  const tabs = SHOW_LIVE ? ["live", "home", "search", "notifications", "me"] : ["home", "search", "notifications", "me"];
  const here = ["live", "search", "notifications", "me"].find((tab) => pathname === `/${tab}` && tabs.includes(tab)) ?? "home";
  const current = chosen && chosen.from === pathname ? chosen.tab : here;
  const tab = (id: string, label: string, href: string, icon: ReactNode) => (
    <Tab key={id} label={label} href={href} active={current === id} icon={icon} onChoose={() => setChosen({ from: pathname, tab: id })} />
  );

  return (
    <>
      {/* Holds the bar's place in the page, so the last of the content isn't under it. */}
      <div aria-hidden className="h-[calc(var(--tab-height)+var(--tab-bottom)+var(--tab-inset))] sm:hidden" />
      {/* data-instant: a tab is there at once, with no skeleton in front of it (see use-pending-path). */}
      <nav data-instant aria-label="Tabs" className="fixed inset-x-[var(--tab-side)] bottom-[var(--tab-bottom)] z-[var(--z-sticky)] rounded-[var(--r-full)] border border-border bg-surface-elevated p-[var(--tab-pad)] shadow-[var(--elev-floating)] sm:hidden">
        <div
          className="relative flex h-[calc(var(--tab-height)-var(--tab-pad)*2)]"
          style={{ "--tabs": tabs.length, "--tab-index": tabs.indexOf(current) } as CSSProperties}
        >
          <span aria-hidden className="tab-slide absolute inset-y-0 left-0 rounded-[var(--r-full)] bg-surface-inset" />
          {tabs.map((id) =>
            id === "live"
              ? tab("live", "Live", "/live", <LiveIcon className="size-5" />)
              : id === "home"
                ? tab("home", "Home", "/", <HomeIcon className="size-5" />)
                : id === "search"
                  ? tab("search", "Search", "/search", <SearchIcon className="size-5" />)
                  : id === "notifications"
                    ? tab(
                        "notifications",
                        "Notifications",
                        "/notifications",
                        <span className="relative">
                          <BellIcon className="size-5" />
                          <UnreadBadge count={unread} className="absolute -right-2.5 -top-1.5" />
                        </span>,
                      )
                    : tab("me", "Me", "/me", <UserAvatar name={name} className="size-5" />),
          )}
        </div>
      </nav>
    </>
  );
}
