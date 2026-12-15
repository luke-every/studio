"use client";

import { useState, type CSSProperties, type ReactNode } from "react";

import { MotionStepModal, ModalStep } from "@/components/motion";
import { PinFace } from "@/components/prototype/comment-parts";
import { ViewControls } from "@/components/prototype/view-menu";
import { CodeIcon, ExternalIcon, ReviewIcon, WriteIcon } from "@/components/shell/nav-icons";
import { UserAvatar } from "@/components/shell/user-avatar";
import { Button, IconButton } from "@/components/ui/button";
import { DEFAULT_DEVICE, IN_APPS } from "@/lib/phone";
import { dueLabel, type ReviewRequest } from "@/lib/reviews";

import { OpenMenuBody } from "./open-menu";
import { WelcomeTitle } from "./welcome-title";

/** Which way in somebody came: each has its own colour, icon and words, in the one dialog. */
export type WelcomeMode = "copy" | "review" | "dev" | "share";

/** What a card says is its title alone: it says it all. `visual` is the picture under it, made of the real thing (see `Visual`); none yet is a plain box. */
type Card = { title: string; visual?: "pin" | "view" | "share" };

const COMMENT: Card = { title: "Press C to leave a comment", visual: "pin" };
const BREAKPOINTS: Card = { title: "Preview any breakpoint", visual: "view" };

/**
 * What each way in says. `tile` is the colour behind the icon and `wash` the tint of each card's picture, both from the tokens the page already
 * uses for that mode (Content is amber, Dev green, Design blue); sharing has no mode of its own, so it is ink.
 */
const modes: Record<WelcomeMode, { title: string; line: string; icon: ReactNode; tile: string; wash: string; cards: Card[] }> = {
  copy: {
    title: "Welcome to copywriting mode",
    line: "Write the words right in the prototype.",
    icon: <WriteIcon className="size-10" />,
    tile: "bg-[var(--content)] text-[var(--content-foreground)]",
    wash: "bg-[var(--content-muted)]",
    cards: [
      { title: "Edit copy in the design" },
      { title: "Open the doc for an overview" },
      { title: "See every breakpoint on canvas" },
    ],
  },
  review: {
    title: "Welcome to review mode",
    // A review shows who asked instead (see `request`).
    line: "Take a look and say what you think.",
    icon: <ReviewIcon className="size-10" />,
    tile: "bg-[var(--selection)] text-[var(--selection-foreground)]",
    wash: "bg-[var(--selection-muted)]",
    cards: [COMMENT, BREAKPOINTS, { title: "Scan the QR to preview on mobile", visual: "share" }],
  },
  dev: {
    title: "Welcome to dev mode",
    line: "Everything you need to build it.",
    icon: <CodeIcon className="size-10" />,
    tile: "bg-[var(--dev)] text-[var(--dev-foreground)]",
    wash: "bg-[var(--dev-muted)]",
    cards: [
      { title: "Follow the flows" },
      { title: "Inspect components" },
      { title: "Copy for your agent" },
    ],
  },
  share: {
    title: "Welcome to the studio",
    line: "A look at the prototype, while it's still being made.",
    // The studio's star, not a glyph: the tile is plain.
    icon: <img src="/studio-mark.png" alt="" className="size-12" />,
    tile: "bg-surface-inset",
    wash: "bg-accent-muted",
    cards: [COMMENT, BREAKPOINTS, { title: "Scan the QR to preview on mobile", visual: "share" }],
  },
};

const nothing = () => undefined;

/** A card's picture: the page's own pin, view menu, and Open button with its menu, drawn as they are and out of reach, smaller to fit the card. */
function Visual({ kind }: { kind?: Card["visual"] }) {
  if (!kind) return null;
  const menu = "rounded-[var(--r-popover)] border border-border bg-surface-elevated shadow-floating";
  return (
    <div inert aria-hidden className="flex items-center justify-center">
      {kind === "pin" ? (
        <div className="shrink-0 scale-150">
          <PinFace name="Sam" />
        </div>
      ) : kind === "view" ? (
        <div className={`${menu} w-72 shrink-0 scale-75 p-1`}>
          <ViewControls device={DEFAULT_DEVICE} zoom={1} fit={false} fitted={null} inApp={IN_APPS[0]} onInApp={nothing} onDevice={nothing} onZoom={nothing} onFit={nothing} onDone={nothing} sizing={false} />
        </div>
      ) : (
        <div className="flex shrink-0 scale-75 flex-col items-center gap-2">
          <IconButton label="Open the prototype" tooltip={false}>
            <ExternalIcon />
          </IconButton>
          <div className={`${menu} w-56 p-1.5`}>
            <OpenMenuBody href="#" qr={{}} quiet />
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * The first thing somebody sees on a link: a welcome, then, with Continue, three things to know. The same dialog for every way in; only the
 * words, the icon and the colour change. It is let go of with the last button, or by leaving it, and what that does is the page's.
 *
 * `request` makes the welcome's line the review's own (who asked, and by when). `steps={false}` is the welcome alone, for a phone, where the
 * cards are about a keyboard and a window.
 */
export function WelcomeModal({
  open,
  mode,
  request,
  steps = true,
  onContinue,
}: {
  open: boolean;
  mode: WelcomeMode;
  request?: ReviewRequest;
  steps?: boolean;
  onContinue: () => void;
}) {
  const [step, setStep] = useState(0);
  // Opened again, it starts from the welcome.
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setStep(0);
  }
  const { line, icon, tile, wash, cards } = modes[mode];
  const { title } = modes[mode];

  return (
    <MotionStepModal
      open={open}
      onClose={onContinue}
      label={title}
      step={step}
      hug
      className={`transition-[max-width] duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${step === 1 ? "!max-w-[var(--modal-welcome-width)]" : ""}`}
    >
      {[
        <form key="welcome" onSubmit={(event) => event.preventDefault()} style={{ "--welcome-wait": "calc(var(--layer-enter-duration) / 2)", "--welcome-stagger": "var(--welcome-modal-stagger)" } as CSSProperties} className="flex h-full flex-col gap-6 px-10 py-4">
          <div data-step-body className="flex min-h-0 flex-1 flex-col items-center justify-center gap-6 text-center">
            <span aria-hidden style={{ "--i": 0 } as CSSProperties} className={`welcome-in grid size-20 place-items-center rounded-[var(--r-tile)] ${tile}`}>
              {icon}
            </span>
            <div className="flex flex-col items-center gap-2">
              <h2 style={{ "--i": 1 } as CSSProperties} className="welcome-in text-balance text-32 font-medium tracking-[var(--tracking-tight)]">
                <WelcomeTitle mode={mode} text={title} />
              </h2>
              {request ? (
                <p style={{ "--i": 3 } as CSSProperties} className="welcome-in flex flex-wrap items-center justify-center gap-x-1.5 gap-y-1 text-16 text-foreground-muted">
                  <UserAvatar name={request.by} className="size-5" />
                  <span>
                    {request.by} has requested your feedback
                    {request.due ? ` by ${dueLabel(request.due, request.dueBy)}` : ""}.
                  </span>
                </p>
              ) : (
                <p style={{ "--i": 3 } as CSSProperties} className="welcome-in text-16 text-foreground-muted">{line}</p>
              )}
            </div>
          </div>
          <div data-step-fixed style={{ "--i": 4 } as CSSProperties} className="welcome-in flex justify-center">
            <Button variant="primary" onClick={steps ? () => setStep(1) : onContinue}>
              Continue
            </Button>
          </div>
        </form>,
        <ModalStep
          key="how"
          title="How it works"
          centered
          className="min-w-[var(--modal-welcome-content)]"
          footer={
            <div className="flex w-full justify-center">
              <Button variant="primary" onClick={onContinue}>
                Got it
              </Button>
            </div>
          }
        >
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {cards.map((card) => (
              <li key={card.title} className="flex min-w-0 flex-col gap-4 rounded-[var(--r-group)] border border-border p-4">
                {/* The picture that shows it: the real thing, or, until there is one, a tinted box. The tint is half strength, so the picture stands out of it. */}
                <div aria-hidden className="relative flex aspect-[4/3] items-center justify-center overflow-hidden rounded-[var(--r-lg)]">
                  <span className={`absolute inset-0 opacity-50 ${wash}`} />
                  <div className="relative shrink-0">
                    <Visual kind={card.visual} />
                  </div>
                </div>
                <h3 className="text-balance text-center text-16 font-medium">{card.title}</h3>
              </li>
            ))}
          </ul>
        </ModalStep>,
      ]}
    </MotionStepModal>
  );
}
