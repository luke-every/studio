"use client";

import { useState, type ReactNode } from "react";

import { MotionModal } from "@/components/motion";
import { CloseIcon } from "@/components/shell/nav-icons";
import { UserAvatar } from "@/components/shell/user-avatar";
import { Button, IconButton } from "@/components/ui/button";
import { Chip, type Tone } from "@/components/ui/chip";
import { fieldClass } from "@/components/ui/dialog-form";
import { Stamp } from "@/components/ui/stamp";
import type { CopyRequestView } from "@/lib/copy-requests";
import { languageName } from "@/lib/languages";
import { deleteCopyRequest, deleteReview, deleteStep, editCopyRequest, editReview, renameStep, setCopyClosed, setReviewClosed, setStepClosed } from "@/lib/registry/actions";
import type { ProcessStep } from "@/lib/process";
import { dueLabel, pastDue, type Review } from "@/lib/reviews";

import { RequestLinkButton } from "./request-link-button";
import { ReviewState } from "./review-state";

/** The one step a modal is about: a review, a copy request, or a step named by hand. */
export type StepTarget = { kind: "review"; review: Review } | { kind: "copy"; request: CopyRequestView } | { kind: "step"; step: ProcessStep };

/** One point on the timeline: led by the stage it is (Sent, Opened, Submitted, Accepted, Closed), then who and what. `at` is empty where the time isn't known. */
type Event = { at: string; lead: string; detail?: string; done?: boolean };

/**
 * A single step of a prototype's process, on its own: where it stands, who it is with, what happened and when, and the ways to change it: edit what was
 * said, put it away or take it back, or take it out. Taking it out can't be undone, so it asks once more.
 */
export function StepModal({ slug, target, onClose, onChanged, onReadWords, onUpdate }: { slug: string; target: StepTarget; onClose: () => void; onChanged: () => void; onReadWords?: () => void; /** A handoff: goes through what changed since it was made. */ onUpdate?: () => void }) {
  const [editing, setEditing] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  const details = describe(target);
  // The words in the form: what was said, a step's name, and the due day.
  const [text, setText] = useState(details.text);
  const [due, setDue] = useState(target.kind === "review" ? (target.review.due ?? "") : "");

  /** Runs one change; the modal stays on what it did unless it was taking the step out. */
  const run = async (work: () => Promise<{ ok: boolean; error?: string }>, after?: () => void) => {
    if (busy) return;
    setBusy(true);
    setProblem(null);
    const result = await work();
    setBusy(false);
    if (!result.ok) return setProblem(result.error ?? "That didn't save. Try again.");
    onChanged();
    after?.();
  };

  const save = () =>
    run(
      () => (target.kind === "review" ? editReview(slug, target.review.id, { message: text, due: due || undefined }) : target.kind === "copy" ? editCopyRequest(slug, target.request.id, text) : renameStep(slug, target.step.id, text)),
      () => setEditing(false),
    );
  const toggleClosed = () =>
    run(() => (target.kind === "review" ? setReviewClosed(slug, target.review.id, !details.closed) : target.kind === "copy" ? setCopyClosed(slug, target.request.id, !details.closed) : setStepClosed(slug, target.step.id, !details.closed)));
  const remove = () => run(() => (target.kind === "review" ? deleteReview(slug, target.review.id) : target.kind === "copy" ? deleteCopyRequest(slug, target.request.id) : deleteStep(slug, target.step.id)), onClose);

  return (
    <MotionModal open onClose={onClose} label={details.title} className="max-w-xl">
      <header className="flex items-center justify-between gap-3 border-b border-border px-6 py-4">
        <div className="flex min-w-0 flex-col gap-1">
          <h2 className="truncate text-16 font-medium text-foreground">{details.title}</h2>
          <p className="text-12 text-foreground-subtle">
            {details.by} · <Stamp iso={details.at} relative />
            {details.meta ? ` · ${details.meta}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Chip tone={details.status.tone} hollow={details.status.hollow}>{details.status.label}</Chip>
          <IconButton label="Close" variant="ghost" tooltipSide="below" onClick={onClose}>
            <CloseIcon className="size-4" />
          </IconButton>
        </div>
      </header>

      <div className="flex max-h-[min(34rem,65dvh)] flex-col gap-6 overflow-y-auto px-6 py-6">
        {editing ? (
          <div className="flex flex-col gap-3">
            <label className="flex flex-col gap-1.5 text-12 text-foreground-muted">
              {target.kind === "step" ? "Name" : "What you said"}
              {target.kind === "step" ? (
                <input value={text} onChange={(event) => setText(event.target.value)} maxLength={80} className={fieldClass} />
              ) : (
                <textarea value={text} onChange={(event) => setText(event.target.value)} rows={4} maxLength={2000} className={fieldClass} />
              )}
            </label>
            {target.kind === "review" ? (
              <label className="flex flex-col gap-1.5 text-12 text-foreground-muted">
                Due
                <input type="date" value={due} onChange={(event) => setDue(event.target.value)} className={fieldClass} />
              </label>
            ) : null}
            <div className="flex gap-2">
              <Button variant="primary" loading={busy} disabled={target.kind === "step" && !text.trim()} onClick={() => void save()}>
                Save
              </Button>
              <Button
                onClick={() => {
                  setText(details.text);
                  setDue(target.kind === "review" ? (target.review.due ?? "") : "");
                  setEditing(false);
                }}
              >
                Cancel
              </Button>
            </div>
          </div>
        ) : target.kind !== "step" && details.text ? (
          <p className="whitespace-pre-wrap text-14 text-foreground-muted">{details.text}</p>
        ) : null}

        {details.people.length ? (
          <Section title="With">
            <ul className="flex flex-col divide-y divide-border">
              {details.people.map((person) => (
                <li key={person.name} className="flex flex-col gap-2 py-3 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-3">
                    <span className="flex min-w-0 items-center gap-2.5">
                      <UserAvatar name={person.name} className="size-6" />
                      <span className="truncate text-14 font-medium text-foreground">{person.name}</span>
                    </span>
                    <span className="flex shrink-0 items-center gap-2 text-12 text-foreground-muted">
                      {person.state}
                      {target.kind !== "step" ? <RequestLinkButton kind={target.kind} slug={slug} id={target.kind === "review" ? target.review.id : target.request.id} name={person.name} /> : null}
                    </span>
                  </div>
                  {person.note ? <p className="whitespace-pre-wrap pl-[2.125rem] text-14 text-foreground-muted">{person.note}</p> : null}
                </li>
              ))}
            </ul>
          </Section>
        ) : null}

        <Section title="Timeline">
          <ol className="relative flex flex-col gap-4 before:absolute before:bottom-2 before:left-[0.1875rem] before:top-2 before:w-px before:bg-border">
            {details.events.map((event, index) => (
              <li key={`${event.lead}:${index}`} className="relative flex gap-3">
                <span aria-hidden className={`relative mt-1.5 size-2 shrink-0 rounded-full ${event.done ? "bg-border-strong" : "border-2 border-[var(--content)] bg-surface-elevated"}`} />
                <span className="flex min-w-0 flex-col">
                  <span className="flex items-baseline gap-2">
                    <span className={`text-14 font-medium ${event.done ? "text-foreground" : "text-foreground-muted"}`}>{event.lead}</span>
                    {event.detail ? <span className="truncate text-14 text-foreground-muted">{event.detail}</span> : null}
                  </span>
                  <span className="text-12 text-foreground-subtle">{event.at ? <Stamp iso={event.at} /> : null}</span>
                </span>
              </li>
            ))}
          </ol>
        </Section>

        {problem ? (
          <p role="alert" className="text-12 text-destructive">
            {problem}
          </p>
        ) : null}
      </div>

      <footer className="flex items-center justify-between gap-3 border-t border-border px-6 py-4">
        {confirming ? (
          <div className="flex items-center gap-2">
            <Button variant="destructive" loading={busy} onClick={() => void remove()}>
              {target.kind === "step" ? "Delete step" : "Delete for good"}
            </Button>
            <Button onClick={() => setConfirming(false)}>Keep</Button>
          </div>
        ) : (
          <Button onClick={() => setConfirming(true)}>Delete</Button>
        )}
        <div className="flex items-center gap-2">
          {!editing ? <Button onClick={() => setEditing(true)}>Edit</Button> : null}
          <Button loading={busy && !editing && !confirming} onClick={() => void toggleClosed()}>
            {details.closed ? "Reopen" : target.kind === "step" ? "Mark done" : "Close"}
          </Button>
          {target.kind === "step" && target.step.kind === "handoff" && onUpdate ? (
            <Button variant="primary" onClick={onUpdate}>
              Update changes
            </Button>
          ) : null}
          {target.kind === "copy" && target.request.waiting && onReadWords ? (
            <Button variant="primary" onClick={onReadWords}>
              Review {target.request.waiting} {target.request.waiting === 1 ? "line" : "lines"}
            </Button>
          ) : null}
        </div>
      </footer>
    </MotionModal>
  );
}

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h3 className="text-eyebrow">{title}</h3>
      {children}
    </section>
  );
}

/** What the modal says about a step: its title, who asked and when, where it stands, who it is with and what each did, and what happened in order. */
function describe(target: StepTarget) {
  const events: Event[] = [];
  const people: { name: string; state: ReactNode; note?: string }[] = [];
  let status: { label: string; tone: Tone; hollow?: boolean };

  if (target.kind === "step") {
    const step = target.step;
    events.push({ at: step.at, lead: "Added", detail: step.by, done: true });
    for (const update of step.updates ?? []) events.push({ at: update.at, lead: "Updated", detail: update.by, done: true });
    if (step.closedAt) events.push({ at: step.closedAt, lead: "Done", done: true });
    status = step.closedAt ? { label: "Done", tone: "match" } : { label: "Open", tone: "existing" };
    return { title: step.name, by: step.by, at: step.at, meta: "", text: step.name, closed: !!step.closedAt, status, people, events };
  }

  if (target.kind === "review") {
    const review = target.review;
    const done = review.reviewers.filter((one) => one.doneAt).length;
    const middle: Event[] = [];
    for (const person of review.reviewers) {
      if (person.openedAt) middle.push({ at: person.openedAt, lead: "Opened", detail: person.name, done: true });
      if (person.doneAt) middle.push({ at: person.doneAt, lead: "Submitted", detail: person.name, done: true });
      people.push({ name: person.name, state: <ReviewState person={person} />, note: person.response });
    }
    events.push({ at: review.at, lead: "Sent", detail: `${review.by} · to ${review.reviewers.map((one) => one.name).join(", ")}`, done: true }, ...middle.sort(byTime));
    if (review.closedAt) events.push({ at: review.closedAt, lead: "Closed", done: true });
    const overdue = !!review.due && pastDue(review.due, review.dueBy) && done < review.reviewers.length;
    if (review.due && !review.closedAt) events.push({ at: "", lead: "Due", detail: dueLabel(review.due, review.dueBy), done: false });
    status = review.closedAt ? { label: "Closed", tone: "quiet", hollow: true } : overdue ? { label: "Overdue", tone: "exception" } : done === review.reviewers.length ? { label: "Submitted", tone: "match" } : review.reviewers.some((one) => one.openedAt || one.doneAt) ? { label: "Opened", tone: "existing" } : { label: "Sent", tone: "quiet" };
    return { title: "Review", by: review.by, at: review.at, meta: review.version, text: review.message, closed: !!review.closedAt, status, people, events };
  }

  const request = target.request;
  const submitted = request.writers.filter((one) => one.stage === "submitted").length;
  const middle: Event[] = [];
  for (const writer of request.writers) {
    if (writer.openedAt) middle.push({ at: writer.openedAt, lead: "Opened", detail: writer.name, done: true });
    if (writer.submittedAt) middle.push({ at: writer.submittedAt, lead: "Submitted", detail: `${writer.name} · ${writer.lines} ${writer.lines === 1 ? "line" : "lines"}`, done: true });
    people.push({ name: writer.name, state: <ReviewState person={{ name: writer.name, openedAt: writer.openedAt, doneAt: writer.submittedAt }} /> });
  }
  events.push({ at: request.at, lead: "Sent", detail: `${request.by} · ${request.lineCount} ${request.lineCount === 1 ? "line" : "lines"} to ${request.writers.map((one) => one.name).join(", ")}`, done: true }, ...middle.sort(byTime));
  // The words handed in have all been taken into the prototype: when isn't kept, so it has no time.
  if (!request.waiting && submitted) events.push({ at: "", lead: "Accepted", detail: `${request.by} took the words in`, done: true });
  if (request.closedAt) events.push({ at: request.closedAt, lead: "Closed", done: true });
  status = request.closedAt ? { label: "Closed", tone: "quiet", hollow: true } : request.waiting ? { label: "To review", tone: "near" } : submitted === request.writers.length ? { label: "Reviewed", tone: "match" } : request.writers.some((one) => one.openedAt || one.submittedAt) ? { label: "Opened", tone: "existing" } : { label: "Sent", tone: "quiet" };
  const languages = request.languages?.length ? request.languages.map(languageName).join(", ") : "";
  return { title: languages ? "Translations" : "Copy", by: request.by, at: request.at, meta: [request.version, languages].filter(Boolean).join(" · "), text: request.message, closed: !!request.closedAt, status, people, events };
}

/** Oldest first; what hasn't happened yet (no time) is last. */
const byTime = (a: Event, b: Event) => (a.at && b.at ? a.at.localeCompare(b.at) : a.at ? -1 : b.at ? 1 : 0);
