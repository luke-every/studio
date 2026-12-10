"use client";

import { FeedGrid } from "@/components/home/feed-grid";
import { FeedTile } from "@/components/home/feed-tile";
import { useStudioData } from "@/lib/data/studio-store";
import { latestPrototypes } from "@/lib/registry/select";
import { useMediaQuery } from "@/lib/use-media-query";

/**
 * Live, on this machine: the prototypes with a dev server running in their folder, so a change shows as soon as it is
 * saved. Which are running is read when the page loads, so refresh after starting one. The live studio has none, and
 * its tab bar has no Live tab. On a phone (the studio added to its home screen, see /phone) a tile opens the prototype
 * itself, full screen, with a handle for the rest; on the Mac, its page as usual.
 */
export default function LivePage() {
  const { prototypes } = useStudioData();
  const running = latestPrototypes(prototypes.length, prototypes).filter((prototype) => prototype.current.live);
  const onPhone = useMediaQuery("(max-width: 639px)");

  return (
    <div className="w-full px-5 pb-8 pt-2 max-sm:pt-6 sm:px-8 sm:pb-10">
      <h1 className="mb-6 text-24 font-medium tracking-[var(--tracking-tight)] sm:hidden">Live on your Mac</h1>
      {running.length === 0 ? (
        <p className="py-10 text-12 text-foreground-muted">Nothing running. Start a prototype&rsquo;s dev server and it shows up here.</p>
      ) : (
        <FeedGrid>
          {running.map((prototype, index) => (
            <FeedTile
              key={prototype.slug}
              prototype={prototype}
              priority={index < 3}
              href={onPhone ? `/prototypes/${prototype.slug}?phone=1` : undefined}
              instant={onPhone}
            />
          ))}
        </FeedGrid>
      )}
    </div>
  );
}
