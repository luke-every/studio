import Link from "next/link";
import type { ButtonHTMLAttributes, ReactNode } from "react";

import { Tip } from "./tip";

/**
 * The studio's buttons. Every one is a pill, so a screen of them reads as one
 * family; the only choices are how much it asks for.
 *
 *   primary    the thing you came to do — solid, dark
 *   secondary  everything else — white, with a frame
 *   ghost      (icon buttons only) no fill until hovered, for chrome like the nav
 */
const base =
  "inline-flex shrink-0 items-center justify-center rounded-[var(--r-full)] text-14 font-medium transition-[color,background-color,border-color,opacity,transform] duration-[var(--dur-fast)] ease-[var(--curve-standard)] active:scale-[var(--press-scale)] motion-reduce:active:scale-100 disabled:opacity-40";

const look = {
  primary: "bg-accent text-accent-foreground hover:bg-accent-hover",
  destructive: "bg-destructive text-destructive-foreground hover:opacity-90",
  positive: "bg-success text-success-foreground hover:opacity-90",
  secondary: "border border-border bg-surface text-foreground hover:bg-[var(--control-hover)]",
  ghost: "text-foreground-muted hover:bg-surface-hover hover:text-foreground",
} as const;

type Look = keyof typeof look;

/**
 * The look of every control on a prototype's page: the icon buttons, the
 * dropdown triggers, the links. One height, radius, padding and frame, with an
 * icon, a label, or both inside, so a row of them reads as one set.
 */
const controlBase =
  "inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap text-14 font-medium transition-[color,background-color,border-color,opacity,transform] duration-[var(--dur-fast)] ease-[var(--curve-standard)] active:scale-[var(--press-scale)] motion-reduce:active:scale-100 disabled:opacity-40";

/** The two sizes of control: the one on a prototype's page, and a mini one for inside a list or a card. */
const controlSize = {
  // Larger where the page is touched (a tablet), as a finger needs more than a pointer.
  md: "h-9 min-w-10 rounded-[var(--r-control)] px-3 sm:pointer-coarse:h-11 sm:pointer-coarse:min-w-12 sm:pointer-coarse:px-4",
  // Corners scale down with it, so a mini one stays a rounded rectangle and doesn't turn into a circle.
  sm: "h-7 min-w-8 rounded-[var(--r-xl)] px-2",
} as const;

/** For a control that is not a button, such as a version with nothing to choose. */
export const barControl = `${controlBase} ${controlSize.md} border border-border bg-surface text-foreground`;

/** The same for Content mode, which has a colour of its own (see `--content`). */
export const controlContent = "!border-transparent !bg-[var(--content)] !text-[var(--content-foreground)] hover:!bg-[var(--content)] hover:!brightness-95";

/** What a control looks like while it is switched on. */
export const controlOn = "!border-transparent !bg-accent !text-accent-foreground hover:!bg-accent-hover";

/** A loading button keeps its label's room, invisible, with a spinner turning over it, so it never changes size. */
function Spinner() {
  return (
    <span aria-hidden className="spin absolute left-1/2 top-1/2 -ml-2 -mt-2 size-4">
      <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" className="block size-full">
        <path d="M8 2.5a5.5 5.5 0 1 0 5.5 5.5" />
      </svg>
    </span>
  );
}

type Props = {
  /** `destructive` is a primary button for something that can't be taken back. */
  variant?: "primary" | "secondary" | "destructive" | "positive";
  /** Renders a link instead, to an address in the studio or (with `external`) outside it. */
  href?: string;
  external?: boolean;
  /** Before the label. */
  icon?: ReactNode;
  /** Working on it: a spinner turns over the label and the button can't be pressed again. */
  loading?: boolean;
  children: ReactNode;
  className?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children">;

export function Button({ variant = "secondary", href, external, icon, loading, children, className, ...rest }: Props) {
  const classes = `${base} ${look[variant]} h-10 gap-2 px-5 ${className ?? ""}`;
  const content = (
    <span className="relative inline-flex items-center gap-2">
      <span className={`inline-flex items-center gap-2 ${loading ? "invisible" : ""}`}>
        {icon}
        {children}
      </span>
      {loading ? <Spinner /> : null}
    </span>
  );

  if (href && external) {
    return (
      <a href={href} target="_blank" rel="noreferrer" className={classes}>
        {content}
      </a>
    );
  }
  if (href) {
    return (
      <Link href={href} className={classes}>
        {content}
      </Link>
    );
  }
  return (
    <button type="button" className={classes} {...rest} disabled={rest.disabled || loading} aria-busy={loading || undefined}>
      {content}
    </button>
  );
}

/**
 * The control used across a prototype's page. Put an icon, a label, or both
 * in `children`. `label` names it for assistive tech and, when there is no
 * text beside the icon, says what it is on hover or focus, in a small label
 * underneath.
 */
export function IconButton({
  label,
  variant = "secondary",
  size = "md",
  href,
  external,
  tooltipAlign = "center",
  tooltipSide = "below",
  tooltip = true,
  loading,
  children,
  className,
  ...rest
}: {
  label?: string;
  /** Working on it: a spinner turns over the content. */
  loading?: boolean;
  variant?: Extract<Look, "primary" | "secondary" | "ghost">;
  /** `sm` is the mini one, for a control inside a list row or a card. */
  size?: keyof typeof controlSize;
  href?: string;
  external?: boolean;
  tooltipAlign?: "start" | "center" | "end";
  /** Above it, for a control at the bottom of the window. */
  tooltipSide?: "below" | "above";
  /** Whether `label` also shows on hover. Off for a button whose hover already opens something; it is still the accessible name. */
  tooltip?: boolean;
  children: ReactNode;
  className?: string;
} & Omit<ButtonHTMLAttributes<HTMLButtonElement>, "className" | "children" | "aria-label">) {
  const classes = `${controlBase} ${controlSize[size]} ${look[variant]} ${className ?? ""}`;

  const control = (
    <>
      {href && external ? (
        <a href={href} target="_blank" rel="noreferrer" aria-label={label} className={`${classes} peer`}>
          {children}
        </a>
      ) : href ? (
        <Link href={href} aria-label={label} className={`${classes} peer`}>
          {children}
        </Link>
      ) : (
        <button type="button" aria-label={label} aria-busy={loading || undefined} className={`${classes} peer`} {...rest}>
          <span className="relative inline-flex items-center gap-1.5">
            <span className={`inline-flex items-center gap-1.5 ${loading ? "invisible" : ""}`}>{children}</span>
            {loading ? <Spinner /> : null}
          </span>
        </button>
      )}
    </>
  );

  // Without a label to show it is only the anchor the control hangs from.
  return label && tooltip ? (
    <Tip label={label} side={tooltipSide} align={tooltipAlign}>
      {control}
    </Tip>
  ) : (
    <span className="group/tip relative inline-flex">{control}</span>
  );
}
