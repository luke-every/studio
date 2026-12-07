"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { PlusIcon } from "@/components/shell/nav-icons";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/dialog-form";
import { readSeenLines } from "@/lib/prototype-frame-ref";
import { copywriterChoices, requestCopy } from "@/lib/registry/actions";
import { linksText, writeClipboard } from "@/lib/clipboard";
import { LANGUAGES } from "@/lib/languages";
import { useStudio } from "@/lib/data/studio-store";
import { useUser } from "@/lib/use-user";

import { chosenInOrder, LinePicker, startingChoice, type PickerSections } from "./line-picker";
import { PeoplePicker, type Picked } from "./people-picker";

/**
 * Sending the latest pushed version for copywriting, in two steps: which lines are written, then who writes them and a message if there is something to
 * say. The request is kept, and they are told on Slack; what was chosen last time is ticked.
 */
export function SendCopyDialog({ slug, name: prototypeName, translations = false, onDone, onClose }: { slug: string; name: string; /** A request for translations: after the lines, which languages. */ translations?: boolean; /** What follows a request being made: the page it is listed on when none is given. */ onDone?: () => void; onClose: () => void }) {
  const router = useRouter();
  const { name } = useUser();
  const { notify } = useStudio();
  const [step, setStep] = useState(0);
  const [sections, setSections] = useState<PickerSections | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  // The numbers of the lines the page shows now: null where the page can't say.
  const [seen, setSeen] = useState<ReadonlySet<number> | null>(null);
  const [languages, setLanguages] = useState<ReadonlySet<string>>(new Set());
  const [writers, setWriters] = useState<Picked[]>([]);
  const [message, setMessage] = useState("");
  // The message is there when it is asked for: most requests have nothing to add.
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    void Promise.all([copywriterChoices(slug), readSeenLines()]).then(([result, lines]) => {
      if (stale) return;
      if (!result.ok) return setProblem(result.error);
      setSections(result.value.sections);
      setSeen(lines ? new Set(lines) : null);
      setChosen(startingChoice(result.value.sections, result.value.saved, lines));
    });
    return () => {
      stale = true;
    };
  }, [slug]);

  // Told on Slack, or (`quiet`) only made, with their links copied to be sent some other way.
  const send = async (quiet: boolean) => {
    if (busy || !writers.length || !chosen.size || (translations && !languages.size)) return;
    if (!name) return setProblem("Choose who you are first, from the menu at the top right.");
    setBusy(true);
    setProblem(null);
    const made = requestCopy({ slug, keys: chosenInOrder(sections, seen, chosen), languages: translations ? [...languages] : undefined, message, writers, by: name, quiet });
    try {
      if (quiet) {
        // Copied from this tap, with the links still being made.
        await writeClipboard(made.then((result) => { if (!result.ok) throw new Error(result.error); return linksText(result.value.links); }));
        notify(writers.length === 1 ? "Copied the link" : "Copied the links");
      } else {
        const result = await made;
        if (!result.ok) throw new Error(result.error);
      }
    } catch (error) {
      setBusy(false);
      return setProblem(error instanceof Error && error.message ? error.message : "Couldn't copy the link. Try again.");
    }
    setBusy(false);
    if (onDone) onDone();
    else router.push(`/prototypes/${slug}/copy`);
    onClose();
  };

  const lines = (
    <ModalStep
      title={translations ? "Which lines need translating?" : "Which lines should they write?"}
      subtitle={prototypeName}
      footer={
        <>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="primary" className="min-w-40" disabled={!sections || !chosen.size} onClick={() => setStep(1)}>
            Continue
          </Button>
        </>
      }
    >
      <LinePicker sections={sections} chosen={chosen} onChange={setChosen} seen={seen} problem={problem} />
    </ModalStep>
  );

  const which = (
    <ModalStep
      title="Which languages?"
      subtitle={`${prototypeName} · ${chosen.size} ${chosen.size === 1 ? "line" : "lines"}`}
      footer={
        <>
          <Button onClick={() => setStep(0)}>Back</Button>
          <Button variant="primary" className="min-w-40" disabled={!languages.size} onClick={() => setStep(2)}>
            Continue
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-1">
        {LANGUAGES.filter((one) => one.id !== "en").map((one) => (
          <label key={one.id} className="flex items-center gap-2.5 rounded-[var(--r-control)] px-2.5 py-2 text-14 text-foreground hover:bg-menu-hover">
            <input
              type="checkbox"
              className="size-4 shrink-0 accent-[var(--selection)]"
              checked={languages.has(one.id)}
              onChange={(event) =>
                setLanguages((now) => {
                  const next = new Set(now);
                  if (event.target.checked) next.add(one.id);
                  else next.delete(one.id);
                  return next;
                })
              }
            />
            {one.name}
          </label>
        ))}
      </div>
    </ModalStep>
  );

  const who = (
    <ModalStep
      title={translations ? "Who should translate it?" : "Who should write it?"}
      subtitle={`${prototypeName} · ${chosen.size} ${chosen.size === 1 ? "line" : "lines"}`}
      problem={problem}
      onSubmit={(event: FormEvent) => (event.preventDefault(), void send(false))}
      footer={
        <>
          <Button onClick={() => setStep(translations ? 1 : 0)} disabled={busy}>
            Back
          </Button>
          <Button disabled={!writers.length || busy} onClick={() => void send(true)}>
            Copy link
          </Button>
          <Button type="submit" variant="primary" className="min-w-40" disabled={!writers.length} loading={busy}>
            {busy ? "Sending" : "Send on Slack"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <PeoplePicker legend="Writers" value={writers} onChange={setWriters} />
        {adding ? (
          <label className="flex flex-col gap-1.5 text-12 font-medium">
            Message
            <textarea autoFocus value={message} onChange={(event) => setMessage(event.target.value)} rows={3} maxLength={2000} placeholder="What should they know?" className={`${fieldClass} resize-none font-normal`} />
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
    <MotionStepModal open onClose={onClose} label={translations ? "Request translations" : "Send for copy"} step={step} tallSteps={translations ? [0, 1, 2] : [0, 1]}>
      {translations ? [lines, which, who] : [lines, who]}
    </MotionStepModal>
  );
}
