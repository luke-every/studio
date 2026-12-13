import type { ReactNode } from "react";

import { AvatarStack } from "@/components/shell/user-avatar";
import { Stamp } from "@/components/ui/stamp";
import type { Person } from "@/lib/registry/types";

/**
 * A prototype's name and version, and under it who worked on it and when it last changed: the heading of the share view's details and of its document, so
 * the two read the same and keep the same space between the title and what is under it. `trailing` sits at the end of the second line.
 */
export function PageHeading({ name, versionLabel, people, updatedAt, trailing, corner, className = "" }: { name: string; versionLabel: string; people: Person[]; updatedAt: string; trailing?: ReactNode; /** Controls at the end of the title's row; the version then follows the title. */ corner?: ReactNode; className?: string }) {
  return (
    <div className={`flex flex-col gap-2.5 ${className}`}>
      <div className={`flex gap-3 ${corner ? "items-center" : "items-baseline justify-between"}`}>
        <h1 className="min-w-0 text-24 font-medium tracking-[var(--tracking-tight)] text-foreground">{name}</h1>
        <span className="shrink-0 text-14 text-foreground-subtle">{versionLabel}</span>
        {corner ? <span className="ml-auto flex shrink-0 items-center gap-2">{corner}</span> : null}
      </div>
      <div className="relative flex items-center gap-1.5 text-14 text-foreground-subtle">
        <AvatarStack people={people} className="size-5" overlap="-ml-1.5" ring="ring-tile" />
        <span className="text-foreground-muted">{people.length > 2 ? `${people[0].name} +${people.length - 1}` : people.map((person) => person.name).join(", ")}</span>
        <span aria-hidden>·</span>
        <span>
          Last updated <Stamp iso={updatedAt} relative />
        </span>
        {/* Laid over the end of the line, not in it: a taller control would make the line taller and change the space under the title. */}
        {trailing ? <span className="absolute right-0 top-1/2 -translate-y-1/2">{trailing}</span> : null}
      </div>
    </div>
  );
}
