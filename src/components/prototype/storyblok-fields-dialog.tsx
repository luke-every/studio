"use client";

import { useEffect, useState } from "react";

import { MotionModal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { readStoryblokFields, setStoryblokField } from "@/lib/registry/actions";
import type { FieldReview, FieldRow } from "@/lib/registry/storyblok";

type Flag = FieldRow["flag"];

/**
 * Which fields of Storyblok's components are copy. The ones the guess couldn't settle come first, then those taken as settings. Each answer is kept at
 * once and is the studio's word from then on, so this is done once: a new field is guessed, and only what is still unsure comes back here.
 */
export function StoryblokFieldsDialog({ onClose }: { onClose: () => void }) {
  const [review, setReview] = useState<FieldReview | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, setSaving] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    void readStoryblokFields().then((result) => {
      if (cancelled) return;
      if (result.ok) setReview(result.value);
      else setProblem(result.error);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const set = async (row: FieldRow, flag: Flag) => {
    const id = `${row.name}.${row.field}`;
    setSaving(id);
    setProblem(null);
    const result = await setStoryblokField(row.name, row.field, flag);
    setSaving(null);
    if (!result.ok) return setProblem(result.error);
    setReview(result.value);
  };

  const list = (title: string, rows: FieldRow[]) =>
    rows.length ? (
      <section className="flex flex-col gap-1">
        <h3 className="px-2.5 pb-1 text-12 text-foreground-subtle">
          {title} · {rows.length}
        </h3>
        <ul className="flex flex-col">
          {rows.map((row) => {
            const id = `${row.name}.${row.field}`;
            return (
              <li key={id} className="flex items-center justify-between gap-3 rounded-[var(--r-control)] px-2.5 py-1.5 hover:bg-menu-hover">
                <span className="flex min-w-0 flex-col">
                  <span className="truncate text-14 text-foreground">{row.field}</span>
                  <span className="truncate text-12 text-foreground-subtle">
                    {row.component} · {row.type}
                    {row.translatable ? " · translatable" : ""}
                  </span>
                </span>
                <span className="flex shrink-0 gap-1">
                  <Button variant={row.flag === "copy" ? "primary" : "secondary"} disabled={saving === id} onClick={() => void set(row, "copy")} className="!h-8 !px-3">
                    Copy
                  </Button>
                  <Button variant={row.flag === "skip" ? "primary" : "secondary"} disabled={saving === id} onClick={() => void set(row, "skip")} className="!h-8 !px-3">
                    Not copy
                  </Button>
                </span>
              </li>
            );
          })}
        </ul>
      </section>
    ) : null;

  return (
    <MotionModal open onClose={onClose} label="Fields" className="!max-w-xl">
      <div className="flex flex-col gap-5">
        <div>
          <h2 className="text-16 font-medium tracking-[var(--tracking-tight)]">Fields</h2>
          {review ? <p className="mt-1 text-12 text-foreground-muted">{review.copy} fields are copy</p> : null}
        </div>
        {problem ? (
          <p role="alert" className="text-12 text-destructive">
            {problem}
          </p>
        ) : null}
        {review === null && !problem ? <p className="text-12 text-foreground-muted">Loading</p> : null}
        {review ? (
          <div className="flex max-h-[min(30rem,62dvh)] flex-col gap-4 overflow-y-auto">
            {review.check.length === 0 ? <p className="px-2.5 text-14 text-foreground">Nothing left to check.</p> : null}
            {list("To check", review.check)}
            {list("Not copy", review.skip)}
          </div>
        ) : null}
        <div className="flex justify-end">
          <Button onClick={onClose}>Close</Button>
        </div>
      </div>
    </MotionModal>
  );
}
