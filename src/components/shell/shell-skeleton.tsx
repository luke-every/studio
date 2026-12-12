"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import { Logo } from "./logo";
import { PageSkeleton } from "./page-skeletons";
import { ShellFrame } from "./shell-frame";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";

const nothing = () => {};
const noActions = { search: nothing, setup: nothing, settings: nothing, profile: nothing, create: nothing };

/**
 * The studio's frame before its data has arrived: the side nav where the loaded studio has one (with the teams' places
 * held), otherwise the wordmark bar, the tab bar and a grid of tiles holding their place. It is the same frame the loaded
 * studio has, so nothing moves when the real page replaces it.
 */
export function ShellSkeleton() {
  const pathname = usePathname();
  const bare = /^\/prototypes\/[^/]+\/?$/.test(pathname);

  return (
    <ShellFrame side={<Sidebar teams={null} unread={0} actions={noActions} away={bare} />} bare={bare}>
      {bare ? null : (
        <header className="sticky top-0 z-[var(--z-sticky)] bg-background lg:hidden">
          <div className="flex h-[var(--nav-height)] items-center px-4 sm:px-6">
            <Link href="/" aria-label="Studio home" className="shrink-0">
              <Logo />
            </Link>
          </div>
        </header>
      )}
      <main aria-busy className={`min-w-0 flex-1 ${bare ? "" : "lg:pt-6"}`}>
        <PageSkeleton path={pathname} />
      </main>
      <TabBar />
    </ShellFrame>
  );
}
