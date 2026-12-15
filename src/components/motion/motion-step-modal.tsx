"use client";

import { useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";

import { CheckIcon, CloseIcon } from "@/components/shell/nav-icons";

import { MotionModal } from "./motion-modal";

/** What the card of a stepped dialog is for a step: its height (one of three, by what the step holds), how it eases between them, and its corners. Shared by the dialog and by the design system, which draws the card in place. */
export const stepsPanelClass = (step: number, tallSteps: number[], formSteps: number[], fillSteps: number[] = []) =>
  `${fillSteps.includes(step) ? "h-[var(--modal-steps-height-fill)]" : tallSteps.includes(step) ? "h-[var(--modal-steps-height-tall)]" : formSteps.includes(step) ? "h-[var(--modal-steps-height-form)]" : "h-[var(--modal-steps-height)]"} transition-[height] duration-[var(--dur-standard)] ease-[var(--curve-standard)] !overflow-hidden !rounded-[var(--r-modal-steps)]`;

/**
 * MotionStepModal — a dialog that takes its decision in steps.
 *
 * It is a MotionModal with one height (`--modal-steps-height`), or the taller one (`--modal-steps-height-tall`) for the
 * steps listed in `tallSteps`; the dialog's height eases between them as the step changes. Whatever a step holds beyond
 * its height scrolls inside the step (see ModalStep). The step you leave slides out to
 * the left and fades while the next slides in from the right, and going back is the same the other way round
 * (`step-in-*` / `step-out-*` in motion.css; with reduced motion they only fade). Choosing another step while one is
 * still moving simply sends it that way: nothing waits.
 *
 * With `hug`, the dialog is instead as tall as the step showing (up to `--modal-steps-height-fill`, beyond which it
 * scrolls), easing to each step's height as it arrives.
 *
 * `children` is one node per step, `step` the index of the one showing.
 */
export function MotionStepModal({
  open,
  onClose,
  label,
  step,
  tallSteps = [],
  formSteps = [],
  fillSteps = [],
  hug = false,
  className = "",
  successor,
  children,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  step: number;
  /** The steps that need the taller dialog. */
  tallSteps?: number[];
  /** Steps that hold a form of a few fields: between the one height and the taller one. */
  formSteps?: number[];
  /** Steps that hold a long list: as tall as the window allows (`--modal-steps-height-fill`), the list scrolling inside. */
  fillSteps?: number[];
  /** As tall as the step showing, instead of the fixed heights. */
  hug?: boolean;
  /** Added to the dialog's card: its width, say. */
  className?: string;
  /** Handing over to another modal as this closes: the backdrop stays for it (see `MotionModal`). */
  successor?: boolean;
  children: ReactNode[];
}) {
  if (hug) {
    return (
      <MotionModal open={open} onClose={onClose} label={label} successor={successor} className={`!overflow-hidden !rounded-[var(--r-modal-steps)] ${className}`}>
        <HugSteps step={step}>{children}</HugSteps>
      </MotionModal>
    );
  }
  return (
    <MotionModal open={open} onClose={onClose} label={label} successor={successor} className={`${stepsPanelClass(step, tallSteps, formSteps, fillSteps)} ${className}`}>
      <MotionSteps step={step}>{children}</MotionSteps>
    </MotionModal>
  );
}

/**
 * How tall a step's content is, whatever the room it has now: its body's children and gaps (the body itself stretches to
 * fill the step, so its own height says nothing), then the problem and buttons below it.
 */
function contentHeight(step: HTMLElement) {
  const form = step.querySelector("form");
  const body = form?.querySelector<HTMLElement>("[data-step-body]");
  if (!form || !body) return step.scrollHeight;
  const gap = (element: HTMLElement) => parseFloat(getComputedStyle(element).rowGap) || 0;
  const inBody = [...body.children] as HTMLElement[];
  const fixed = [...form.children].filter((child) => child.hasAttribute("data-step-fixed")) as HTMLElement[];
  const bodyHeight = inBody.reduce((sum, child) => sum + child.offsetHeight, 0) + gap(body) * Math.max(0, inBody.length - 1);
  const padding = parseFloat(getComputedStyle(form).paddingTop) + parseFloat(getComputedStyle(form).paddingBottom);
  return padding + bodyHeight + fixed.reduce((sum, child) => sum + child.offsetHeight + gap(form), 0);
}

/** The steps in a box as tall as the one showing: measured before it is painted, and again whenever what it holds changes size. */
function HugSteps({ step, children }: { step: number; children: ReactNode[] }) {
  const box = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState<number | null>(null);

  useLayoutEffect(() => {
    const showing = box.current?.querySelector<HTMLElement>("[data-step-showing]");
    if (!showing) return;
    const measure = () => setHeight(Math.ceil(contentHeight(showing)));
    measure();
    const sizes = new ResizeObserver(measure);
    const watch = () => {
      sizes.disconnect();
      showing.querySelectorAll("[data-step-body] > *, [data-step-fixed]").forEach((element) => sizes.observe(element));
    };
    watch();
    // A problem shown, a field added: what is watched changes with it.
    const changes = new MutationObserver(() => {
      watch();
      measure();
    });
    changes.observe(showing, { childList: true, subtree: true });
    return () => {
      sizes.disconnect();
      changes.disconnect();
    };
  }, [step]);

  return (
    <div
      ref={box}
      style={height === null ? undefined : { height: `min(${height}px, var(--modal-steps-height-fill))` }}
      className="transition-[height] duration-[var(--dur-standard)] ease-[var(--curve-standard)]"
    >
      <MotionSteps step={step}>{children}</MotionSteps>
    </div>
  );
}

function MotionSteps({ step, children }: { step: number; children: ReactNode[] }) {
  const [shown, setShown] = useState(step);
  // The step that is on its way out, until its animation ends.
  const [leaving, setLeaving] = useState<number | null>(null);
  if (step !== shown) {
    setLeaving(shown);
    setShown(step);
  }
  const forward = leaving === null || leaving < shown;

  return (
    <div className="relative h-full">
      {leaving !== null ? (
        <div
          key={leaving}
          inert
          className={`absolute inset-0 ${forward ? "step-out-left" : "step-out-right"}`}
          onAnimationEnd={(event) => {
            if ((event.target as HTMLElement).hasAttribute("data-step-body")) setLeaving(null);
          }}
        >
          {children[leaving]}
        </div>
      ) : null}
      <div key={shown} data-step-showing className={`absolute inset-0 ${leaving === null ? "" : forward ? "step-in-right" : "step-in-left"}`}>
        {children[shown]}
      </div>
    </div>
  );
}

/**
 * One step of a MotionStepModal: a headline (and a line under it) at the top of the body, which scrolls when it is longer
 * than the dialog, and the buttons, which stay where they are. `problem` is what to fix, shown above the buttons.
 */
export function ModalStep({
  title,
  subtitle,
  problem,
  footer,
  onSubmit,
  className = "",
  centered = false,
  children,
}: {
  title: string;
  subtitle?: string;
  problem?: string | null;
  footer?: ReactNode;
  onSubmit?: (event: FormEvent) => void;
  /** Added to the step's form: a width it keeps while the dialog around it is still changing size, say. */
  className?: string;
  /** The headline (and its line) in the middle, not at the left. */
  centered?: boolean;
  children: ReactNode;
}) {
  return (
    <form onSubmit={onSubmit ?? ((event) => event.preventDefault())} className={`flex h-full flex-col gap-5 ${className}`}>
      <div data-step-body className="-mx-1 flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-1 [scrollbar-width:thin]">
        <div className={centered ? "text-center" : ""}>
          <h2 className="text-24 font-medium tracking-[var(--tracking-tight)]">{title}</h2>
          {subtitle ? <p className="mt-1 text-12 text-foreground-muted">{subtitle}</p> : null}
        </div>
        {children}
      </div>
      {problem ? (
        <p role="alert" data-step-fixed className="shrink-0 text-12 text-destructive">
          {problem}
        </p>
      ) : null}
      {footer ? <div data-step-fixed className="flex shrink-0 items-center justify-end gap-2">{footer}</div> : null}
    </form>
  );
}

/**
 * A step that is a piece of work being done: a badge at the top (the icon of the work, a green tick when it is done, a red
 * cross when it failed), the title below it saying what is happening now (it cross-fades as the work moves on), and a line
 * under that.
 */
export function StatusStep({
  icon,
  state,
  title,
  subtitle,
  problem,
  footer,
  children,
}: {
  icon: ReactNode;
  state: "working" | "done" | "failed";
  title: string;
  subtitle?: string;
  problem?: string | null;
  footer?: ReactNode;
  /** Below the heading: what the work is going through, say. */
  children?: ReactNode;
}) {
  return (
    <form onSubmit={(event) => event.preventDefault()} className="flex h-full flex-col gap-5">
      <div data-step-body className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 text-center">
        <span
          className={`relative grid size-16 place-items-center rounded-[var(--r-full)] transition-colors duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${
            state === "done" ? "bg-success text-success-foreground" : state === "failed" ? "bg-destructive text-destructive-foreground" : "bg-surface-inset text-foreground-subtle"
          }`}
        >
          {state === "working" ? (
            <span aria-hidden className="spin absolute inset-0 size-full text-foreground-muted">
              <svg viewBox="0 0 64 64" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="block size-full">
                <path d="M32 1a31 31 0 1 0 31 31" />
              </svg>
            </span>
          ) : null}
          <span key={state} className="fade-enter grid size-6 place-items-center [&>svg]:size-6">
            {state === "done" ? <CheckIcon /> : state === "failed" ? <CloseIcon /> : icon}
          </span>
        </span>
        <div aria-live="polite">
          <h2 key={title} className="fade-enter text-24 font-medium tracking-[var(--tracking-tight)]">
            {title}
          </h2>
          {subtitle ? <p className="mt-1 text-12 text-foreground-muted">{subtitle}</p> : null}
        </div>
        {children}
      </div>
      {problem ? (
        <p role="alert" data-step-fixed className="shrink-0 text-center text-12 text-destructive">
          {problem}
        </p>
      ) : null}
      {footer ? <div data-step-fixed className="flex shrink-0 items-center justify-end gap-2">{footer}</div> : null}
    </form>
  );
}
