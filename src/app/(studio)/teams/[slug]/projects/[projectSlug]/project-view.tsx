"use client";

import Link from "next/link";
import { notFound, useParams } from "next/navigation";

import { FeedGrid } from "@/components/home/feed-grid";
import { FeedTile } from "@/components/home/feed-tile";
import { AddPrototype } from "@/components/prototype/add-prototype";
import { useStudioData, useOpened } from "@/lib/data/studio-store";
import { prototypesInProject } from "@/lib/registry/select";
import { formatUpdated } from "@/lib/format";

/**
 * A project folder: the prototypes filed into it, most recently opened
 * first. A client view over the snapshot the layout already loaded.
 */
export function ProjectView() {
  const params = useParams<{ slug: string; projectSlug: string }>();
  const { teams, projects, prototypes } = useStudioData();
  const opened = useOpened();

  const team = teams.find((candidate) => candidate.slug === params.slug);
  const project = projects.find(
    (candidate) => candidate.slug === params.projectSlug && candidate.teamSlug === params.slug,
  );
  if (!team || !project) notFound();

  const contents = prototypesInProject(project.slug, prototypes, opened);

  return (
    <div className="w-full px-5 pb-8 pt-2 sm:px-8 sm:pb-10">
      <Link
        href={`/teams/${team.slug}`}
        className="text-11 text-foreground-subtle transition-colors duration-[var(--dur-fast)] hover:text-foreground"
      >
        ← {team.name}
      </Link>

      <header className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <p className="text-eyebrow">{team.name} · Project</p>
          <h1 className="mt-1.5 text-20 font-medium tracking-[var(--tracking-tight)] text-foreground">
            {project.name}
          </h1>
          <p className="mt-2 text-11 text-foreground-subtle">
            {contents.length} {contents.length === 1 ? "prototype" : "prototypes"}
            {contents[0] ? ` · ${formatUpdated(contents[0].updatedAt)}` : null}
          </p>
        </div>

        <div className="flex items-center gap-2">
          <AddPrototype teamSlug={team.slug} projectSlug={project.slug} trigger="button" />
        </div>
      </header>

      <div className="mt-8 border-t border-divider pt-7">
        {contents.length > 0 ? (
          <FeedGrid>
            {contents.map((prototype, index) => (
              <FeedTile key={prototype.slug} prototype={prototype} priority={index < 3} />
            ))}
          </FeedGrid>
        ) : (
          <div className="max-w-[44ch] py-10">
            <p className="text-16 text-foreground">Nothing filed in here yet.</p>
            <p className="mt-2 text-12 leading-[var(--leading-relaxed)] text-foreground-muted">
              Use the menu on any prototype in {team.name} to file it into {project.name}.
              Nothing moves — a project is a way of looking at the team&rsquo;s work, not a
              place things disappear into.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
