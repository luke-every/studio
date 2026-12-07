"use client";

import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

import { MotionPopover } from "@/components/motion";
import { CheckIcon, GlobeIcon, ImportIcon, PencilIcon, PlusIcon, ReviewIcon, UndoIcon } from "@/components/shell/nav-icons";
import { UnreadBadge } from "@/components/shell/notifications-menu";
import { UserAvatar } from "@/components/shell/user-avatar";
import { IconButton } from "@/components/ui/button";
import { Chip } from "@/components/ui/chip";
import { Stamp } from "@/components/ui/stamp";
import { languageName } from "@/lib/languages";
import type { ProcessStep } from "@/lib/process";
import { addStep, listSteps, setStepClosed } from "@/lib/registry/actions";
import { useUser } from "@/lib/use-user";
import type { Prototype } from "@/lib/registry/types";
import { dueLabel, pastDue } from "@/lib/reviews";

import { CopyReviewModal } from "./copy-review-modal";
import { RequestReviewDialog } from "./request-review-dialog";
import { RequestsModal, type RequestKind } from "./requests-modal";
import { useReviews } from "./review-list";
import { SendCopyDialog } from "./send-copy-dialog";
import { StoryblokDialog } from "./storyblok-dialog";
import { useCopyRequests } from "./use-copy-requests";
import { ReviewState } from "./review-state";
import { useReviewChoices } from "./use-review-choices";

/** The steps read last, by prototype: shown at once when the menu is opened again, then brought up to date. */
const lastSteps = new Map<string, ProcessStep[]>();

const rowClass = "flex w-full items-center gap-2.5 rounded-[var(--r-control)] px-2.5 py-1.5 text-left text-14 text-foreground hover:bg-menu-hover";

/** The kinds of step that can be added, and what each starts. */
const ADD = [
  { id: "copy", label: "Copy", icon: PencilIcon },
  { id: "translations", label: "Translations", icon: GlobeIcon },
  { id: "review", label: "Review", icon: ReviewIcon },
  { id: "storyblok", label: "Storyblok", icon: ImportIcon },
  { id: "handoff", label: "Handoff to dev", icon: CheckIcon },
] as const;

/**
 * The prototype's process beside Share: the steps its team has taken it through, oldest first, each with who was involved and where they got to. A step is added with the
 * plus at the foot: copy and review start their request (and are listed from it), a handoff or a step named here is a mark in the trail that is finished by hand. Nothing is
 * taken out; a finished step stays. On hover (a tap on a touch screen).
 */
export function AskMenu({ prototype, version }: { prototype: Prototype; version: string }) {
  const { name: me } = useUser();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<RequestKind | null>(null);
  // The requests of this prototype, in full, and which kind they open on.
  const [requestsOpen, setRequestsOpen] = useState<RequestKind | null>(null);
  // A copy request with words handed in opens on those words, to read.
  const [reading, setReading] = useState<{ version: string; languages: string[] } | null>(null);
  const [storyblok, setStoryblok] = useState(false);
  const [adding, setAdding] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // Read from the start, not only when the menu is open: the count on the icon says whether something has come back.
  const { reviews } = useReviews(prototype.slug);
  const { requests: copies } = useCopyRequests(prototype.slug);
  const needsYou = (copies?.filter((request) => !request.closedAt && request.waiting).length ?? 0) + (reviews?.filter((review) => !review.closedAt && review.reviewers.some((one) => one.doneAt)).length ?? 0);
  const [steps, setSteps] = useState<ProcessStep[] | null>(() => lastSteps.get(prototype.slug) ?? null);
  const loadSteps = useCallback(async () => {
    const result = await listSteps(prototype.slug);
    if (!result.ok) return;
    lastSteps.set(prototype.slug, result.value);
    setSteps(result.value);
  }, [prototype.slug]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read when the menu opens
    if (open) void loadSteps();
  }, [open, loadSteps]);
  // What the version offers to look at is read now, so the request dialog opens straight onto the right step instead of working it out in front of you.
  const pushed = prototype.versions.filter((one) => !one.live && !one.blank);
  useReviewChoices((pushed.find((one) => one.version === version) ?? pushed[0])?.url, prototype.name);
  const [wasOpen, setWasOpen] = useState(false);
  if (open && !wasOpen) setWasOpen(true);

  const choose = (next: RequestKind) => {
    setOpen(false);
    setDialog(next);
  };
  const see = (next: RequestKind) => {
    setOpen(false);
    setRequestsOpen(next);
  };
  const add = async (kind: "handoff", name: string) => {
    setProblem(null);
    const result = await addStep(prototype.slug, kind, name, me ?? undefined);
    if (!result.ok) return setProblem(result.error);
    setAdding(false);
    await loadSteps();
  };
  const pick = (id: (typeof ADD)[number]["id"]) => {
    if (id === "copy" || id === "review") return choose(id);
    if (id === "storyblok") return void (setOpen(false), setStoryblok(true));
    if (id === "translations") return void (setOpen(false), setTranslating(true));
    void add("handoff", "Handoff to dev");
  };

  // Every kind of step in one trail, oldest first.
  const trail =
    reviews && copies && steps
      ? [
          ...reviews.map((review) => ({ kind: "review" as const, at: review.at, review })),
          ...copies.map((request) => ({ kind: "copy" as const, at: request.at, request })),
          ...steps.map((step) => ({ kind: "step" as const, at: step.at, step })),
        ].sort((a, b) => a.at.localeCompare(b.at))
      : null;

  // Rows the trail did not have a moment ago ease in; the ones it already showed (and everything the first time) just stand there.
  const keys = trail?.map((item) => `${item.kind}:${item.kind === "step" ? item.step.id : item.kind === "review" ? item.review.id : item.request.id}`).join("\n") ?? null;
  const [known, setKnown] = useState<ReadonlySet<string> | null>(null);
  useEffect(() => {
    if (keys === null) return;
    const now = new Set(keys.split("\n").filter(Boolean));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- remembers what has been shown
    setKnown((before) => (before ? new Set([...before, ...now]) : now));
  }, [keys]);
  const arrived = (id: string) => !!known && !known.has(id);

  return (
    <>
      <MotionPopover
        open={open}
        onClose={() => setOpen(false)}
        onOpen={() => setOpen(true)}
        className="max-h-[min(32rem,70dvh)] w-80 overflow-y-auto"
        trigger={
          <span className="relative inline-flex">
            <IconButton label="Process" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((now) => !now)}>
              <ReviewIcon />
            </IconButton>
            <UnreadBadge count={needsYou} className="pointer-events-none absolute -right-1 -top-1" />
          </span>
        }
      >
        <div role="menu" className="flex flex-col">
          {trail === null ? (
            wasOpen ? <p className="px-2.5 py-1.5 text-12 text-foreground-muted">Loading</p> : null
          ) : (
            <ol className="relative flex flex-col before:absolute before:bottom-4 before:left-[1.125rem] before:top-4 before:w-px before:bg-border">
              {trail.map((item) => {
                const key = item.kind === "step" ? item.step.id : item.kind === "review" ? item.review.id : item.request.id;
                if (item.kind === "step") {
                  const done = !!item.step.closedAt;
                  return (
                    <li key={`step:${key}`} className={`flex items-start gap-1 pr-1 ${arrived(`step:${key}`) ? "trail-in" : ""}`}>
                      <div className="flex min-w-0 flex-1 gap-2.5 px-2.5 py-2">
                        <Dot done={done} />
                        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-14 font-medium text-foreground">{item.step.name}</span>
                          <span className="text-12 text-foreground-subtle">
                            {item.step.by} · <Stamp iso={item.step.at} relative />
                            {done ? " · Done" : ""}
                          </span>
                        </div>
                      </div>
                      <IconButton variant="ghost" size="sm" label={done ? "Reopen" : "Mark done"} tooltipAlign="end" className="mt-1.5" onClick={async () => (await setStepClosed(prototype.slug, item.step.id, !done), void loadSteps())}>
                        {done ? <UndoIcon className="size-3.5" /> : <CheckIcon className="size-3.5" />}
                      </IconButton>
                    </li>
                  );
                }
                const people =
                  item.kind === "review"
                    ? item.review.reviewers.map((person) => ({ name: person.name, state: person }))
                    : item.request.writers.map((writer) => ({ name: writer.name, state: { name: writer.name, openedAt: writer.openedAt, doneAt: writer.submittedAt } }));
                const done = item.kind === "review" ? item.review.reviewers.filter((one) => one.doneAt).length : item.request.writers.filter((one) => one.stage === "submitted").length;
                const at = item.kind === "review" ? item.review.version : item.request.version;
                const due = item.kind === "review" ? item.review.due : undefined;
                const overdue = !!due && pastDue(due, item.kind === "review" ? item.review.dueBy : undefined) && done < people.length;
                const closed = item.kind === "review" ? !!item.review.closedAt : !!item.request.closedAt;
                // The same test as the count on the icon.
                const attention = !closed && (item.kind === "copy" ? !!item.request.waiting : item.review.reviewers.some((one) => one.doneAt));
                // One word for where the step is: the furthest-behind person decides it, and a closed one says so.
                const opened = people.some((person) => person.state.openedAt || person.state.doneAt);
                const status: { label: string; tone: "match" | "near" | "quiet" | "exception" } = closed
                  ? { label: "Closed", tone: "quiet" }
                  : overdue
                    ? { label: "Overdue", tone: "exception" }
                    : item.kind === "copy" && item.request.waiting
                      ? { label: "To review", tone: "near" }
                      : done === people.length
                        ? { label: item.kind === "copy" ? "Reviewed" : "Submitted", tone: "match" }
                        : opened
                          ? { label: "Opened", tone: "near" }
                          : { label: "Sent", tone: "quiet" };
                return (
                  <li key={`${item.kind}:${key}`} className={arrived(`${item.kind}:${key}`) ? "trail-in" : undefined}>
                    {/* The step first, then who is in it and where each has got to, then the quiet line: who asked, when, and which version. */}
                    <button
                      type="button"
                      role="menuitem"
                      aria-haspopup="dialog"
                      onClick={() => (item.kind === "copy" && done ? (setOpen(false), setReading({ version: item.request.version, languages: item.request.languages ?? [] })) : see(item.kind))}
                      className="flex w-full gap-2.5 rounded-[var(--r-control)] px-2.5 py-2 text-left hover:bg-menu-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
                    >
                      <Dot done={closed} attention={attention} />
                      <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                        <span className="flex items-baseline justify-between gap-3">
                          <span className="text-14 font-medium text-foreground">{item.kind === "review" ? "Review" : item.request.languages?.length ? "Translations" : "Copy"}</span>
                          <Chip tone={status.tone}>{status.label}</Chip>
                        </span>
                        <span className="flex flex-col gap-1">
                          {people.map((person) => (
                            <span key={person.name} className="flex items-center justify-between gap-3">
                              <span className="flex min-w-0 items-center gap-2 text-14 text-foreground">
                                <UserAvatar name={person.name} className="size-6" />
                                <span className="truncate">{person.name}</span>
                              </span>
                              {people.length > 1 ? <ReviewState person={person.state} /> : null}
                            </span>
                          ))}
                        </span>
                        <span className="text-12 text-foreground-subtle">
                          {item.kind === "review" ? item.review.by : item.request.by} · <Stamp iso={item.at} relative /> · {at}{item.kind === "copy" && item.request.languages?.length ? ` · ${item.request.languages.map(languageName).join(", ")}` : ""}{due ? ` · ${dueLabel(due, item.kind === "review" ? item.review.dueBy : undefined)}` : ""}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>
          )}
          {problem ? <p role="alert" className="px-2.5 py-1.5 text-12 text-destructive">{problem}</p> : null}
          <div role="separator" className="my-1 h-px bg-border" />
          {adding ? (
            ADD.map((option) => (
              <button key={option.id} type="button" role="menuitem" onClick={() => pick(option.id)} className={rowClass}>
                <option.icon />
                {option.label}
              </button>
            ))
          ) : (
            <button type="button" role="menuitem" onClick={() => setAdding(true)} className={`${rowClass} font-medium`}>
              <PlusIcon />
              Add step
            </button>
          )}
        </div>
      </MotionPopover>

      {/* Drawn on the body: inside the bar they would sit in the frame's own stacking, under its resize handle. */}
      {dialog === "review" ? createPortal(<RequestReviewDialog prototype={prototype} version={version} onDone={() => setRequestsOpen("review")} onClose={() => setDialog(null)} />, document.body) : null}
      {translating ? createPortal(<SendCopyDialog slug={prototype.slug} name={prototype.name} translations onDone={() => setRequestsOpen("copy")} onClose={() => setTranslating(false)} />, document.body) : null}
      {dialog === "copy" ? createPortal(<SendCopyDialog slug={prototype.slug} name={prototype.name} onDone={() => setRequestsOpen("copy")} onClose={() => setDialog(null)} />, document.body) : null}
      {storyblok ? createPortal(<StoryblokDialog slug={prototype.slug} onClose={() => setStoryblok(false)} />, document.body) : null}
      {reading ? createPortal(<CopyReviewModal slug={prototype.slug} version={reading.version} languages={reading.languages} onClose={() => setReading(null)} />, document.body) : null}
      {requestsOpen ? createPortal(<RequestsModal slug={prototype.slug} start={requestsOpen} onAsk={(kind) => (setRequestsOpen(null), setDialog(kind))} onClose={() => setRequestsOpen(null)} />, document.body) : null}
    </>
  );
}

/** A step's mark on the trail: filled when it is finished, a ring while it is open, and the red of the count on the icon when something in it is waiting for you. */
function Dot({ done, attention = false }: { done: boolean; attention?: boolean }) {
  return <span aria-hidden className={`mt-1.5 size-2 shrink-0 rounded-full ${attention ? "bg-destructive" : done ? "bg-border-strong" : "border-2 border-[var(--content)]"}`} />;
}
