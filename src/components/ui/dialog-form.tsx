"use client";

import { useState, type FormEvent, type ReactNode } from "react";

import { MotionModal } from "@/components/motion";

import { Button } from "./button";

/** A text field or select, the way every dialog in the studio draws one. */
export const fieldClass =
  "w-full rounded-[var(--r-md)] border border-border bg-surface px-3 py-2 text-16 text-foreground placeholder:text-foreground-subtle focus:border-border-strong focus:outline-none";

/** What the card says of its width: a question with no fields hugs its words, up to a comfortable line; a form keeps the full width its fields need. */
export const dialogClass = (hasFields: boolean) => (hasFields ? undefined : "!w-fit !max-w-[24rem]");

/**
 * What is in a dialog, drawn alone: the title and what it is for, the fields, a problem when there is one, and Cancel and the button (working, when `busy`). It does
 * nothing of its own: `DialogForm` gives it the state and what happens, and puts it in a modal; the design system canvas places it as it is.
 */
export function DialogCard({
  title,
  description,
  submitLabel,
  busy,
  problem,
  disabled,
  destructive,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  submitLabel: string;
  busy?: boolean;
  problem?: string | null;
  disabled?: boolean;
  destructive?: boolean;
  onSubmit: (event: FormEvent) => void;
  onClose: () => void;
  children?: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-5">
      <div>
        <h2 className="text-16 font-medium tracking-[var(--tracking-tight)]">{title}</h2>
        {description ? <p className="mt-1 text-12 text-foreground-muted">{description}</p> : null}
      </div>

      {children}

      {problem ? (
        <p role="alert" className="text-12 text-destructive">
          {problem}
        </p>
      ) : null}

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant={destructive ? "destructive" : "primary"} disabled={disabled} loading={busy}>
          {submitLabel}
        </Button>
      </div>
    </form>
  );
}

/**
 * A small dialog with a form in it: a title, what it is for, the fields, and
 * Cancel and a button.
 *
 * Pressing the button doesn't hold anything up. `onSubmit` checks what was
 * typed and returns what's wrong with it, if anything, which is shown here
 * and keeps the dialog open; otherwise the dialog closes at once and the
 * save carries on behind it — the button that caused it shows it's working,
 * and a toast says when it's done.
 */
export function DialogForm({
  title,
  description,
  submitLabel,
  busyLabel,
  disabled,
  destructive,
  onSubmit,
  onClose,
  children,
}: {
  title: string;
  description?: string;
  submitLabel: string;
  /** What the button says while the submit is running. */
  busyLabel?: string;
  disabled?: boolean;
  destructive?: boolean;
  /** A problem to show, or nothing to close. May take a while: the dialog stays open, busy, until it settles. */
  onSubmit: () => string | null | void | Promise<string | null | void>;
  onClose: () => void;
  children?: ReactNode;
}) {
  const [problem, setProblem] = useState<string | null>(null);

  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    const found = await onSubmit();
    setBusy(false);
    if (found) return setProblem(found);
    onClose();
  };

  return (
    <MotionModal open onClose={onClose} label={title} className={dialogClass(!!children)}>
      <DialogCard title={title} description={description} submitLabel={busy ? (busyLabel ?? submitLabel) : submitLabel} busy={busy} problem={problem} disabled={disabled} destructive={destructive} onSubmit={submit} onClose={onClose}>
        {children}
      </DialogCard>
    </MotionModal>
  );
}
