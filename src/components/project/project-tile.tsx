import Link from "next/link";

/**
 * A folder inside a team: its name, how much is in it. Small enough
 * to sit in a row above the work rather than compete with it.
 */
export function ProjectTile({
  href,
  slug,
  name,
  count,
}: {
  href: string;
  slug: string;
  name: string;
  count: number;
}) {
  return (
    <Link href={href} className="group flex w-[9.5rem] shrink-0 flex-col gap-2">
      <div aria-hidden className="aspect-[5/3] w-full rounded-[var(--r-thumb)] bg-tile shadow-[inset_0_0_0_1px_var(--border)]" />
      <div className="min-w-0">
        <p className="truncate text-base text-foreground">{name}</p>
        <p className="truncate text-sm text-foreground-subtle">
          {count} {count === 1 ? "prototype" : "prototypes"}
        </p>
      </div>
    </Link>
  );
}
