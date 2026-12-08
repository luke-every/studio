"use client";

import { useEffect, useState } from "react";

import { UserAvatar } from "@/components/shell/user-avatar";
import { fieldClass } from "@/components/ui/dialog-form";
import { keep, kept } from "@/lib/kept";
import { slackMembers, slackState } from "@/lib/registry/actions";
import { useUser } from "@/lib/use-user";

const rowClass = "flex cursor-pointer items-center gap-2.5 rounded-[var(--r-control)] px-2.5 py-1.5 text-14 hover:bg-surface-hover";

export type Picked = { name: string; slackId?: string };

type Member = { id: string; name: string; image?: string };
const MEMBERS_KEY = "studio.slack-members";
/** Asked first, so she is at the top of every list. */
const FIRST = /^helena\b/i;

const RECENT_KEY = "studio.recently-sent-to";
const personKey = (one: Picked) => one.slackId ?? one.name;

/** Notes who a request was just sent to, so they lead the list next time (in a review and a copy request alike). Kept in this browser. */
export function rememberSent(sent: Picked[]) {
  const now = sent.map(personKey);
  keep(RECENT_KEY, [...now, ...(kept<string[]>(RECENT_KEY) ?? []).filter((key) => !now.includes(key))].slice(0, 30));
}

/** The workspace's people as last read: the list is there at once when the picker opens, then checked in the background. */
let lastMembers: Member[] | null = null;

/**
 * Who is being asked, from the Slack workspace when it can be read (they are told by who they are there), else from the names the studio knows.
 * The same list for every request that asks somebody (a review, a copy), so the person chosen is the same kind of thing in each.
 */
export function PeoplePicker({ legend, value, onChange, fill = false }: { legend: string; value: Picked[]; onChange: (next: Picked[]) => void; /** The list takes the height the step has left, instead of stopping at a short one. */ fill?: boolean }) {
  const { name, people } = useUser();
  const [members, setMembers] = useState<Member[] | null>(() => (lastMembers ??= kept<Member[]>(MEMBERS_KEY)));
  const [membersProblem, setMembersProblem] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  // Everyone who has said who they are on Slack, on any browser. Those are reachable; the rest only see the request in the studio.
  const [onSlack, setOnSlack] = useState<{ connected: boolean; names: string[] } | null>(null);

  useEffect(() => {
    let current = true;
    void slackMembers().then((result) => {
      if (!current) return;
      if (result.ok) {
        lastMembers = result.value;
        keep(MEMBERS_KEY, result.value);
        // Only a change redraws the list, so what is already shown does not flicker.
        setMembers((now) => (JSON.stringify(now) === JSON.stringify(result.value) ? now : result.value));
      }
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
  const all: Row[] = members ? members.map((member) => ({ key: member.id, name: member.name, slackId: member.id, image: member.image })) : fallback;
  // Whoever was sent to most recently first, then the one who is always asked first, then everyone else as they came.
  const [recent] = useState(() => kept<string[]>(RECENT_KEY) ?? []);
  const rank = (row: Row) => {
    const at = recent.indexOf(row.slackId ?? row.name);
    return at >= 0 ? at : FIRST.test(row.name) ? recent.length : recent.length + 1;
  };
  const rows = [...all].sort((a, b) => rank(a) - rank(b));
  const reachable = !members && onSlack?.connected ? onSlack.names.map((who) => who.toLowerCase()) : null;
  const shown = search.trim() ? rows.filter((row) => row.name.toLowerCase().includes(search.trim().toLowerCase())) : rows;
  const isChosen = (row: Row) => value.some((one) => (row.slackId ? one.slackId === row.slackId : one.name === row.name));
  const toggle = (row: Row) => onChange(isChosen(row) ? value.filter((one) => !(row.slackId ? one.slackId === row.slackId : one.name === row.name)) : [...value, { name: row.name, slackId: row.slackId }]);
  // The person asking, among the rows: their full name, or the first name they use here.
  const mine = (name ?? "").trim().toLowerCase();
  const isYou = (row: Row) => !!mine && (row.name.toLowerCase() === mine || row.name.toLowerCase().split(/\s+/)[0] === mine);

  return (
    <fieldset className={`flex flex-col gap-2 ${fill ? "min-h-0 flex-1" : ""}`}>
      <legend className="sr-only">{legend}</legend>
      {rows.length > 8 ? <input type="search" aria-label="Search people" placeholder="Search people" value={search} onChange={(event) => setSearch(event.target.value)} className={`${fieldClass} font-normal`} /> : null}
      <div className={`flex flex-col gap-1 overflow-y-auto ${fill ? "min-h-0 flex-1" : "h-44"}`}>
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
