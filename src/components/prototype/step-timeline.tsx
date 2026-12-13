/** The colour a kind of step is known by: copy and translations are Content's amber, a review is Design's blue, a handoff is Dev's green. */
export const stepColour = (kind: "copy" | "review" | "step") => (kind === "copy" ? "var(--content)" : kind === "review" ? "var(--selection)" : "var(--dev)");

/**
 * The left edge of a timeline row: a dot and the line through it to the rows above and below, the line on the dot's own centre. The row is
 * `group/step` and `flex`, and as tall as its content (the line runs to its foot, so the gap under it is crossed too); `centre` is how far down the
 * dot sits, which is the middle of the row's first line. Filled while it is open, a ring once it is done or closed.
 */
export function TimelineRail({ colour, hollow = false, centre }: { colour: string; hollow?: boolean; centre: string }) {
  return (
    <span aria-hidden className="relative w-2 shrink-0 self-stretch">
      <span style={{ height: centre }} className="absolute left-1/2 top-0 w-px -translate-x-1/2 bg-border group-first/step:hidden" />
      <span style={{ top: centre }} className="absolute bottom-0 left-1/2 w-px -translate-x-1/2 bg-border group-last/step:hidden" />
      <span
        style={{ top: centre, ...(hollow ? { borderColor: colour } : { background: colour }) }}
        className={`absolute left-0 size-2 -translate-y-1/2 rounded-full ${hollow ? "border-2 bg-[var(--shell-body)]" : ""}`}
      />
    </span>
  );
}
