"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { createContext, useContext, useSyncExternalStore, type ButtonHTMLAttributes, type ReactNode } from "react";

import { Tip } from "@/components/ui/tip";
import { useStarts } from "@/lib/terminal";
import { useUser } from "@/lib/use-user";

import { Logo } from "./logo";
import { ArchiveIcon, BellIcon, CheckCircleIcon, ChevronUpDownIcon, HomeIcon, PlusIcon, ReviewIcon, SearchIcon, SidebarIcon } from "./nav-icons";
import { groupRows } from "@/lib/collaborate";
import { useCollaborate } from "@/lib/use-collaborate";

import { UnreadBadge } from "./notifications-menu";
import type { ShellActions } from "./shell-dialogs";
import { UserAvatar } from "./user-avatar";
import { UserMenu } from "./user-menu";
import { SIDEBAR_STORAGE_KEY } from "@/lib/theme";

/** Pages that get the side nav; the rest (a prototype, the canvas) keep the whole window and the top bar. */
export function hasSidebar(pathname: string) {
  return (
    pathname === "/" ||
    pathname === "/archive" ||
    pathname === "/notifications" ||
    pathname === "/feedback" ||
    pathname === "/collaborate" ||
    pathname === "/search" ||
    pathname === "/me" ||
    pathname === "/settings" ||
    pathname === "/pulse" ||
    pathname === "/design-system" ||
    pathname === "/storybook" ||
    pathname.startsWith("/design-qa") ||
    pathname.startsWith("/teams/")
  );
}

/** Local only: design QA works on the every-website checkout on this machine. */
const DESIGN_QA = process.env.NODE_ENV === "development";

// Open or collapsed is the person's, kept in this browser. It is drawn from <html data-sidebar>, which FirstPaintScript sets before
// the first paint and toggling keeps in step; this state is only what the collapse control says and whether rows show tips.
const KEY = SIDEBAR_STORAGE_KEY;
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
    if (chosen) document.documentElement.dataset.sidebar = "collapsed";
    else delete document.documentElement.dataset.sidebar;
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
  noTip = false,
  trailing,
  ...aria
}: {
  icon: ReactNode;
  label: string;
  href?: string;
  onClick?: () => void;
  active?: boolean;
  badge?: ReactNode;
  /** While the row's own menu is open, which would sit under the label. */
  noTip?: boolean;
  /** At the row's far end, fading with the label when the nav is collapsed: the user row's up-and-down. */
  trailing?: ReactNode;
} & Pick<ButtonHTMLAttributes<HTMLButtonElement>, "aria-haspopup" | "aria-expanded" | "disabled">) {
  const collapsed = useContext(Collapsed);
  const classes = `flex h-8 w-full items-center gap-3 rounded-[var(--r-control)] px-3 text-left text-14 transition-colors duration-[var(--dur-instant)] hover:bg-surface-hover disabled:pointer-events-none disabled:opacity-40 ${active ? "bg-surface-hover text-foreground" : "text-foreground-muted hover:text-foreground"}`;
  const content = (
    <>
      <span className="relative grid size-4 shrink-0 place-items-center">
        {icon}
        {badge ? <span className="absolute -right-2 -top-2">{badge}</span> : null}
      </span>
      <span className="min-w-0 flex-1 truncate whitespace-nowrap transition-opacity duration-[var(--dur-standard)] side-collapsed:opacity-0">{label}</span>
      {trailing ? <span className="shrink-0 transition-opacity duration-[var(--dur-standard)] side-collapsed:opacity-0">{trailing}</span> : null}
    </>
  );
  const common = { className: `peer ${classes}`, "aria-label": label };

  const row = href ? (
    <Link href={href} aria-current={active ? "page" : undefined} {...common}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} {...aria} {...common}>
      {content}
    </button>
  );
  // Open, the title is the label; in the rail the icon says it on hover.
  return collapsed && !noTip ? (
    <Tip label={label} side="right" align="start" className="flex w-full">
      {row}
    </Tip>
  ) : (
    row
  );
}

/** A group's name. When collapsed it keeps its height, so the rows below stay put and the gap reads as a break. */
function Heading({ children }: { children: string }) {
  return (
    <p className="flex h-8 items-center px-3 text-11 text-foreground-subtle transition-opacity duration-[var(--dur-standard)] side-collapsed:opacity-0">
      {children}
    </p>
  );
}

/** A team's mark: its initial, in a small hairline square. */
function TeamMark({ name }: { name: string }) {
  return (
    <span className="grid size-4 place-items-center rounded-[var(--r-md)] border border-border text-11 font-medium leading-none text-foreground">
      {name.charAt(0).toUpperCase()}
    </span>
  );
}

/**
 * The side nav for Home and the teams: the studio's way round, in place of the top bar from a laptop up. Home,
 * New, Search and Notifications; the teams, which scroll on their own when there are many; and at the foot
 * Archive and you; the collapse control is at the top right. Collapsed, it shrinks to a rail of icons.
 */
export function Sidebar({
  teams,
  unread,
  actions,
}: {
  /** Null until the studio's data has arrived: the frame is on screen before it, with the teams' places held. */
  teams: { slug: string; name: string; archived?: boolean }[] | null;
  unread: number;
  actions: ShellActions;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { name } = useUser();
  const starts = useStarts();
  const { collapsed, toggle } = useCollapsed();
  // Requests with something handed in that is not put away: what is waiting on this person.
  const { rows } = useCollaborate();
  const needYou = rows ? groupRows(rows).ready.length : 0;

  const visible = teams?.filter((team) => !team.archived) ?? null;

  return (
    <Collapsed.Provider value={collapsed}>
      <aside
        className="group/side sticky top-0 z-[var(--z-sticky)] hidden h-dvh w-[var(--sidebar-width)] shrink-0 flex-col gap-3 border-r border-border bg-background px-2 py-3 transition-[width] duration-[var(--dur-standard)] ease-[var(--curve-standard)] side-collapsed:w-[var(--sidebar-rail)] motion-reduce:transition-none lg:flex"
      >
        <nav aria-label="Studio" className="flex min-h-0 flex-1 flex-col gap-3">
          {/* The mark on the left, the collapse control on the right. Collapsed, the rail has room for one: the control stays and the mark fades away. */}
          <div className="relative flex h-8 shrink-0 justify-end px-1">
            <Link
              href="/"
              aria-label="Studio home"
              className="absolute left-1 top-0 transition-opacity duration-[var(--dur-standard)] side-collapsed:pointer-events-none side-collapsed:opacity-0"
            >
              <Logo />
            </Link>
            <Tip label={collapsed ? "Expand sidebar" : "Collapse sidebar"} side={collapsed ? "right" : "below"} align="end">
            <button
              type="button"
              onClick={toggle}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              className="peer grid size-8 place-items-center rounded-[var(--r-control)] text-foreground-muted transition-colors duration-[var(--dur-instant)] hover:bg-surface-hover hover:text-foreground"
            >
              <SidebarIcon />
            </button>
            </Tip>
          </div>

          <div className="flex flex-col gap-0.5">
            <SidebarItem icon={<HomeIcon />} label="Home" href="/" active={pathname === "/"} />
            {/* Always there; it is only off while the helper that starts prototypes can't be reached. */}
            <SidebarItem icon={<PlusIcon />} label="New" onClick={actions.create} disabled={!starts} />
            <SidebarItem icon={<SearchIcon />} label="Search" href="/search" active={pathname === "/search"} />
            <SidebarItem
              icon={<BellIcon />}
              label="Notifications"
              href="/notifications"
              active={pathname === "/notifications"}
              badge={<UnreadBadge count={unread} />}
            />
            <SidebarItem icon={<ReviewIcon />} label="Collaborate" href="/collaborate" active={pathname === "/collaborate"} badge={<UnreadBadge count={needYou} />} />
            {DESIGN_QA ? <SidebarItem icon={<CheckCircleIcon />} label="Design QA" href="/design-qa" active={pathname.startsWith("/design-qa")} /> : null}
          </div>

          <div className="-mx-2 flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto px-2 [scrollbar-width:none]">
            <div className="flex flex-col gap-0.5">
              <Heading>Teams</Heading>
              {visible === null
                ? [0, 1, 2].map((place) => (
                    <div key={place} aria-hidden className="flex h-8 items-center px-3">
                      <span className="pulse-soft h-3 w-full rounded-[var(--r-tag)] bg-surface" />
                    </div>
                  ))
                : null}
              {(visible ?? []).map((team) => (
                <SidebarItem
                  key={team.slug}
                  icon={<TeamMark name={team.name} />}
                  label={team.name}
                  href={`/teams/${team.slug}`}
                  active={pathname === `/teams/${team.slug}` || pathname.startsWith(`/teams/${team.slug}/`)}
                />
              ))}
            </div>
          </div>
        </nav>

        <div className="flex flex-col gap-0.5">
          <SidebarItem icon={<ArchiveIcon />} label="Archive" href="/archive" active={pathname === "/archive"} />
          <UserMenu
            onSettings={() => router.push("/settings")}
            beside={collapsed}
            trigger={({ open, toggle: toggleMenu }) => (
              <SidebarItem
                icon={<UserAvatar name={name} className="size-5" />}
                label={name || "Guest"}
                trailing={<ChevronUpDownIcon className="text-foreground-subtle" />}
                onClick={toggleMenu}
                aria-haspopup="menu"
                aria-expanded={open}
                noTip={open}
              />
            )}
          />
        </div>
      </aside>
    </Collapsed.Provider>
  );
}
