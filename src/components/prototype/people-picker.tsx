"use client";

import { useEffect, useState } from "react";

import { UserAvatar } from "@/components/shell/user-avatar";
import { fieldClass } from "@/components/ui/dialog-form";
import { slackMembers, slackState } from "@/lib/registry/actions";
import { useUser } from "@/lib/use-user";

const rowClass = "flex cursor-pointer items-center gap-2.5 rounded-[var(--r-control)] px-2.5 py-1.5 text-14 hover:bg-surface-hover";

export type Picked = { name: string; slackId?: string };

/**
 * Who is being asked, from the Slack workspace when it can be read (they are told by who they are there), else from the names the studio knows.
 * The same list for every request that asks somebody (a review, a copy), so the person chosen is the same kind of thing in each.
 */
export function PeoplePicker({ legend, value, onChange }: { legend: string; value: Picked[]; onChange: (next: Picked[]) => void }) {
  const { name, people } = useUser();
  const [members, setMembers] = useState<{ id: string; name: string; image?: string }[] | null>(null);
  const [membersProblem, setMembersProblem] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // Everyone who has said who they are on Slack, on any browser. Those are reachable; the rest only see the request in the studio.
  const [onSlack, setOnSlack] = useState<{ connected: boolean; names: string[] } | null>(null);

  useEffect(() => {
    let current = true;
    void slackMembers().then((result) => {
      if (!current) return;
      if (result.ok) setMembers(result.value);
      // Slack not being connected is not a problem to report; the permission missing is.
      else if (!/isn't connected/.test(result.error)) setMembersProblem(result.error);
    });
    return () => {
      current = false;
    };
  }, []);

  useEffect(() => {
    let current = true;
    void slackState(name ?? "").then((result) => {
      if (current && result.ok) setOnSlack({ connected: result.value.connected, names: result.value.people });
    });
    return () => {
      current = false;
    };
  }, [name]);

  // The workspace's people when it can be read; else this browser's people, then anybody else the studio knows from Slack.
  type Row = { key: string; name: string; slackId?: string; image?: string; profile?: (typeof people)[number] };
  const known = new Set(people.map((person) => person.name.toLowerCase()));
  const fallback: Row[] = [
    ...people.map((person) => ({ key: person.name, name: person.name, profile: person })),
    ...(onSlack?.names.filter((who) => !known.has(who.toLowerCase())).map((who) => ({ key: who, name: who })) ?? []),
  ];
  const rows: Row[] = members ? members.map((member) => ({ key: member.id, name: member.name, slackId: member.id, image: member.image })) : fallback;
  const reachable = !members && onSlack?.connected ? onSlack.names.map((who) => who.toLowerCase()) : null;
  const shown = search.trim() ? rows.filter((row) => row.name.toLowerCase().includes(search.trim().toLowerCase())) : rows;
  const isChosen = (row: Row) => value.some((one) => (row.slackId ? one.slackId === row.slackId : one.name === row.name));
  const toggle = (row: Row) => onChange(isChosen(row) ? value.filter((one) => !(row.slackId ? one.slackId === row.slackId : one.name === row.name)) : [...value, { name: row.name, slackId: row.slackId }]);
  // The person asking, among the rows: their full name, or the first name they use here.
  const mine = (name ?? "").trim().toLowerCase();
  const isYou = (row: Row) => !!mine && (row.name.toLowerCase() === mine || row.name.toLowerCase().split(/\s+/)[0] === mine);

  return (
    <fieldset className="flex flex-col gap-2">
      <legend className="sr-only">{legend}</legend>
      {rows.length > 8 ? <input type="search" aria-label="Search people" placeholder="Search people" value={search} onChange={(event) => setSearch(event.target.value)} className={`${fieldClass} font-normal`} /> : null}
      <div className="flex max-h-44 flex-col gap-1 overflow-y-auto">
        {shown.map((row) => (
          <label key={row.key} className={rowClass}>
            <input type="checkbox" checked={isChosen(row)} onChange={() => toggle(row)} className="size-4 accent-[var(--accent)]" />
            {row.image ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={row.image} alt="" className="size-6 shrink-0 rounded-[var(--r-full)] object-cover" />
            ) : (
              <UserAvatar name={row.name} profile={row.profile} className="size-6" />
            )}
            <span className="min-w-0 flex-1 truncate">{row.name}</span>
            {isYou(row) ? <span className="shrink-0 text-11 text-foreground-muted">You</span> : null}
            {reachable && !reachable.includes(row.name.toLowerCase()) ? <span className="shrink-0 text-11 text-foreground-muted">Not on Slack</span> : null}
          </label>
        ))}
        {!shown.length ? <p className="px-2.5 text-12 text-foreground-muted">{rows.length ? "Nobody by that name." : "Add a teammate from the user menu to ask them."}</p> : null}
      </div>
      {membersProblem ? <p className="px-2.5 text-11 text-destructive">{membersProblem}</p> : null}
    </fieldset>
  );
}
