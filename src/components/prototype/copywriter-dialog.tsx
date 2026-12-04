"use client";

import { useEffect, useState } from "react";

import { DialogForm } from "@/components/ui/dialog-form";
import { readSeenLines } from "@/lib/prototype-frame-ref";
import { copywriterChoices, copywriterLink } from "@/lib/registry/actions";

import { LinePicker, startingChoice, type PickerSections } from "./line-picker";

/**
 * Sending a prototype for copywriting: which lines the copywriter writes, and then their link is copied. The lines are those of the latest pushed version,
 * which is what the link opens, and what was chosen last time is ticked; the link doesn't change when the choice does, so one already sent shows the new lines.
 * The link is made on the server, so the clipboard is handed a promise of it: Safari only lets a page write it straight from a tap.
 */
export function CopywriterDialog({ slug, notify, onClose }: { slug: string; notify: (message: string, error?: boolean) => void; onClose: () => void }) {
  const [sections, setSections] = useState<PickerSections | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [problem, setProblem] = useState<string | null>(null);
  // The numbers of the lines the page shows now: null where the page can't say.
  const [seen, setSeen] = useState<ReadonlySet<number> | null>(null);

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

  return (
    <DialogForm
      title="Send for copywriting"
      submitLabel="Copy link"
      busyLabel="Copying…"
      disabled={!sections || !chosen.size}
      onClose={onClose}
      onSubmit={async () => {
        const link = copywriterLink(slug, [...chosen]).then((result) => {
          if (!result.ok) throw new Error(result.error);
          return `${window.location.origin}${result.value}`;
        });
        try {
          await (typeof ClipboardItem === "undefined"
            ? link.then((text) => navigator.clipboard.writeText(text))
            : navigator.clipboard.write([new ClipboardItem({ "text/plain": link.then((text) => new Blob([text], { type: "text/plain" })) })]));
        } catch {
          // The link's own problem is the one worth saying; the clipboard's refusal says little.
          return (await link.then(() => null, (error: unknown) => (error instanceof Error ? error.message : null))) ?? "Couldn't copy the link. Try again.";
        }
        notify("Copied the copywriting link");
      }}
    >
      <LinePicker sections={sections} chosen={chosen} onChange={setChosen} seen={seen} problem={problem} />
    </DialogForm>
  );
}
