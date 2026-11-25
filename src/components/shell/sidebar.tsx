"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";

import { useStudio } from "@/lib/data/studio-store";
import { useStarts } from "@/lib/terminal";
import type { ActivityFeed } from "@/lib/use-activity";
import { useUser } from "@/lib/use-user";

import { Logo } from "./logo";
import { ArchiveIcon, BellIcon, CheckCircleIcon, ComponentIcon, HomeIcon, PlusIcon, ReviewIcon, SearchIcon, SidebarIcon } from "./nav-icons";
import { UnreadBadge } from "./notifications-menu";
import type { ShellActions } from "./shell-dialogs";
import { UserAvatar } from "./user-avatar";
import { UserMenu } from "./user-menu";

/** Pages that get the side nav; the rest (a prototype, the canvas) keep the whole window and the top bar. */
export function hasSidebar(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/archive" ||
    pathname === "/notifications" ||
    pathname === "/feedback" ||
    pathname === "/search" ||
    pathname === "/me" ||
    pathname === "/settings" ||
    pathname === "/pulse" ||
    pathname === "/components" ||
    pathname === "/storybook" ||
    pathname === "/design-qa" ||
    pathname.startsWith("/teams/")
  );
}

/** Local only, like the tabs they replace. */
const SHOW_TOOLS = process.env.NODE_ENV === "development";

// Open or collapsed is the person's, kept in this browser. The server and the first paint are open.
const KEY = "studio.sidebar";
const listeners = new Set<() => void>();
let chosen: boolean | null = null;

function readCollapsed() {
  if (chosen !== null) return chosen;
  try {
    return localStorage.getItem(KEY) === "collapsed";
  } catch {
    return false;
  }
}

function useCollapsed() {
  const collapsed = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    readCollapsed,
    () => false,
  );
  const toggle = () => {
    chosen = !collapsed;
    try {
      localStorage.setItem(KEY, chosen ? "collapsed" : "open");
    } catch {}
    listeners.forEach((listener) => listener());
  };
  return { collapsed, toggle };
}

const Collapsed = createContext(false);

/**
 * One row of the side nav: an icon and a title, the same everywhere in it. The icon sits in a fixed cell, so
 * collapsing only takes the title away and nothing moves; a count rides the icon's corner for the same reason.
 * A link when it has an `href`, a button otherwise.
 */
export function SidebarItem({
  icon,
  label,
  href,
  onClick,
  active = false,
  badge,
  ...aria
}: {
  icon: ReactNode;
  label: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  badge?: ReactNode;
} & Pick<ButtonHTMLAttributes<HTMLButtonElement>, "aria-haspopup" | "aria-expanded">) {
  const collapsed = useContext(Collapsed);
  const classes = `flex h-8 w-full items-center gap-3 rounded-[var(--r-control)] px-3 text-left text-nav transition-colors duration-[var(--dur-instant)] hover:bg-surface-hover ${active ? "bg-surface-hover text-foreground" : "text-foreground-muted hover:text-foreground"}`;
  const content = (
    <>
      <span className="relative grid size-4 shrink-0 place-items-center">
        {icon}
        {badge ? <span className="absolute -right-2 -top-2">{badge}</span> : null}
      </span>
      <span className="min-w-0 flex-1 truncate whitespace-nowrap transition-opacity duration-[var(--dur-standard)] group-data-[collapsed]/side:opacity-0">{label}</span>
    </>
  );
  const common = { className: classes, "aria-label": label, title: collapsed ? label : undefined };

  return href ? (
    <Link href={href} aria-current={active ? "page" : undefined} {...common}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} {...aria} {...common}>
      {content}
    </button>
  );
}

/** A group's name. When collapsed it keeps its height, so the rows below stay put and the gap reads as a break. */
function Heading({ children }: { children: string }) {
  return (
    <p className="flex h-8 items-center px-3 text-xs text-foreground-subtle transition-opacity duration-[var(--dur-standard)] group-data-[collapsed]/side:opacity-0">
      {children}
    </p>
  );
}

/** A team's mark: its initial, in a small hairline square. */
function TeamMark({ name }: { name: string }) {
  return (
    <span className="grid size-4 place-items-center rounded-[var(--r-md)] border border-border text-[length:var(--fs-2xs)] font-medium leading-none text-foreground">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * The side nav for Home and the teams: the studio's way round, in place of the top bar from a laptop up. New,
 * Home, Search and Notifications; the teams, which scroll on their own when there are many; and at the foot
 * Archive and you; the collapse control is at the top right. Collapsed, it shrinks to a rail of icons.
 */
export function Sidebar({ feed, actions, onSwitchUser }: { feed: ActivityFeed; actions: ShellActions; onSwitchUser: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const { teams } = useStudio();
  const { name } = useUser();
  const starts = useStarts();
  const { collapsed, toggle } = useCollapsed();

  const visible = teams.filter((team) => !team.archived);

  return (
    <Collapsed.Provider value={collapsed}>
      <aside
        data-collapsed={collapsed ? "" : undefined}
        className="group/side sticky top-0 hidden h-dvh w-[var(--sidebar-width)] shrink-0 flex-col gap-3 border-r border-border bg-background px-2 py-3 transition-[width] duration-[var(--dur-standard)] ease-[var(--curve-standard)] data-[collapsed]:w-[var(--sidebar-rail)] motion-reduce:transition-none lg:flex"
      >
        <nav aria-label="Studio" className="flex min-h-0 flex-1 flex-col gap-3">
          {/* The mark on the left, the collapse control on the right. Collapsed, the rail has room for one: the control stays and the mark fades away. */}
          <div className="relative flex h-8 shrink-0 justify-end px-1">
            <Link
              href="/"
              aria-label="Studio home"
              className="absolute left-1 top-0 transition-opacity duration-[var(--dur-standard)] group-data-[collapsed]/side:pointer-events-none group-data-[collapsed]/side:opacity-0"
            >
              <Logo />
            </Link>
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              title={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="grid size-8 place-items-center rounded-[var(--r-control)] text-foreground-muted transition-colors duration-[var(--dur-instant)] hover:bg-surface-hover hover:text-foreground"
            >
              <SidebarIcon />
            </button>
          </div>

          <div className="flex flex-col gap-0.5">
            {starts ? <SidebarItem icon={<PlusIcon />} label="New" onClick={actions.create} /> : null}
            <SidebarItem icon={<HomeIcon />} label="Home" href="/" active={pathname === "/"} />
            <SidebarItem icon={<SearchIcon />} label="Search" href="/search" active={pathname === "/search"} />
            <SidebarItem
              icon={<BellIcon />}
              label="Notifications"
              href="/notifications"
              active={pathname === "/notifications"}
              badge={<UnreadBadge count={feed.unread} />}
            />
            <SidebarItem icon={<ReviewIcon />} label="Feedback" href="/feedback" active={pathname === "/feedback"} />
          </div>

          <div className="-mx-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 [scrollbar-width:none]">
            <div className="flex flex-col gap-0.5">
              <Heading>Teams</Heading>
              {visible.map((team) => (
                <SidebarItem
                  key={team.slug}
                  icon={<TeamMark name={team.name} />}
                  label={team.name}
                  href={`/teams/${team.slug}`}
                  active={pathname === `/teams/${team.slug}` || pathname.startsWith(`/teams/${team.slug}/`)}
                />
              ))}
            </div>

            {SHOW_TOOLS ? (
              <div className="flex flex-col gap-0.5">
                <Heading>Tools</Heading>
                <SidebarItem icon={<CheckCircleIcon />} label="Design QA" href="/design-qa" active={pathname === "/design-qa"} />
                <SidebarItem icon={<ComponentIcon />} label="Design system" href="/components" active={pathname === "/components"} />
              </div>
            ) : null}
          </div>
        </nav>

        <div className="flex flex-col gap-0.5">
          <SidebarItem icon={<ArchiveIcon />} label="Archive" href="/archive" active={pathname === "/archive"} />
          <UserMenu
            onSwitch={onSwitchUser}
            onSetup={actions.setup}
            onSettings={() => router.push("/settings")}
            onEditProfile={actions.profile}
            trigger={({ open, toggle: toggleMenu }) => (
              <SidebarItem
                icon={<UserAvatar name={name} className="size-5" />}
                label={name || "Guest"}
                onClick={toggleMenu}
                aria-haspopup="menu"
                aria-expanded={open}
              />
            )}
          />
        </div>
      </aside>
    </Collapsed.Provider>
  );
}
