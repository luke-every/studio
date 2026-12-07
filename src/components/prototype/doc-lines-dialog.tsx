"use client";

import { useEffect, useState } from "react";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { readSeenLines } from "@/lib/prototype-frame-ref";
import { docLines, setDocLines } from "@/lib/registry/actions";

import { LinePicker, type PickerSections } from "./line-picker";

/** Which lines the version's copy document shows, to everybody who reads it. Nothing ticked by hand means all of them. */
export function DocLinesDialog({ slug, version, name, onClose }: { slug: string; version: string; name: string; onClose: () => void }) {
  const [sections, setSections] = useState<PickerSections | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [seen, setSeen] = useState<ReadonlySet<number> | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  useEffect(() => {
    let stale = false;
    void Promise.all([docLines(slug, version), readSeenLines()]).then(([result, lines]) => {
      if (stale) return;
      if (!result.ok) return setProblem(result.error);
      const all = result.value.sections.flatMap((group) => group.entries.map((entry) => entry.key));
      setSections(result.value.sections);
      setSeen(lines ? new Set(lines) : null);
      setChosen(new Set(result.value.saved?.filter((key) => all.includes(key)) ?? all));
    });
    return () => {
      stale = true;
    };
  }, [slug, version]);

  const save = async () => {
    if (!sections || !chosen.size || busy) return;
    setBusy(true);
    setProblem(null);
    const everyKey = sections.flatMap((group) => group.entries.map((entry) => entry.key));
    // Every line ticked is the same as none chosen: new lines in a later push then show up by themselves.
    const result = await setDocLines(slug, version, chosen.size === everyKey.length ? null : everyKey.filter((key) => chosen.has(key)));
    setBusy(false);
    if (!result.ok) return setProblem(result.error);
    onClose();
  };

  return (
    <MotionStepModal open onClose={onClose} label="Lines in the copy doc" step={0} tallSteps={[0]}>
      {[
        <ModalStep
          key="lines"
          title="Which lines does the doc show?"
          subtitle={name}
          footer={
            <>
              <Button onClick={onClose}>Cancel</Button>
              <Button variant="primary" className="min-w-40" disabled={!sections || !chosen.size} loading={busy} onClick={() => void save()}>
                Save
              </Button>
            </>
          }
        >
          <LinePicker heading="Lines in the doc" sections={sections} chosen={chosen} onChange={setChosen} seen={seen} problem={problem} />
        </ModalStep>,
      ]}
    </MotionStepModal>
  );
}
