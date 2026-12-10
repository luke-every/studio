"use client";

import { notFound, useParams } from "next/navigation";

import { FeedGrid } from "@/components/home/feed-grid";
import { FeedTile } from "@/components/home/feed-tile";
import { AddPrototype } from "@/components/prototype/add-prototype";
import { prototypesInTeam } from "@/lib/registry/select";
import { useStudioData, useOpened } from "@/lib/data/studio-store";

/**
 * A team: its name, and the prototypes inside it. (Its projects are still there at their own addresses, but not listed here.)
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
      <div className="mb-6 flex items-center justify-between gap-4">
        <h1 className="text-20 font-medium tracking-[var(--tracking-tight)] text-foreground">{team.name}</h1>
        <AddPrototype teamSlug={team.slug} trigger="button" />
      </div>
      {contents.length > 0 ? (
        <FeedGrid key={team.slug}>
          {contents.map((prototype, index) => (
            <FeedTile key={prototype.slug} prototype={prototype} priority={index < 3} />
          ))}
        </FeedGrid>
      ) : (
        <div className="max-w-[44ch] py-10">
          <p className="text-16 text-foreground">No prototypes yet</p>
          <p className="mt-2 text-12 leading-[var(--leading-relaxed)] text-foreground-muted">Start the first with Add prototype.</p>
        </div>
      )}
    </div>
  );
}
