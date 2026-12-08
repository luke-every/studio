"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";

import { LivePreview } from "@/components/home/live-preview";
import { ModalStep, MotionStepModal } from "@/components/motion";
import { PlusIcon } from "@/components/shell/nav-icons";
import { Button } from "@/components/ui/button";
import { CheckMark } from "@/components/ui/check-mark";
import { fieldClass } from "@/components/ui/dialog-form";
import { Toggle } from "@/components/ui/toggle";
import { requestReview } from "@/lib/registry/actions";
import { dueOptions, type DueBy } from "@/lib/reviews";
import type { Prototype } from "@/lib/registry/types";
import { linksText, writeClipboard } from "@/lib/clipboard";
import { useStudioActions } from "@/lib/data/studio-store";
import { useUser } from "@/lib/use-user";

import { PeoplePicker, rememberSent, type Picked } from "./people-picker";
import { useReviewChoices } from "./use-review-choices";

/**
 * Asking people to review a version, in two steps. First what they should look at: every variation the version has, each as
 * the running prototype with its name, to pick from. Then who, a message if there is something to say, and by when. They are
 * told on Slack; the request is kept either way.
 */
export function RequestReviewDialog({ prototype, version, onDone, onClose }: { prototype: Prototype; version: string; /** What follows a request being made: the page it is listed on when none is given. */ onDone?: () => void; onClose: () => void }) {
  const router = useRouter();
  const { name } = useUser();
  const { notify } = useStudioActions();
  const versions = prototype.versions.filter((one) => !one.live && !one.blank);
  const [step, setStep] = useState(0);
  const [picked, setPicked] = useState(versions.some((one) => one.version === version) ? version : (versions[0]?.version ?? ""));
  // The setups chosen to look at, by their query (empty is the baseline).
  const [chosen, setChosen] = useState<string[]>([]);
  const [message, setMessage] = useState("");
  // The message is there when it is asked for: most requests have nothing to add.
  const [adding, setAdding] = useState(false);
  const [reviewers, setReviewers] = useState<Picked[]>([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const url = versions.find((one) => one.version === picked)?.url;
  const { ready, choices } = useReviewChoices(url, prototype.name);
  const several = choices.length > 1;
  // With one thing to look at there is nothing to choose: the dialog opens on who.
  const skipped = ready && !several;

  // When an answer is wanted: the end of the next working day, of the one after, or a day of their own, by lunch or the end of it.
  const [quick] = useState(() => dueOptions());
  const [dueChoice, setDueChoice] = useState<"first" | "second" | "custom" | null>("first");
  const [customDay, setCustomDay] = useState(quick[0].date);
  const [customBy, setCustomBy] = useState<DueBy>("eod");
  const due = dueChoice === "first" ? quick[0].date : dueChoice === "second" ? quick[1].date : dueChoice === "custom" ? customDay : "";
  const dueBy: DueBy = dueChoice === "custom" ? customBy : "eod";

  // Told on Slack, or (`quiet`) only made, with their links copied to be sent some other way.
  const send = async (quiet: boolean) => {
    if (busy || !picked || !reviewers.length) return;
    if (!name) return setProblem("Choose who you are first, from the menu at the top right.");
    setBusy(true);
    setProblem(null);
    const variants = several ? choices.filter((one) => chosen.includes(one.setup)) : [];
    const made = requestReview({ slug: prototype.slug, version: picked, message, due: due || undefined, dueBy, reviewers, by: name, variants, quiet });
    try {
      if (quiet) {
        // Copied from this tap, with the links still being made.
        await writeClipboard(made.then((result) => { if (!result.ok) throw new Error(result.error); return linksText(result.value.links); }));
        notify(reviewers.length === 1 ? "Copied the link" : "Copied the links");
      } else {
        const result = await made;
        if (!result.ok) throw new Error(result.error);
      }
    } catch (error) {
      setBusy(false);
      return setProblem(error instanceof Error && error.message ? error.message : "Couldn't copy the link. Try again.");
    }
    setBusy(false);
    rememberSent(reviewers);
    if (onDone) onDone();
    else router.push(`/prototypes/${prototype.slug}/reviews`);
    onClose();
  };

  const which = (
    <ModalStep
      title="What should they look at?"
      subtitle={prototype.name}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" className="min-w-40" disabled={!ready || !picked || (several && !chosen.length)} onClick={() => setStep(1)}>
            Continue
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        {versions.length > 1 ? (
          <label className="flex flex-col gap-1.5 text-12 font-medium">
            Version
            <select value={picked} onChange={(event) => (setPicked(event.target.value), setChosen([]))} className={`${fieldClass} font-normal`}>
              {versions.map((one) => (
                <option key={one.id} value={one.version}>
                  {one.version}
                  {one.title ? ` · ${one.title}` : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}

        {!ready ? (
          <div aria-label="Loading variations" className="grid grid-cols-2 gap-3">
            {[0, 1].map((index) => (
              <div key={index} className="pulse-soft aspect-[3/4] rounded-[var(--r-md)] border border-border bg-surface-inset" />
            ))}
          </div>
        ) : (
        <div role="group" aria-label="Variations" className="grid grid-cols-2 gap-3">
          {choices.map((one) => {
            const on = several ? chosen.includes(one.setup) : true;
            return (
              <button
                key={`${picked}:${one.setup || "baseline"}`}
                type="button"
                role="checkbox"
                aria-checked={on}
                disabled={!several}
                onClick={() => setChosen((now) => (now.includes(one.setup) ? now.filter((was) => was !== one.setup) : [...now, one.setup]))}
                className={`group flex flex-col overflow-hidden rounded-[var(--r-md)] border text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] focus-visible:border-border-strong focus-visible:outline-none ${on && several ? "border-border-strong" : "border-border"} ${several ? "hover:bg-[var(--control-hover)]" : "col-span-2 mx-auto w-1/2"}`}
              >
                <span className="relative block aspect-[3/4] w-full overflow-hidden border-b border-border bg-surface-inset">
                  {url ? <LivePreview src={`${url}${one.setup ? `?${one.setup}` : ""}`} title={one.label} /> : null}
                  {several ? <CheckMark on={on} solid className="absolute right-2 top-2 size-5" /> : null}
                </span>
                <span className="truncate px-2.5 py-2 text-14">{one.label}</span>
              </button>
            );
          })}
        </div>
        )}
      </div>
    </ModalStep>
  );

  const who = (
    <ModalStep
      title="Who should review it?"
      subtitle={`${prototype.name} · ${picked}`}
      problem={problem}
      onSubmit={(event: FormEvent) => (event.preventDefault(), void send(false))}
      footer={
        <>
          <Button onClick={skipped ? onClose : () => setStep(0)} disabled={busy}>
            {skipped ? "Cancel" : "Back"}
          </Button>
          <Button disabled={!reviewers.length || busy || (dueChoice === "custom" && !customDay)} onClick={() => void send(true)}>
            Copy link
          </Button>
          <Button type="submit" variant="primary" className="min-w-40" disabled={!reviewers.length || (dueChoice === "custom" && !customDay)} loading={busy}>
            {busy ? "Requesting" : "Send on Slack"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <PeoplePicker legend="Reviewers" value={reviewers} onChange={setReviewers} />

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-0.5 text-12 font-medium">
            Due <span className="font-normal text-foreground-muted">Optional</span>
          </legend>
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: "first", label: quick[0].label },
                { id: "second", label: quick[1].label },
                { id: "custom", label: "Custom" },
              ] as const
            ).map((option) => (
              <button
                key={option.id}
                type="button"
                aria-pressed={dueChoice === option.id}
                onClick={() => setDueChoice((now) => (now === option.id ? null : option.id))}
                className={`inline-flex items-center gap-1.5 rounded-[var(--r-full)] border py-1.5 pl-2 pr-3 text-12 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] focus-visible:border-border-strong focus-visible:outline-none ${dueChoice === option.id ? "border-transparent bg-accent text-accent-foreground hover:bg-accent-hover" : "border-border text-foreground-muted hover:bg-[var(--control-hover)]"}`}
              >
                <CheckMark on={dueChoice === option.id} />
                {option.label}
              </button>
            ))}
          </div>
          {dueChoice === "custom" ? (
            <div className="flex items-center gap-2">
              <input type="date" aria-label="Day" value={customDay} min={new Date().toLocaleDateString("en-CA")} onChange={(event) => setCustomDay(event.target.value)} className={`${fieldClass} min-w-0 flex-1 font-normal`} />
              <Toggle
                label="By"
                value={customBy}
                onChange={setCustomBy}
                options={[
                  { id: "lunch", label: "Lunch" },
                  { id: "eod", label: "EOD" },
                ]}
              />
            </div>
          ) : null}
        </fieldset>

        {adding ? (
          <label className="flex flex-col gap-1.5 text-12 font-medium">
            Message
            <textarea autoFocus value={message} onChange={(event) => setMessage(event.target.value)} rows={3} maxLength={2000} placeholder="What should they look at?" className={`${fieldClass} resize-none font-normal`} />
          </label>
        ) : (
          <button type="button" onClick={() => setAdding(true)} className="flex w-fit items-center gap-1.5 rounded-[var(--r-control)] px-1 py-1 text-14 text-foreground-muted transition-colors duration-[var(--dur-instant)] hover:text-foreground">
            <PlusIcon className="size-3.5" />
            Add a message
          </button>
        )}
      </div>
    </ModalStep>
  );

  return (
    <MotionStepModal open onClose={onClose} label="Request review" step={skipped ? 1 : step} tallSteps={[0, 1]}>
      {[which, who]}
    </MotionStepModal>
  );
}
