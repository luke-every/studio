"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from "react";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { PlusIcon } from "@/components/shell/nav-icons";
import { Button } from "@/components/ui/button";
import { fieldClass } from "@/components/ui/dialog-form";
import { PHONE_HEIGHT, PHONE_WIDTH } from "@/lib/phone";
import { prototypeFrameSetup, readLinesAt, readSeenLines } from "@/lib/prototype-frame-ref";
import { copywriterChoices, requestCopy } from "@/lib/registry/actions";
import { linksText, writeClipboard } from "@/lib/clipboard";
import { LANGUAGES } from "@/lib/languages";
import { useStudioActions } from "@/lib/data/studio-store";
import { useUser } from "@/lib/use-user";

import { chosenInOrder, LinePicker, startingChoice, type PickerSections } from "./line-picker";
import { PeoplePicker, rememberSent, type Picked } from "./people-picker";
import { useReviewChoices } from "./use-review-choices";
import { VariationCards } from "./variation-cards";

/**
 * Sending the latest pushed version for copywriting: which variations (when it has more than one), which of their lines are written, then who writes
 * them and a message if there is something to say. The request is kept, and they are told on Slack; what was chosen last time is ticked.
 */
export function SendCopyDialog({ slug, name: prototypeName, translations = false, onDone, onClose }: { slug: string; name: string; /** A request for translations: after the lines, which languages. */ translations?: boolean; /** What follows a request being made: the page it is listed on when none is given. */ onDone?: () => void; onClose: () => void }) {
  const router = useRouter();
  const { name } = useUser();
  const { notify } = useStudioActions();
  const [step, setStep] = useState(0);
  const [sections, setSections] = useState<PickerSections | null>(null);
  // Where the pushed version is served: null until the copy has been read.
  const [url, setUrl] = useState<string | null>(null);
  // The variations chosen, by their setup, and whether the lines they show are being read.
  const [chosenSetups, setPicked] = useState<string[] | null>(null);
  const [reading, setReading] = useState(false);
  // The chosen variations were read and showed no line the studio can recognise: every line is listed, so say so.
  const [unread, setUnread] = useState(false);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  // The numbers of the lines the page shows now: null where the page can't say.
  const [seen, setSeen] = useState<ReadonlySet<number> | null>(null);
  const [languages, setLanguages] = useState<ReadonlySet<string>>(new Set());
  const [writers, setWriters] = useState<Picked[]>([]);
  const [message, setMessage] = useState("");
  // The message is on the last step, there when it is asked for: most requests have nothing to add.
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    void Promise.all([copywriterChoices(slug), readSeenLines()]).then(([result, lines]) => {
      if (stale) return;
      if (!result.ok) return setProblem(result.error);
      setSections(result.value.sections);
      setUrl(result.value.url);
      setSeen(lines ? new Set(lines) : null);
      setChosen(startingChoice(result.value.sections, result.value.saved, lines));
    });
    return () => {
      stale = true;
    };
  }, [slug]);

  const { ready, choices } = useReviewChoices(url ?? undefined, prototypeName);
  // Known once the copy and the version's files have both answered: until then the dialog can't say whether there is a variation to choose.
  const known = url !== null && ready;
  const several = known && choices.length > 1;
  // Starts on the variation being looked at, when it is one of them; null until somebody chooses.
  const [here] = useState(prototypeFrameSetup);
  const picked = chosenSetups ?? (choices.some((one) => one.setup === here) && here !== null ? [here] : []);

  // With variations chosen, only the sections they show are listed: another variation's words aren't anyone's business here.
  const listed = useMemo(() => (sections && several && seen && !unread ? sections.filter((group) => group.entries.some((entry) => seen.has(entry.index))) : sections), [sections, several, seen, unread]);
  const pickedLabels = choices.filter((one) => picked.includes(one.setup)).map((one) => one.label).join(", ");

  // Which lines each variation shows, read in the background while they are being chosen (one at a time, so the cards above don't stutter), so Continue doesn't wait.
  const linesOf = useRef(new Map<string, Promise<number[] | null>>());
  const readLines = (setup: string) => {
    if (!url) return Promise.resolve(null);
    const known = linesOf.current.get(setup);
    if (known) return known;
    const reading = readLinesAt(`${url}${setup ? `?${setup}` : ""}`, { width: PHONE_WIDTH, height: PHONE_HEIGHT });
    linesOf.current.set(setup, reading);
    return reading;
  };
  useEffect(() => {
    if (!several) return;
    void choices.reduce<Promise<unknown>>((before, one) => before.then(() => readLines(one.setup)), Promise.resolve());
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once the variations are known; readLines keeps what it has read
  }, [several]);

  // Ticks the lines the chosen variations show: choosing a variation is choosing its words. Shows progress only if the background reading hasn't finished.
  const readVariations = async () => {
    if (!url || !sections || reading) return;
    setReading(true);
    const read = await Promise.all(picked.map(readLines));
    setReading(false);
    if (read.some((lines) => !lines)) {
      setUnread(true);
      setSeen(null);
    } else {
      const union = new Set(read.flatMap((lines) => lines ?? []));
      setUnread(false);
      setSeen(union);
      setChosen(new Set(sections.flatMap((group) => group.entries).filter((entry) => union.has(entry.index)).map((entry) => entry.key)));
    }
    go("lines");
  };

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
    rememberSent(writers);
    if (onDone) onDone();
    else router.push(`/prototypes/${slug}/copy`);
    onClose();
  };

  const order = [several && "variations", "lines", translations && "languages", "who", "summary"].filter((one): one is string => !!one);
  const go = (id: string) => setStep(order.indexOf(id));
  const lineCount = `${chosen.size} ${chosen.size === 1 ? "line" : "lines"}`;

  const lines = (
    <ModalStep
      title={translations ? "Which lines need translating?" : "Which lines should they write?"}
      subtitle={several && pickedLabels ? `${prototypeName} · ${pickedLabels}` : prototypeName}
      footer={
        <>
          {several ? <Button onClick={() => go("variations")}>Back</Button> : <Button onClick={onClose}>Cancel</Button>}
          <Button variant="primary" className="min-w-40" disabled={!known || !sections || !chosen.size} onClick={() => go(translations ? "languages" : "who")}>
            Continue
          </Button>
        </>
      }
    >
      <div className="flex min-h-0 flex-1 flex-col gap-3">
        {unread ? <p className="text-12 text-foreground-muted">This push can&rsquo;t say which lines {pickedLabels} shows, so every line is listed.</p> : null}
        {/* Listed once it is known whether there are variations: until then the dialog may still become their choice. */}
        <LinePicker sections={known ? listed : null} chosen={chosen} onChange={setChosen} seen={seen} problem={problem} fill />
      </div>
    </ModalStep>
  );

  const which = (
    <ModalStep
      title="Which languages?"
      subtitle={`${prototypeName} · ${chosen.size} ${chosen.size === 1 ? "line" : "lines"}`}
      footer={
        <>
          <Button onClick={() => go("lines")}>Back</Button>
          <Button variant="primary" className="min-w-40" disabled={!languages.size} onClick={() => go("who")}>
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
      subtitle={`${prototypeName} · ${lineCount}`}
      onSubmit={(event: FormEvent) => (event.preventDefault(), writers.length && go("summary"))}
      footer={
        <>
          <Button onClick={() => go(translations ? "languages" : "lines")}>Back</Button>
          <Button type="submit" variant="primary" className="min-w-40" disabled={!writers.length}>
            Continue
          </Button>
        </>
      }
    >
      <PeoplePicker legend="Writers" value={writers} onChange={setWriters} fill />
    </ModalStep>
  );

  const summary = (
    <ModalStep
      title="Ready to send?"
      subtitle={prototypeName}
      problem={problem}
      onSubmit={(event: FormEvent) => (event.preventDefault(), void send(false))}
      footer={
        <>
          <Button onClick={() => go("who")} disabled={busy}>
            Back
          </Button>
          <Button disabled={busy} onClick={() => void send(true)}>
            Copy link
          </Button>
          <Button type="submit" variant="primary" className="min-w-40" loading={busy}>
            {busy ? "Sending" : "Send on Slack"}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-5">
        <dl className="flex flex-col gap-3 text-14">
          {[
            ...(several ? [["Variations", pickedLabels]] : []),
            ["Lines", lineCount],
            ...(translations ? [["Languages", LANGUAGES.filter((one) => languages.has(one.id)).map((one) => one.name).join(", ")]] : []),
            [translations ? "Translators" : "Writers", writers.map((one) => one.name).join(", ")],
          ].map(([term, value]) => (
            <div key={term} className="flex items-baseline justify-between gap-6">
              <dt className="shrink-0 text-foreground-muted">{term}</dt>
              <dd className="min-w-0 text-right text-foreground">{value}</dd>
            </div>
          ))}
        </dl>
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

  const variations = (
    <ModalStep
      title={translations ? "Which variations need translating?" : "Which variations need copy?"}
      subtitle={prototypeName}
      footer={
        <>
          <Button onClick={onClose} disabled={reading}>
            Cancel
          </Button>
          <Button variant="primary" className="min-w-40" disabled={!picked.length} loading={reading} onClick={() => void readVariations()}>
            {reading ? "Reading the copy" : "Continue"}
          </Button>
        </>
      }
    >
      <VariationCards url={url ?? undefined} ready={ready} choices={choices} chosen={picked} onChange={(next) => (setPicked(next), setUnread(false))} />
    </ModalStep>
  );

  const steps: Record<string, ReactNode> = { variations, lines, languages: which, who, summary };
  const tall = order.filter((id) => id !== "summary").map((id) => order.indexOf(id));
  const fill = ["variations", "lines"].map((id) => order.indexOf(id)).filter((index) => index >= 0);
  return (
    <MotionStepModal open onClose={onClose} label={translations ? "Request translations" : "Send for copy"} step={step} tallSteps={tall} fillSteps={fill}>
      {order.map((id) => steps[id])}
    </MotionStepModal>
  );
}
