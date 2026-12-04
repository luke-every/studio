"use client";

import { useEffect, useState } from "react";

import { DialogForm, fieldClass } from "@/components/ui/dialog-form";
import { readSeenLines } from "@/lib/prototype-frame-ref";
import { createCopyDoc, readCopySections } from "@/lib/registry/actions";
import type { CopyKind } from "@/lib/registry/copy-docs";

import { LinePicker, startingChoice, type PickerSections } from "./line-picker";

/**
 * Making a copy document: which lines go in it, and (for Notion) the page they go on. A copy file holds the words of every variation of a
 * prototype, and a document is usually about one, so the lines are chosen here, by section or one at a time; what was chosen last time is
 * ticked, and the first time everything is.
 */
export function CopyDocDialog({
  slug,
  name,
  kind,
  address: first,
  onClose,
  onDone,
}: {
  slug: string;
  name: string;
  kind: CopyKind;
  address: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [sections, setSections] = useState<PickerSections | null>(null);
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [address, setAddress] = useState(first);
  const [problem, setProblem] = useState<string | null>(null);
  // The numbers of the lines the page shows now: null where the page can't say (no dev server running for it, or one that is older than this question).
  const [seen, setSeen] = useState<ReadonlySet<number> | null>(null);

  useEffect(() => {
    let stale = false;
    void Promise.all([readCopySections(slug), readSeenLines()]).then(
      ([result, lines]) => {
        if (stale) return;
        if (!result.ok) return setProblem(result.error);
        setSections(result.value.groups);
        setSeen(lines ? new Set(lines) : null);
        setChosen(startingChoice(result.value.groups, result.value.saved, lines));
      },
    );
    return () => {
      stale = true;
    };
  }, [slug]);

  return (
    <DialogForm
      title={
        kind === "claude" ? "Create Claude copy doc" : "Create Notion copy doc"
      }
      description={
        kind === "notion"
          ? "Adds the copy to the end of the page you paste."
          : undefined
      }
      submitLabel="Start"
      busyLabel="Starting…"
      disabled={!sections || !chosen.size}
      onClose={onClose}
      onSubmit={async () => {
        const result = await createCopyDoc(
          slug,
          name,
          kind,
          kind === "notion" ? address : undefined,
          [...chosen],
        );
        if (!result.ok) return result.error;
        onDone();
      }}
    >
      {kind === "notion" ? (
        <input
          type="url"
          inputMode="url"
          value={address}
          onChange={(event) => setAddress(event.target.value)}
          placeholder="Notion page address"
          aria-label="Notion page address"
          autoFocus
          className={fieldClass}
        />
      ) : null}

      <LinePicker sections={sections} chosen={chosen} onChange={setChosen} seen={seen} problem={problem} />
    </DialogForm>
  );
}
