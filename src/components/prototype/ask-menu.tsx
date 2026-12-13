"use client";

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import { createPortal } from "react-dom";

import { CodeIcon, DocumentIcon, EllipsisIcon, EyeIcon, GlobeIcon, ImportIcon, PlusIcon, ReviewIcon } from "@/components/shell/nav-icons";
import { MotionPopover } from "@/components/motion";
import { menuItem } from "@/components/ui/menu-item";
import { PrepareModal } from "@/components/prototype/prepare-modal";
import { UnreadBadge } from "@/components/shell/notifications-menu";
import { UserAvatar } from "@/components/shell/user-avatar";
import { Button, controlOn, IconButton } from "@/components/ui/button";
import { PanelClose } from "./panel-close";
import { Chip, type Tone } from "@/components/ui/chip";
import { DialogForm } from "@/components/ui/dialog-form";
import { Stamp } from "@/components/ui/stamp";
import { languageName } from "@/lib/languages";
import type { ProcessStep } from "@/lib/process";
import { addStep, deleteCopyRequest, deleteReview, deleteStep, listSteps, setCopyClosed, setReviewClosed, setStepClosed, updateHandoffStep } from "@/lib/registry/actions";
import { useUser } from "@/lib/use-user";
import type { Prototype } from "@/lib/registry/types";
import { dueLabel, pastDue } from "@/lib/reviews";

import { CopyReviewModal } from "./copy-review-modal";
import { RequestReviewDialog } from "./request-review-dialog";
import { keep, kept } from "@/lib/kept";
import { StepModal, type StepTarget } from "./step-modal";
import { useCopyLink } from "./request-link-button";
import { stepColour, TimelineRail } from "./step-timeline";

type RequestKind = "review" | "copy";
type StepKind = "review" | "copy" | "step";
const PushDialog = dynamic(() => import("./push-dialog").then((m) => m.PushDialog), { ssr: false });
import { useReviews } from "./review-list";
import { SendCopyDialog } from "./send-copy-dialog";
import { StoryblokDialog } from "./storyblok-dialog";
import { useCopyRequests } from "./use-copy-requests";
import { ReviewState } from "./review-state";
import { useReviewChoices } from "./use-review-choices";

/** The steps read last, by prototype: shown at once when the menu is opened again, then brought up to date. */
const lastSteps = new Map<string, ProcessStep[]>();

/** The kinds of step that can be added, and what each starts. The icon's colour says which kind of work it belongs to: copy (amber, as Content mode is), review (blue, as Design is), dev (green, as Dev is). */
const ADD = [
  { id: "copy", label: "Copy", icon: DocumentIcon, tone: "text-[var(--content)]" },
  { id: "translations", label: "Translations", icon: GlobeIcon, tone: "text-[var(--content)]" },
  { id: "review", label: "Review", icon: EyeIcon, tone: "text-[var(--selection)]" },
  { id: "storyblok", label: "Storyblok", icon: ImportIcon, tone: "text-[var(--content)]" },
  { id: "handoff", label: "Handoff to dev", icon: CodeIcon, tone: "text-[var(--dev)]" },
] as const;

type Review = NonNullable<ReturnType<typeof useReviews>["reviews"]>[number];
type CopyRequest = NonNullable<ReturnType<typeof useCopyRequests>["requests"]>[number];
type TrailItem = { kind: "review"; at: string; review: Review } | { kind: "copy"; at: string; request: CopyRequest } | { kind: "step"; at: string; step: ProcessStep };

type Flow = {
  prototype: Prototype;
  /** Whether the version is the one running on this machine. */
  live: boolean;
  needsYou: number;
  trail: TrailItem[] | null;
  arrived: (id: string) => boolean;
  see: (kind: "review" | "copy" | "step", id: string) => void;
  /** What a step's menu does: change what was said, put it away or take it back, copy a person's link, take it out (after asking). */
  manage: {
    edit: (kind: StepKind, id: string) => void;
    setClosed: (kind: StepKind, id: string, closed: boolean) => Promise<void>;
    copyLink: (kind: "review" | "copy", id: string, name: string) => Promise<boolean>;
    remove: (kind: StepKind, id: string, title: string) => void;
  };
  pick: (id: (typeof ADD)[number]["id"]) => void;
  adding: boolean;
  setAdding: (adding: boolean) => void;
  problem: string | null;
  loadSteps: () => Promise<void>;
};
const Flow = createContext<Flow | null>(null);
function useFlow() {
  const flow = useContext(Flow);
  if (!flow) throw new Error("The workflow is read inside a WorkflowProvider");
  return flow;
}

/**
 * The prototype's process: the steps its team has taken it through, oldest first, each with who was involved and where they got to. A step is added with the
 * plus at the foot: copy and review start their request (and are listed from it), a handoff or a step named here is a mark in the trail that is finished by hand. Nothing is
 * taken out; a finished step stays. This holds what the button beside Share and the frame's side panel both read, and the dialogs a step opens; `open` is whether the panel is up,
 * so the steps are read again each time it is.
 */
export function WorkflowProvider({ prototype, version, open, children }: { prototype: Prototype; version: string; open: boolean; children: ReactNode }) {
  const { name: me } = useUser();
  const [dialog, setDialog] = useState<RequestKind | null>(null);
  // The one step a tap on the trail opened, by what it is and its id.
  const [focused, setFocused] = useState<{ kind: StepKind; id: string; editing?: boolean } | null>(null);
  // A step asked to be taken out, awaiting the answer.
  const [deleting, setDeleting] = useState<{ kind: StepKind; id: string; title: string } | null>(null);
  // A copy request with words handed in opens on those words, to read.
  const [reading, setReading] = useState<{ version: string; languages: string[] } | null>(null);
  const [storyblok, setStoryblok] = useState(false);
  // Handoff to dev: the components of the version running here worked out and kept for the next push to take along, then the step marked in the trail once the designer confirms.
  const [preparing, setPreparing] = useState(false);
  // A handoff already made, being updated: the step it is noted on.
  const [updating, setUpdating] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [translating, setTranslating] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  // A step that needs a pushed version was picked before there was one: the dialog says so, and its button goes on to the push.
  const [needsPush, setNeedsPush] = useState(false);
  const [pushing, setPushing] = useState(false);
  // Read from the start, not only when the menu is open: the count on the icon says whether something has come back.
  const { reviews, reload: reloadReviews } = useReviews(prototype.slug);
  const { requests: copies, reload: reloadCopies } = useCopyRequests(prototype.slug);
  const needsYou = (copies?.filter((request) => !request.closedAt && request.waiting).length ?? 0) + (reviews?.filter((review) => !review.closedAt && review.reviewers.some((one) => one.doneAt)).length ?? 0);
  // A notification's Review (`?review-copy=v0.2`): once the copy requests are read, the words handed in on that version open to be read, as Review X lines
  // does here. The instruction is taken out of the address so a reload doesn't open it again.
  const [askedToRead, setAskedToRead] = useState<string | null>(null);
  useEffect(() => {
    const url = new URL(window.location.href);
    const asked = url.searchParams.get("review-copy");
    if (!asked) return;
    url.searchParams.delete("review-copy");
    window.history.replaceState(window.history.state, "", url);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the address once the page is there
    setAskedToRead(asked);
  }, []);
  useEffect(() => {
    if (!askedToRead || !copies) return;
    const onVersion = copies.filter((request) => request.version === askedToRead);
    const request = onVersion.find((one) => !one.closedAt && one.waiting) ?? onVersion[0];
    // eslint-disable-next-line react-hooks/set-state-in-effect -- once the requests it waited for have been read
    setAskedToRead(null);
    setReading({ version: askedToRead, languages: request?.languages ?? [] });
  }, [askedToRead, copies]);
  const [steps, setSteps] = useState<ProcessStep[] | null>(() => lastSteps.get(prototype.slug) ?? null);
  const loadSteps = useCallback(async () => {
    const result = await listSteps(prototype.slug);
    if (!result.ok) return;
    lastSteps.set(prototype.slug, result.value);
    keep(`studio.steps:${prototype.slug}`, result.value);
    setSteps(result.value);
  }, [prototype.slug]);
  // What this browser saw last time is there at once (read after the first draw, so the page and the browser agree).
  useEffect(() => {
    const before = kept<ProcessStep[]>(`studio.steps:${prototype.slug}`);
    // eslint-disable-next-line react-hooks/set-state-in-effect -- read from the browser's own storage
    if (before) setSteps((now) => now ?? before);
  }, [prototype.slug]);
  // Read once the page is up, and again each time the menu is opened, so what is shown is checked without waiting for it.
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the look at the store
    void loadSteps();
  }, [open, loadSteps]);
  // What the version offers to look at is read now, so the request dialog opens straight onto the right step instead of working it out in front of you.
  const pushed = prototype.versions.filter((one) => !one.live && !one.blank);
  useReviewChoices((pushed.find((one) => one.version === version) ?? pushed[0])?.url, prototype.name);

  const see = (kind: "review" | "copy" | "step", id: string) => setFocused({ kind, id });
  const add = async (kind: "handoff", name: string) => {
    setProblem(null);
    const result = await addStep(prototype.slug, kind, name, me ?? undefined);
    if (!result.ok) return setProblem(result.error);
    setAdding(false);
    await loadSteps();
  };
  const copyLink = useCopyLink(prototype.slug);
  const reloadAll = () => Promise.all([reloadReviews(), reloadCopies(), loadSteps()]);
  const manage: Flow["manage"] = {
    edit: (kind, id) => setFocused({ kind, id, editing: true }),
    setClosed: async (kind, id, closed) => {
      setProblem(null);
      const result = await (kind === "review" ? setReviewClosed(prototype.slug, id, closed) : kind === "copy" ? setCopyClosed(prototype.slug, id, closed) : setStepClosed(prototype.slug, id, closed));
      if (!result.ok) setProblem(result.error);
      await reloadAll();
    },
    copyLink,
    remove: (kind, id, title) => setDeleting({ kind, id, title }),
  };
  const pick = (id: (typeof ADD)[number]["id"]) => {
    // It works on the files here, so nothing has to be pushed first.
    if (id === "handoff") return setPreparing(true);
    if (!pushed.some((one) => one.url)) return setNeedsPush(true);
    if (id === "copy" || id === "review") return setDialog(id);
    if (id === "storyblok") return setStoryblok(true);
    if (id === "translations") return setTranslating(true);
    void add("handoff", "Handoff to dev");
  };

  // What the modal is about, read from the lists each time so a change shows in it as soon as it has been made.
  const focusedTarget: StepTarget | null = !focused
    ? null
    : focused.kind === "review"
      ? (reviews?.find((one) => one.id === focused.id) ? { kind: "review", review: reviews.find((one) => one.id === focused.id)! } : null)
      : focused.kind === "copy"
        ? (copies?.find((one) => one.id === focused.id) ? { kind: "copy", request: copies.find((one) => one.id === focused.id)! } : null)
        : (steps?.find((one) => one.id === focused.id) ? { kind: "step", step: steps.find((one) => one.id === focused.id)! } : null);

  // Every kind of step in one trail, oldest first.
  const trail: TrailItem[] | null =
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

  const value: Flow = { prototype, live: version === "", needsYou, trail, arrived, see, manage, pick, adding, setAdding, problem, loadSteps };
  return (
    <Flow.Provider value={value}>
      {children}
      {/* Drawn on the body: inside the bar they would sit in the frame's own stacking, under its resize handle. */}
      {needsPush ? createPortal(<DialogForm title="Push first" description={`${prototype.name} isn't in the studio yet. Push a version, then add this step.`} submitLabel="Push" onSubmit={() => setPushing(true)} onClose={() => setNeedsPush(false)} />, document.body) : null}
      {pushing ? createPortal(<PushDialog slug={prototype.slug} onClose={() => setPushing(false)} />, document.body) : null}
      {dialog === "review" ? createPortal(<RequestReviewDialog prototype={prototype} version={version} onDone={() => undefined} onClose={() => setDialog(null)} />, document.body) : null}
      {translating ? createPortal(<SendCopyDialog slug={prototype.slug} name={prototype.name} translations onDone={() => undefined} onClose={() => setTranslating(false)} />, document.body) : null}
      {dialog === "copy" ? createPortal(<SendCopyDialog slug={prototype.slug} name={prototype.name} onDone={() => undefined} onClose={() => setDialog(null)} />, document.body) : null}
      {preparing || updating ? createPortal(
        <PrepareModal
          slug={prototype.slug}
          version={version === "" ? null : version}
          base={prototype.versions.find((one) => one.live)?.liveUrl}
          update={!!updating}
          onConfirm={async (variants) => {
            await fetch(`/api/components?slug=${encodeURIComponent(prototype.slug)}&save&by=${encodeURIComponent(me ?? "")}${variants.length ? `&only=${encodeURIComponent(variants.join(","))}` : ""}`, { method: "POST" });
            if (updating) {
              await updateHandoffStep(prototype.slug, updating, me ?? undefined);
              await loadSteps();
            } else await add("handoff", "Handoff to dev");
            setPreparing(false);
            setUpdating(null);
          }}
          onClose={() => (setPreparing(false), setUpdating(null))}
        />,
        document.body,
      ) : null}
      {storyblok ? createPortal(<StoryblokDialog slug={prototype.slug} onClose={() => setStoryblok(false)} />, document.body) : null}
      {reading ? createPortal(<CopyReviewModal slug={prototype.slug} version={reading.version} languages={reading.languages} onClose={() => setReading(null)} />, document.body) : null}
      {deleting
        ? createPortal(
            <DialogForm
              title={`Delete ${deleting.title.toLowerCase()}?`}
              description="It is taken out of the workflow for good, with what came back from it."
              submitLabel="Delete"
              busyLabel="Deleting"
              destructive
              onSubmit={async () => {
                const result = await (deleting.kind === "review" ? deleteReview(prototype.slug, deleting.id) : deleting.kind === "copy" ? deleteCopyRequest(prototype.slug, deleting.id) : deleteStep(prototype.slug, deleting.id));
                if (!result.ok) return result.error;
                await reloadAll();
              }}
              onClose={() => setDeleting(null)}
            />,
            document.body,
          )
        : null}
      {focusedTarget ? createPortal(<StepModal key={`${focusedTarget.kind}:${focused?.id}`} slug={prototype.slug} target={focusedTarget} startEditing={focused?.editing} onClose={() => setFocused(null)} onChanged={() => void Promise.all([reloadReviews(), reloadCopies(), loadSteps()])} onUpdate={focusedTarget.kind === "step" && focusedTarget.step.kind === "handoff" ? () => (setFocused(null), setUpdating(focusedTarget.step.id)) : undefined} onReadWords={focusedTarget.kind === "copy" ? () => (setFocused(null), setReading({ version: focusedTarget.request.version, languages: focusedTarget.request.languages ?? [] })) : undefined} />, document.body) : null}
    </Flow.Provider>
  );
}

/** The icon beside Share that opens the workflow panel; the count on it says whether something has come back. */
export function WorkflowButton({ open, onToggle }: { open: boolean; onToggle: () => void }) {
  const { needsYou } = useFlow();
  return (
    <span className="relative inline-flex">
      <IconButton label="Workflow" aria-haspopup="dialog" aria-expanded={open} className={open ? controlOn : undefined} onClick={onToggle}>
        <ReviewIcon />
      </IconButton>
      <UnreadBadge count={needsYou} className="pointer-events-none absolute -right-1 -top-1" />
    </span>
  );
}

/** What the frame's side panel holds for the workflow: the trail, and the way to add to it. */
export function WorkflowPanel() {
  const { trail, arrived, see, pick, adding, setAdding, problem } = useFlow();
  return (
    <div className="flex min-h-full flex-col gap-4 p-4 sm:px-8 sm:pb-6 sm:pt-10">
      <div className="flex items-center justify-between gap-3">
        <p className="text-16 font-medium text-foreground">Workflow</p>
        <PanelClose />
      </div>
        <div className="flex flex-col">
          {trail === null ? (
            <p className="py-1.5 text-12 text-foreground-muted">Loading</p>
          ) : (
            <ol className="flex flex-col">
              {trail.map((item) => {
                const key = item.kind === "step" ? item.step.id : item.kind === "review" ? item.review.id : item.request.id;
                if (item.kind === "step") {
                  const done = !!item.step.closedAt;
                  return (
                    <li key={`step:${key}`} className={`group/step flex gap-3 pb-3 last:pb-0 ${arrived(`step:${key}`) ? "trail-in" : ""}`}>
                      <TimelineRail colour={stepColour("step")} hollow={done} centre="1.375rem" />
                      <StepCard
                        onOpen={() => see("step", key)}
                        title={item.step.name}
                        chip={done ? <Chip tone="match">Done</Chip> : null}
                        menu={<StepMenu kind="step" id={key} title={item.step.name} closed={done} closeLabel="Mark done" people={[]} />}
                      >
                        <span className="text-12 text-foreground-subtle">
                          {item.step.by} · <Stamp iso={item.step.at} relative />
                        </span>
                      </StepCard>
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
                // One word for where the step is: the furthest-behind person decides it, and a closed one says so.
                const opened = people.some((person) => person.state.openedAt || person.state.doneAt);
                // Each state has a colour of its own: grey sent, blue opened, amber for you to take, green in, red late, and closed is an outline.
                const status: { label: string; tone: Tone; hollow?: boolean } = closed
                  ? { label: "Closed", tone: "quiet", hollow: true }
                  : overdue
                    ? { label: "Overdue", tone: "exception" }
                    : item.kind === "copy" && item.request.waiting
                      ? { label: "To review", tone: "near" }
                      : done === people.length
                        ? { label: item.kind === "copy" ? "Reviewed" : "Submitted", tone: "match" }
                        : opened
                          ? { label: "Opened", tone: "existing" }
                          : { label: "Sent", tone: "quiet" };
                const title = item.kind === "review" ? "Review" : item.request.languages?.length ? "Translations" : "Copy";
                return (
                  <li key={`${item.kind}:${key}`} className={`group/step flex gap-3 pb-3 last:pb-0 ${arrived(`${item.kind}:${key}`) ? "trail-in" : ""}`}>
                    <TimelineRail colour={stepColour(item.kind)} hollow={closed} centre="1.375rem" />
                    {/* The step first, then who is in it and where each has got to, then the quiet line: who asked, when, and which version. */}
                    <StepCard
                      onOpen={() => see(item.kind, key)}
                      title={title}
                      chip={<Chip tone={status.tone} hollow={status.hollow}>{status.label}</Chip>}
                      menu={<StepMenu kind={item.kind} id={key} title={title} closed={closed} closeLabel="Close" people={people.map((person) => person.name)} />}
                    >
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
                    </StepCard>
                  </li>
                );
              })}
            </ol>
          )}
          {problem ? <p role="alert" className="py-1.5 text-12 text-destructive">{problem}</p> : null}
          {adding ? (
            // Under the cards, in line with them.
            <div className="ml-5 mt-3 flex flex-col gap-2">
              {ADD.map((option) => (
                <Button key={option.id} className="w-full !justify-start" icon={<span className={option.tone}><option.icon /></span>} onClick={() => pick(option.id)}>
                  {option.label}
                </Button>
              ))}
              <Button className="w-full" onClick={() => setAdding(false)}>
                Cancel
              </Button>
            </div>
          ) : (
            // In line with the cards.
            <Button icon={<PlusIcon />} className="ml-5 mt-3 w-fit" onClick={() => setAdding(true)}>
              Add step
            </Button>
          )}
        </div>
    </div>
  );
}

/** One step in the trail: a card of its own, which opens its timeline when tapped. Nothing on it acts but the menu at the far right of its heading. */
function StepCard({ onOpen, title, chip, menu, children }: { onOpen: () => void; title: string; chip: ReactNode; menu: ReactNode; children: ReactNode }) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-haspopup="dialog"
      onClick={onOpen}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
        event.preventDefault();
        onOpen();
      }}
      className="flex min-w-0 flex-1 cursor-pointer flex-col gap-3 rounded-[var(--r-lg)] border border-border bg-surface p-3 text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-[var(--control-hover)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)]"
    >
      <span className="flex items-center justify-between gap-3">
        <span className="min-w-0 truncate text-14 font-medium text-foreground">{title}</span>
        <span className="-my-1.5 -mr-1 flex shrink-0 items-center gap-1">
          {chip}
          {menu}
        </span>
      </span>
      {children}
    </div>
  );
}

/** What can be done to a step: see its timeline, change what was said, copy a person's link, put it away or take it back, take it out. */
function StepMenu({ kind, id, title, closed, closeLabel, people }: { kind: StepKind; id: string; title: string; closed: boolean; closeLabel: string; people: string[] }) {
  const { see, manage } = useFlow();
  const [open, setOpen] = useState(false);
  const then = (work: () => void) => () => {
    setOpen(false);
    work();
  };
  return (
    // The card behind it opens on a press, so a press here stays here.
    <span onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()}>
      <MotionPopover
        open={open}
        onClose={() => setOpen(false)}
        className="w-56"
        trigger={
          <IconButton variant="ghost" size="sm" label="Options" tooltipAlign="end" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((now) => !now)}>
            <EllipsisIcon className="size-3.5" />
          </IconButton>
        }
      >
        <div role="menu" className="flex flex-col">
          <button type="button" role="menuitem" className={`${menuItem} text-foreground`} onClick={then(() => see(kind, id))}>
            See timeline
          </button>
          <button type="button" role="menuitem" className={`${menuItem} text-foreground`} onClick={then(() => manage.edit(kind, id))}>
            {kind === "step" ? "Rename" : "Edit"}
          </button>
          {kind !== "step"
            ? people.map((name) => (
                <button key={name} type="button" role="menuitem" className={`${menuItem} text-foreground`} onClick={then(() => void manage.copyLink(kind, id, name))}>
                  <span className="truncate">{people.length > 1 ? `Copy ${name}'s link` : "Copy link"}</span>
                </button>
              ))
            : null}
          <button type="button" role="menuitem" className={`${menuItem} text-foreground`} onClick={then(() => void manage.setClosed(kind, id, !closed))}>
            {closed ? "Reopen" : closeLabel}
          </button>
          <div role="separator" className="-mx-1.5 my-1.5 h-px bg-border" />
          <button type="button" role="menuitem" className={`${menuItem} text-destructive`} onClick={then(() => manage.remove(kind, id, title))}>
            Delete
          </button>
        </div>
      </MotionPopover>
    </span>
  );
}

