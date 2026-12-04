import type { ReactNode } from "react";

import { UserAvatar } from "@/components/shell/user-avatar";

/** One person on a request: who, where they have got to and when, what they handed in, and a way to send their link. */
export type RequestPerson = { name: string; state: ReactNode; when?: ReactNode; detail?: ReactNode; action?: ReactNode };

/**
 * A request, review or copy, in one shape so the two read the same. What matters is who it is with and where each person has got to, so the people lead,
 * each with what they handed in under them. What the request was (its version, size, due date, when) is the quiet line beneath, with the message, and
 * the one thing that needs doing (lines to look at) at its end.
 */
export function RequestCard({ meta, flag, message, people }: { meta: ReactNode; flag?: ReactNode; message?: string; people: RequestPerson[] }) {
  return (
    <li className="flex flex-col gap-4 rounded-[var(--r-md)] border border-border p-4">
      <ul className="flex flex-col divide-y divide-border">
        {people.map((person) => (
          <li key={person.name} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
            <div className="flex items-center justify-between gap-3">
              <span className="flex min-w-0 items-center gap-2.5">
                <UserAvatar name={person.name} className="size-6" />
                <span className="truncate text-14 font-medium text-foreground">{person.name}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2 text-12 text-foreground-muted">
                {person.state}
                {person.when}
                {person.action}
              </span>
            </div>
            {person.detail ? <div className="flex flex-col gap-1.5 pl-[2.125rem]">{person.detail}</div> : null}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1.5 border-t border-border pt-3">
        <div className="flex items-center justify-between gap-3">
          <p className="min-w-0 text-12 text-foreground-subtle">{meta}</p>
          {flag}
        </div>
        {message ? <p className="line-clamp-3 whitespace-pre-wrap text-14 text-foreground-muted">{message}</p> : null}
      </div>
    </li>
  );
}
