"use client";

import { FeedGrid } from "@/components/home/feed-grid";
import { FeedTile } from "@/components/home/feed-tile";
import { latestPrototypes } from "@/lib/registry/select";
import { useStudioData } from "@/lib/data/studio-store";

/**
 * Home.
 *
 * The feed: every prototype, most recently changed first, one tile each.

 */
export default function HomePage() {
  const { prototypes } = useStudioData();

  const feed = latestPrototypes(prototypes.length, prototypes);

  return (
    <div className="w-full px-5 pb-8 pt-2 sm:px-8 sm:pb-10">
      {feed.length === 0 ? (
        <p className="py-10 text-12 text-foreground-muted">
          Nothing here yet. Push a prototype and it will show up first.
        </p>
      ) : (
        <FeedGrid>
          {feed.map((prototype, index) => (
            <FeedTile key={prototype.slug} prototype={prototype} priority={index < 3} />
          ))}
        </FeedGrid>
      )}
    </div>
  );
}
