"use client";

import { useEffect, useMemo, useState } from "react";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/dialog-form";
import { Stamp } from "@/components/ui/stamp";
import { chooseStoryblokLines, planStoryblokPush, pullStoryblok, readStoryblokLink, sendStoryblokDraft } from "@/lib/registry/actions";
import type { PushPlan, StoryblokReview } from "@/lib/registry/storyblok";

import { ComponentPeek } from "./component-peek";
import { LinePicker, type PickerSections } from "./line-picker";
import { StoryblokFieldsDialog } from "./storyblok-fields-dialog";

type StepId = "story" | "lines" | "components" | "fields" | "send";

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

/**
 * A prototype's link to a Storyblok story, in steps: the story, which lines to send, whether each component has a place in the story (with the words
 * there beside the words here), the fields still to decide, and the sending. Only what has a field in the story can be sent, and it is saved there as a
 * draft: nothing is ever published from here.
 */
export function StoryblokDialog({ slug, onClose }: { slug: string; onClose: () => void }) {
  const [linked, setLinked] = useState<{ name: string; fullSlug: string; pulledAt: string } | null | undefined>(undefined);
  const [address, setAddress] = useState("");
  const [review, setReview] = useState<StoryblokReview | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [step, setStep] = useState<StepId>("story");
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [fields, setFields] = useState(false);
  const [openBlocks, setOpenBlocks] = useState<ReadonlySet<string>>(new Set());
  const [shown, setShown] = useState<ReadonlySet<string>>(new Set());
  // The sending: what it would change (null while that is worked out), whether it is under way, and how it ended.
  const [plan, setPlan] = useState<PushPlan | null>(null);
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState<{ saved: number; left: number } | null>(null);

  const read = async (next?: string) => {
    setBusy(true);
    setProblem(null);
    const result = await pullStoryblok(slug, next);
    setBusy(false);
    if (!result.ok) return setProblem(result.error);
    const value = result.value;
    setReview(value);
    setLinked(value.story);
    setAddress("");
    setChosen(new Set(value.chosen ?? value.copy.flatMap((section) => section.entries.filter((entry) => entry.mapped).map((entry) => entry.key))));
    setStep("lines");
  };

  // A story already linked is read as the dialog opens, so it opens on the first thing to do.
  useEffect(() => {
    let cancelled = false;
    void readStoryblokLink(slug).then((result) => {
      if (cancelled) return;
      const link = result.ok ? result.value : null;
      setLinked(link);
      if (link) void read();
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug]);

  const pickerSections = useMemo<PickerSections | null>(() => review && review.copy.map((section) => ({ name: section.name || "Without a section", blurb: "", entries: section.entries.map((entry, index) => ({ key: entry.key, what: "", value: entry.value, index })) })), [review]);
  const unavailable = useMemo(() => new Set(review?.copy.flatMap((section) => section.entries.filter((entry) => !entry.mapped).map((entry) => entry.key)) ?? []), [review]);

  const total = review?.copy.reduce((sum, section) => sum + section.entries.length, 0) ?? 0;

  const goOn = async (to: StepId) => {
    setBusy(true);
    setProblem(null);
    const result = await chooseStoryblokLines(slug, [...chosen]);
    setBusy(false);
    if (!result.ok) return setProblem(result.error);
    setStep(to);
  };

  // Arriving at the last step reads the story again and works out what would change: it is never what the dialog saw earlier.
  useEffect(() => {
    if (step !== "send") return;
    let cancelled = false;
    void planStoryblokPush(slug).then((result) => {
      if (cancelled) return;
      if (result.ok) setPlan(result.value);
      else setProblem(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, [step, slug]);

  // What the last step showed is cleared as it is entered, so it never shows what an earlier visit found.
  const go = (to: StepId) => {
    if (to === "send") {
      setPlan(null);
      setSent(null);
      setProblem(null);
    }
    setStep(to);
  };

  const send = async () => {
    setSending(true);
    setProblem(null);
    const result = await sendStoryblokDraft(slug);
    setSending(false);
    if (!result.ok) return setProblem(result.error);
    setSent(result.value);
  };

  const flip = (set: ReadonlySet<string>, id: string, change: (next: Set<string>) => void) => {
    const next = new Set(set);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    change(next);
  };

  // The fields take the dialog's place and give it back, so there is never a dialog on a dialog.
  if (fields) return <StoryblokFieldsDialog onClose={() => setFields(false)} />;

  const toCheck = review?.schema.toCheck ?? 0;
  const needsFields = Boolean(review && (toCheck || review.schema.changes.length));
  const order: StepId[] = review ? ["story", "lines", "components", ...(needsFields ? (["fields"] as const) : []), "send"] : ["story"];
  const changing = review?.blocks.flatMap((block) => block.rows.filter((row) => row.changed && chosen.has(row.key))).length ?? 0;
  const apart = review?.pairing?.needs.filter((need) => need.kind === "new-component" || need.kind === "no-block") ?? [];
  const notes = review?.pairing?.needs.filter((need) => need.kind !== "new-component" && need.kind !== "no-block") ?? [];

  const story = (
    <ModalStep
      title="Which story?"
      subtitle={linked ? `${linked.name} · ${linked.fullSlug}` : undefined}
      problem={problem}
      onSubmit={(event) => {
        event.preventDefault();
        void read(address.trim() || undefined);
      }}
      footer={
        <>
          <Button onClick={onClose}>Close</Button>
          {review && !address.trim() ? <Button onClick={() => setStep("lines")}>Continue</Button> : null}
          <Button type="submit" variant="primary" className="min-w-40" loading={busy} disabled={!address.trim() && !linked}>
            {busy ? "Reading" : address.trim() ? (linked ? "Switch story" : "Read story") : "Read again"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2">
        <input value={address} onChange={(event) => setAddress(event.target.value)} placeholder={linked ? "Another story's address" : "Paste the story's address"} aria-label="Story address" className={fieldClass} />
        {linked ? (
          <p className="text-12 text-foreground-subtle">
            Read <Stamp iso={linked.pulledAt} relative />
            {review ? ` · matched against ${review.version}` : ""}
          </p>
        ) : null}
      </div>
    </ModalStep>
  );

  const lines = review && (
    <ModalStep
      title="Which lines go to Storyblok?"
      subtitle={review.story.name}
      problem={problem}
      footer={
        <>
          <Button onClick={() => setStep("story")} disabled={busy}>
            Back
          </Button>
          <Button variant="primary" className="min-w-40" loading={busy} disabled={!chosen.size} onClick={() => void goOn("components")}>
            Continue
          </Button>
        </>
      }
    >
      {unavailable.size === total ? (
        <p role="status" className="text-14 text-foreground">
          None of this prototype&apos;s lines are named after a field in the story, so none can be sent. Its copy needs the story&apos;s names, which a template seeded from the story already has.
        </p>
      ) : (
        <p className="text-12 text-foreground-subtle">
          {plural(total - unavailable.size, "line")} of {total} can be sent. The rest have no field in the story.
        </p>
      )}
      <LinePicker sections={pickerSections} chosen={chosen} onChange={setChosen} seen={null} problem={null} unavailable={unavailable} heading="Lines to send" />
    </ModalStep>
  );

  const components = review && (
    <ModalStep
      title="Does each component have a place?"
      subtitle={`${plural(changing, "line")} would change in Storyblok`}
      problem={problem}
      footer={
        <>
          <Button onClick={() => setStep("lines")}>Back</Button>
          <Button variant="primary" className="min-w-40" onClick={() => go(needsFields ? "fields" : "send")}>
            Continue
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-6">
        {apart.length ? (
          <section className="flex flex-col gap-3">
            <h3 className="text-eyebrow">Nowhere to go, so not sent</h3>
            {apart.map((need) => (
              <div key={`${need.kind}:${need.tag}`} className="flex flex-col gap-2">
                <p className="text-14 text-foreground">
                  {need.tag} <span className="text-foreground-subtle">· {need.note}</span>
                </p>
                <ComponentPeek tag={need.tag} />
              </div>
            ))}
          </section>
        ) : null}

        {notes.length ? (
          <ul className="flex flex-col gap-1">
            {notes.map((need) => (
              <li key={`${need.kind}:${need.component}:${need.note}`} className="text-12 text-foreground-muted">
                {need.note}
              </li>
            ))}
          </ul>
        ) : null}

        <section className="flex flex-col">
          <h3 className="text-eyebrow pb-2">In Storyblok</h3>
          {review.blocks.length ? (
            review.blocks.map((block) => {
              const sending = block.rows.filter((row) => chosen.has(row.key));
              const will = sending.filter((row) => row.changed).length;
              const expanded = openBlocks.has(block.uid);
              return (
                <div key={block.uid} className="border-t border-border last:border-b">
                  <button type="button" aria-expanded={expanded} onClick={() => flip(openBlocks, block.uid, setOpenBlocks)} className="flex w-full items-baseline justify-between gap-3 py-3 text-left">
                    <span className="min-w-0 truncate text-14 text-foreground">{block.label}</span>
                    <span className="shrink-0 text-12 text-foreground-subtle">{will ? plural(will, "line") + " change" : "No change"}</span>
                  </button>
                  {expanded ? (
                    <div className="flex flex-col gap-4 pb-4">
                      {block.tag ? (
                        shown.has(block.uid) ? (
                          <ComponentPeek tag={block.tag} />
                        ) : (
                          <Button className="self-start !h-8 !px-3" onClick={() => flip(shown, block.uid, setShown)}>
                            See the component
                          </Button>
                        )
                      ) : null}
                      <div className="grid grid-cols-2 gap-x-4 text-11 text-foreground-subtle">
                        <span>In Storyblok now</span>
                        <span>From your copy</span>
                      </div>
                      <ul className="flex flex-col gap-3">
                        {block.rows.map((row) => {
                          const live = chosen.has(row.key) && !row.rich && row.copy !== null;
                          return (
                            <li key={row.key} className={`flex flex-col gap-1 ${live ? "" : "opacity-60"}`}>
                              <span className="text-11 text-foreground-subtle">{row.label}</span>
                              <span className="grid grid-cols-2 gap-x-4 text-14">
                                <span className={row.changed && live ? "text-foreground-muted line-through" : "text-foreground-muted"}>{row.story || "Empty"}</span>
                                <span className="text-foreground">
                                  {row.rich ? <span className="text-foreground-subtle">Rich text, edited in Storyblok</span> : row.copy === null ? <span className="text-foreground-subtle">No line in your copy</span> : row.copy}
                                  {!row.rich && row.copy !== null && !chosen.has(row.key) ? <span className="block text-11 text-foreground-subtle">Not chosen</span> : null}
                                </span>
                              </span>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ) : null}
                </div>
              );
            })
          ) : (
            <p className="text-14 text-foreground-muted">No block of the story is on this page. Read another story.</p>
          )}
        </section>
      </div>
    </ModalStep>
  );

  const fieldsStep = review && (
    <ModalStep
      title="Which fields are copy?"
      subtitle={toCheck ? plural(toCheck, "field") + " to decide" : "The schema changed"}
      footer={
        <>
          <Button onClick={() => setStep("components")}>Back</Button>
          <Button variant="primary" className="min-w-40" onClick={() => go("send")}>
            Continue
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {review.schema.changes.length ? (
          <ul className="flex flex-col gap-1">
            {review.schema.changes.map((note) => (
              <li key={note} className="text-14 text-foreground-muted">
                {note}
              </li>
            ))}
          </ul>
        ) : null}
        <Button className="self-start" onClick={() => setFields(true)}>
          {toCheck ? `Decide ${plural(toCheck, "field")}` : "See the fields"}
        </Button>
      </div>
    </ModalStep>
  );

  const sendStep = review && (
    <ModalStep
      title={sent ? "Saved as a draft" : "Save these lines to Storyblok?"}
      subtitle={sent ? undefined : plan ? `${plural(plan.writes.length, "line")} would change in ${plan.story.name}` : "Reading the story again"}
      problem={problem}
      footer={
        sent ? (
          <>
            <Button onClick={() => setStep("components")}>Back</Button>
            {plan ? (
              <a href={`https://app.storyblok.com/#/me/spaces/${plan.story.spaceId}/stories/0/0/${plan.story.storyId}`} target="_blank" rel="noreferrer" className="contents">
                <Button>Open the story</Button>
              </a>
            ) : null}
            <Button variant="primary" className="min-w-40" onClick={onClose}>
              Done
            </Button>
          </>
        ) : (
          <>
            <Button onClick={() => setStep(needsFields ? "fields" : "components")} disabled={sending}>
              Back
            </Button>
            <Button variant="primary" className="min-w-40" loading={sending} disabled={!plan || !plan.writes.length} onClick={() => void send()}>
              {sending ? "Saving" : "Save as draft"}
            </Button>
          </>
        )
      }
    >
      {sent ? (
        <div className="flex flex-col gap-2">
          <p className="text-14 text-foreground">
            {plural(sent.saved, "line")} saved. Nothing is published, so the live page hasn&apos;t changed.
          </p>
          {sent.left ? <p className="text-14 text-foreground-muted">{plural(sent.left, "line")} left alone because somebody changed them in Storyblok first. Read the story again to see them.</p> : null}
        </div>
      ) : !plan ? (
        <p role="status" className="pulse-soft text-14 text-foreground-muted">
          Checking what is in the story now
        </p>
      ) : (
        <div className="flex flex-col gap-6">
          {plan.conflicts.length ? (
            <section className="flex flex-col gap-2">
              <h3 className="text-eyebrow">Changed in Storyblok since you read it, so left alone</h3>
              <ul className="flex flex-col gap-3">
                {plan.conflicts.map((line) => (
                  <li key={line.key} className="flex flex-col gap-0.5">
                    <span className="text-11 text-foreground-subtle">{line.label}</span>
                    <span className="text-14 text-foreground-muted">{line.was}</span>
                  </li>
                ))}
              </ul>
              <Button className="self-start !h-8 !px-3" onClick={() => void read()}>
                Read the story again
              </Button>
            </section>
          ) : null}
          {plan.writes.length ? (
            <section className="flex flex-col gap-3">
              <div className="grid grid-cols-2 gap-x-4 text-11 text-foreground-subtle">
                <span>In Storyblok now</span>
                <span>Will become</span>
              </div>
              <ul className="flex flex-col gap-3">
                {plan.writes.map((line) => (
                  <li key={line.key} className="flex flex-col gap-1">
                    <span className="text-11 text-foreground-subtle">{line.label}</span>
                    <span className="grid grid-cols-2 gap-x-4 text-14">
                      <span className="text-foreground-muted line-through">{line.was}</span>
                      <span className="text-foreground">{line.now}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="text-12 text-foreground-subtle">Saved as a draft. Nothing is published.</p>
            </section>
          ) : (
            <p className="text-14 text-foreground-muted">
              {plan.same ? "The story already says what the chosen lines say." : "No chosen line has a field to go to."} Choose other lines, or change the copy and push a new version.
            </p>
          )}
        </div>
      )}
    </ModalStep>
  );

  const bodies: Record<StepId, React.ReactNode> = { story, lines, components, fields: fieldsStep, send: sendStep };
  return (
    <MotionStepModal open onClose={onClose} label="Storyblok" step={Math.max(0, order.indexOf(step))} tallSteps={order.map((_, index) => index)}>
      {order.map((id) => bodies[id])}
    </MotionStepModal>
  );
}
