import type { ReactNode } from "react";

/**
 * The body of a page that isn't Home: a title, and the page beneath it. From a laptop up it sits in a wide gutter
 * either side; on a phone it keeps the narrow one. The title is close to nothing above the content, so it reads as the page's, not the list's.
 * `narrow` (a page of rows and text, not a grid: notifications, settings) keeps it to `--content-width`, in the middle, with more room above.
 */
export function PageFrame({ title, narrow = false, children }: { title: string; narrow?: boolean; children: ReactNode }) {
  return (
    <div className={`flex w-full flex-col px-5 pb-8 sm:px-8 sm:pb-10 lg:px-[var(--page-gutter)] ${narrow ? "pt-6 sm:pt-10" : "pt-2"}`}>
      <div className={`flex w-full flex-col gap-6 ${narrow ? "mx-auto max-w-[var(--content-width)]" : ""}`}>
        {/* It arrives as the feed's tiles do (`stagger-in`), the title and then what is under it, each time the page is opened. */}
        <h1 className="stagger-in text-20 font-medium tracking-[var(--tracking-tight)] text-foreground">{title}</h1>
        <div className="stagger-in flex flex-col [--i:1]">{children}</div>
      </div>
    </div>
  );
}
