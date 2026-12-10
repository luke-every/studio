"use client";

import { motion, useReducedMotion } from "motion/react";
import type { ComponentProps, ReactNode } from "react";

import { duration, easing } from "@/lib/motion/tokens";
import type { InApp } from "@/lib/phone";

/**
 * The bars of the app a phone preview is opened inside, drawn as they are on a phone (`public/inapp`, from the design
 * files' frames) so the page reads as it does to someone arriving from an ad. Drawn at the width the design was (`app.width`)
 * and scaled to the phone; they take no taps and sit over the page's top and bottom edges.
 */
export function InAppChrome({
  app,
  k,
  edge,
  height,
  compact,
  minimized,
}: {
  app: InApp;
  /** Screen pixels per pixel of the drawing. */ k: number;
  edge: "top" | "bottom";
  /** How tall this bar is, in the drawing. */ height: number;
  /** A phone with a home button: a short status bar, no home-indicator strip. */ compact: boolean;
  /** Safari's bar shrunk to a pill, as it is once the page is scrolled down. */ minimized: boolean;
}) {
  if (app.id === "none") return null;
  return (
    <div
      aria-hidden
      style={{ width: app.width, height, transform: `scale(${k})` }}
      className={`pointer-events-none absolute inset-x-0 z-[var(--z-raised)] font-sans transition-[height] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:transition-none ${edge === "top" ? "top-0 origin-top-left" : "bottom-0 origin-bottom-left"}`}
    >
      {app.id === "instagram" ? (
        <Instagram edge={edge} compact={compact} />
      ) : (
        <Safari edge={edge} compact={compact} minimized={minimized} />
      )}
    </div>
  );
}

/** Instagram's own browser, drawn in its colours: a status bar, then its bar with close, the address and more; its toolbar at the foot. */
function Instagram({ edge, compact }: { edge: "top" | "bottom"; compact: boolean }) {
  return (
    <div className="absolute inset-0 bg-inapp-chrome">
      {edge === "top" ? (
        <>
          <div className={`absolute left-0 ${compact ? "top-[20px]" : "top-[60px]"}`}>
            <InstagramTopBar />
          </div>
          <Status clock="text-inapp-chrome-foreground" icons="/inapp/status.svg" compact={compact} />
        </>
      ) : (
        <div className="absolute bottom-0 left-0">
          <InstagramBottomBar compact={compact} />
        </div>
      )}
    </div>
  );
}

/** Instagram's bars are drawn this wide; scale them to the screen. */
export const INSTAGRAM_WIDTH = 420;
/** How tall its top bar is, under the status bar, and its toolbar, with and without the home indicator's strip. */
export const INSTAGRAM_TOP = 57;
export const INSTAGRAM_BOTTOM = 89;
export const INSTAGRAM_BOTTOM_COMPACT = 55;

const round = "absolute grid size-[44px] place-items-center rounded-[var(--r-full)] bg-inapp-chrome-button text-inapp-chrome-foreground";
const line = { fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round" as const, strokeLinejoin: "round" as const };

/** Close, the address with its lock and "Instagram" under it, and more. */
export function InstagramTopBar() {
  return (
    <div style={{ width: INSTAGRAM_WIDTH, height: INSTAGRAM_TOP }} className="relative bg-inapp-chrome font-sans">
      <span className={`${round} left-[16px] top-[8px]`}>
        <svg viewBox="0 0 24 24" className="size-[20px]" {...line}>
          <path d="M5 5l14 14M19 5L5 19" />
        </svg>
      </span>
      <div className="absolute inset-x-[72px] top-[9px] flex flex-col items-center">
        <span className="flex h-[20px] items-center gap-[4px] text-[14px] font-semibold tracking-[-0.2px] text-inapp-chrome-foreground">
          <svg viewBox="0 0 12 14" className="h-[12px] w-[10px]" fill="currentColor" aria-hidden>
            <path d="M3 6V4a3 3 0 0 1 6 0v2h.5A1.5 1.5 0 0 1 11 7.5v5A1.5 1.5 0 0 1 9.5 14h-7A1.5 1.5 0 0 1 1 12.5v-5A1.5 1.5 0 0 1 2.5 6H3Zm1.5 0h3V4a1.5 1.5 0 0 0-3 0v2Z" />
          </svg>
          every-foods.com
        </span>
        <span className="h-[18px] text-[12px] leading-[18px] text-inapp-chrome-muted">Instagram</span>
      </div>
      <span className={`${round} right-[16px] top-[8px]`}>
        <svg viewBox="0 0 24 24" className="size-[20px]" fill="currentColor">
          <circle cx="6" cy="12" r="1.6" />
          <circle cx="12" cy="12" r="1.6" />
          <circle cx="18" cy="12" r="1.6" />
        </svg>
      </span>
    </div>
  );
}

/** Back and forward (nothing to go to yet), share, the speed of the page, and reload. */
export function InstagramBottomBar({ compact }: { compact: boolean }) {
  const button = "grid size-[48px] place-items-center rounded-[var(--r-full)] bg-inapp-chrome-button";
  return (
    <div
      style={{ width: INSTAGRAM_WIDTH, height: compact ? INSTAGRAM_BOTTOM_COMPACT : INSTAGRAM_BOTTOM }}
      className={`flex items-start justify-between bg-inapp-chrome px-[19.5px] text-inapp-chrome-foreground ${compact ? "pt-[4px]" : "pt-[13px]"}`}
    >
      <span className={`${button} text-inapp-chrome-dim`}>
        <svg viewBox="0 0 24 24" className="size-[22px]" {...line}>
          <path d="M15 5l-7 7 7 7" />
        </svg>
      </span>
      <span className={`${button} text-inapp-chrome-dim opacity-60`}>
        <svg viewBox="0 0 24 24" className="size-[22px]" {...line}>
          <path d="M9 5l7 7-7 7" />
        </svg>
      </span>
      <span className={button}>
        <svg viewBox="0 0 24 24" className="size-[22px]" {...line}>
          <path d="M21 4L3 10.5l7 2.5 2.5 7L21 4ZM10 13l4-4" />
        </svg>
      </span>
      <span className={button}>
        <svg viewBox="0 0 24 24" className="size-[22px]" {...line}>
          <path d="M12 4a8 8 0 1 0 8 8" strokeDasharray="2 3" />
          <path d="M12 4a8 8 0 0 1 8 8M12 12l4-4" />
        </svg>
      </span>
      <span className={button}>
        <svg viewBox="0 0 24 24" className="size-[22px]" {...line}>
          <path d="M5 12a7 7 0 1 0 2.1-5" />
          <path d="M5 4v4h4" />
        </svg>
      </span>
    </div>
  );
}

/** The clock and the signal, wifi and battery, in a 60px bar. */
function Status({
  clock,
  icons,
  compact,
}: {
  clock: string;
  icons: string;
  compact: boolean;
}) {
  // With a home button the clock is centred in a 20px bar and the icons are smaller, at its end.
  return (
    <>
      <span
        className={`absolute text-center font-bold ${compact ? "left-1/2 top-[3px] w-[60px] -translate-x-1/2 text-[12px] leading-[14px] tracking-[-0.2px]" : "left-[74.7px] top-[21px] w-[118px] -translate-x-1/2 text-[16.5px] tracking-[-0.39px]"} ${clock}`}
      >
        9:41
      </span>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        alt=""
        src={icons}
        className={`absolute ${compact ? "right-[8px] top-[4px] h-[9px] w-[54px]" : "right-[34px] top-[24.5px] h-[12.6px] w-[75.7px]"}`}
      />
    </>
  );
}

/** One of Safari's round glass buttons, or its address pill. */
function Glass({
  className,
  children,
  ...motionProps
}: { className: string; children: ReactNode } & Omit<
  ComponentProps<typeof motion.div>,
  "className" | "children"
>) {
  return (
    <motion.div
      {...motionProps}
      className={`absolute bottom-0 flex items-center justify-center rounded-[24px] border-[0.5px] border-[color-mix(in_oklab,var(--inapp-light-foreground)_10%,transparent)] bg-[color-mix(in_oklab,var(--inapp-light)_88%,transparent)] text-inapp-light-foreground shadow-[0_2px_40px_color-mix(in_oklab,var(--inapp-light-foreground)_10%,transparent)] backdrop-blur-[12px] ${className}`}
    >
      {children}
    </motion.div>
  );
}

function Safari({
  edge,
  compact,
  minimized,
}: {
  edge: "top" | "bottom";
  compact: boolean;
  minimized: boolean;
}) {
  if (edge === "top") {
    return (
      <div className="absolute inset-0 bg-inapp-light">
        <Status
          clock="text-inapp-light-foreground"
          icons="/inapp/status-dark.svg"
          compact={compact}
        />
      </div>
    );
  }
  return <SafariBar compact={compact} minimized={minimized} />;
}

/**
 * Safari's bar at the foot, under the page. Two states of the same things, not two bars: the address pill is one pill
 * that narrows and shortens into the small one (its text and icons following), and the back and tabs buttons
 * slide in beneath it and away. It runs on the same time and curve as the page area growing around it.
 */
function SafariBar({
  compact,
  minimized,
}: {
  compact: boolean;
  minimized: boolean;
}) {
  const reduced = useReducedMotion();
  const transition = reduced
    ? { duration: 0 }
    : {
        duration: duration.standard,
        ease: [...easing.standard] as [number, number, number, number],
      };
  const full = compact ? 10 : 34;
  const small = compact ? 10 : 18;
  return (
    <div className="absolute inset-0 bg-inapp-light">
      <Glass
        className="left-[40px] h-12 w-12"
        style={{ bottom: full }}
        animate={
          minimized
            ? { opacity: 0, scale: 0.5, x: 72 }
            : { opacity: 1, scale: 1, x: 0 }
        }
        transition={transition}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="size-6"
        >
          <path d="M14.5 5.5 8 12l6.5 6.5" />
        </svg>
      </Glass>
      <Glass
        className="w-[218px]"
        animate={
          minimized
            ? { left: 148.5, width: 96, height: 28, bottom: small }
            : { left: 98, width: 218, height: 48, bottom: full }
        }
        initial={false}
        transition={transition}
      >
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <motion.img
          alt=""
          src="/inapp/safari-menu.svg"
          animate={{ opacity: minimized ? 0 : 1 }}
          transition={transition}
          className="absolute left-[14px] top-1/2 h-[11.8px] w-[16.3px] -translate-y-1/2"
        />
        <motion.span
          animate={
            minimized
              ? { fontSize: 12, letterSpacing: 0.12 }
              : { fontSize: 17, letterSpacing: -0.45 }
          }
          transition={transition}
          className="whitespace-nowrap font-medium"
        >
          every-foods.com
        </motion.span>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <motion.img
          alt=""
          src="/inapp/safari-reload.svg"
          animate={{ opacity: minimized ? 0 : 1 }}
          transition={transition}
          className="absolute right-[12.7px] top-1/2 h-[18px] w-[14.8px] -translate-y-1/2"
        />
      </Glass>
      <Glass
        className="left-[326px] h-12 w-12"
        style={{ bottom: full }}
        animate={
          minimized
            ? { opacity: 0, scale: 0.5, x: -72 }
            : { opacity: 1, scale: 1, x: 0 }
        }
        transition={transition}
      >
        <svg
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.6"
          strokeLinejoin="round"
          className="size-6"
        >
          <rect x="8" y="8" width="11" height="11" rx="2.5" />
          <path d="M16 5.5H7.5a2 2 0 0 0-2 2V16" strokeLinecap="round" />
        </svg>
      </Glass>
    </div>
  );
}
