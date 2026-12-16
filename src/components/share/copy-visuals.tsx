/** The pictures on copywriting mode's three cards: made up, placeholders only, in the amber the mode wears. */

const bar = "rounded-[var(--r-xs)] bg-surface-inset";

/** A page's worth of grey blocks around the words on show. */
function Page({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`flex flex-col gap-1.5 rounded-[var(--r-lg)] border border-border bg-surface p-2 ${wide ? "w-28" : "w-full"}`}>
      <span className={`h-1.5 w-8 ${bar}`} />
      {children}
    </div>
  );
}

/** A screen with its headline picked for writing: a box round the words, the text selected in part and a cursor blinking after it. */
export function EditVisual() {
  return (
    <div className="w-56 shrink-0 scale-90">
      <Page>
        <span className="h-14 rounded-[var(--r-sm)] bg-surface-hover" />
        <span className="relative my-1 block">
          <span className="relative block rounded-[var(--r-xs)] border border-[var(--content)] px-1.5 py-1 text-14 font-medium leading-5 text-foreground">
            <span className="bg-[var(--content-highlight)]">Fresh meals,</span> made for you
            <span className="caret-blink ml-px inline-block h-4 w-0.5 translate-y-0.5 bg-[var(--content)]" />
          </span>
          <span className="absolute -top-4 left-0 rounded-t-[var(--r-xs)] bg-[var(--content)] px-1.5 text-11 font-medium leading-4 text-[var(--content-foreground)]">Heading</span>
        </span>
        <span className={`h-1.5 w-full ${bar}`} />
        <span className={`h-1.5 w-2/3 ${bar}`} />
        <span className="mt-1 h-5 w-16 rounded-[var(--r-sm)] bg-surface-hover" />
      </Page>
    </div>
  );
}

const LINES: { key: string; text: string; picked?: boolean }[] = [
  { key: "hero.title", text: "Fresh meals, made for you" },
  { key: "hero.cta", text: "Start your plan", picked: true },
  { key: "plan.note", text: "Skip or pause any week" },
  { key: "footer.help", text: "Need a hand? Ask us" },
];

/** The copy document: every line of the page in a list, a key and its words, one of them marked as being looked at. */
export function DocVisual() {
  return (
    <div className="flex w-60 shrink-0 scale-90 flex-col overflow-hidden rounded-[var(--r-lg)] border border-border bg-surface-elevated shadow-floating">
      <div className="flex h-9 items-center justify-between border-b border-divider px-3">
        <span className="text-12 font-medium text-foreground">Home page</span>
        <span className="text-11 text-foreground-muted">{LINES.length} lines</span>
      </div>
      <ul className="flex flex-col gap-0.5 p-1.5">
        {LINES.map((line) => (
          <li key={line.key} className={`flex flex-col rounded-[var(--r-md)] px-2 py-1.5 ${line.picked ? "bg-[var(--content-muted)]" : ""}`}>
            <span className="text-11 text-foreground-muted">{line.key}</span>
            <span className="truncate text-12 text-foreground">{line.text}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

const SIZES = [
  { name: "Mobile", width: "w-12" },
  { name: "Tablet", width: "w-20" },
  { name: "Desktop", width: "w-32" },
];

/** The same screen at three widths side by side on the canvas, each with its name over it and the words a line or two longer where there is room. */
export function BreakpointsVisual() {
  return (
    <div className="flex shrink-0 scale-90 items-end gap-3">
      {SIZES.map((size, index) => (
        <div key={size.name} className={`flex ${size.width} shrink-0 flex-col gap-1.5`}>
          <span className="truncate text-11 text-foreground-muted">{size.name}</span>
          <div className="flex flex-col gap-1 rounded-[var(--r-md)] border border-border bg-surface p-1.5">
            <span className="h-6 rounded-[var(--r-sm)] bg-surface-hover" />
            <span className="h-1.5 rounded-[var(--r-xs)] bg-[var(--content)]" />
            <span className={`h-1.5 w-3/4 ${bar}`} />
            {index > 0 ? <span className={`h-1.5 w-1/2 ${bar}`} /> : null}
            {index > 1 ? <span className={`h-1.5 w-2/3 ${bar}`} /> : null}
            <span className="mt-1 h-3 w-8 rounded-[var(--r-xs)] bg-surface-hover" />
          </div>
        </div>
      ))}
    </div>
  );
}
