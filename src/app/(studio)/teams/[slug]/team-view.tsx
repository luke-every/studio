"use client";

import { notFound, useParams } from "next/navigation";

import { FeedGrid } from "@/components/home/feed-grid";
import { FeedTile } from "@/components/home/feed-tile";
import { ProjectStrip } from "@/components/project/project-strip";
import { AddPrototype } from "@/components/prototype/add-prototype";
import { prototypesInTeam } from "@/lib/registry/select";
import { useStudioData, useOpened } from "@/lib/data/studio-store";

/**
 * A team, and the prototypes inside it.
 *
 * A client view over the snapshot the layout already loaded, so opening a
 * team costs nothing: no fetch, no server render, no wait.
 */
export function TeamView() {
  const params = useParams<{ slug: string }>();
  const { teams, prototypes } = useStudioData();
  const opened = useOpened();

  const team = teams.find((candidate) => candidate.slug === params.slug);
  if (!team) notFound();

  const contents = prototypesInTeam(team.slug, prototypes, opened);

  return (
    <div className="w-full px-5 pb-8 pt-2 sm:px-8 sm:pb-10">
      <div>
        <ProjectStrip teamSlug={team.slug} />
      </div>

      <div className="mt-11 border-t border-divider pt-7">
        <div className="mb-5 flex items-center justify-between gap-4">
          <h2 className="text-eyebrow">All prototypes</h2>
          <div className="flex items-center gap-2">
            <AddPrototype teamSlug={team.slug} trigger="button" />
          </div>
        </div>
        {contents.length > 0 ? (
          <FeedGrid>
            {contents.map((prototype, index) => (
              <FeedTile key={prototype.slug} prototype={prototype} priority={index < 3} />
            ))}
          </FeedGrid>
        ) : (
          <div className="max-w-[44ch] py-10">
            <p className="text-16 text-foreground">Nothing in here yet.</p>
            <p className="mt-2 text-12 leading-[var(--leading-relaxed)] text-foreground-muted">
              {team.name} is an empty room with a good question in it. The first prototype will show up here once there is something to look at.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
