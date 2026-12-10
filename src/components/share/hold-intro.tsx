"use client";

import { Button } from "@/components/ui/button";

import { AboutSheet } from "./about-sheet";

/** How to use a prototype on a phone, said once per device: a hand pressing, and what a press and hold does there (`does`). */
export function HoldIntro({ open, onClose, does }: { open: boolean; onClose: () => void; does: string }) {
  return (
    <AboutSheet open={open} onClose={onClose} label="Press and hold anywhere">
      <div className="flex flex-col items-center gap-6 pb-2 text-center">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-[4.5rem] text-foreground">
          <path d="M22 14a8 8 0 0 1-8 8" />
          <path d="M18 11v-1a2 2 0 0 0-2-2a2 2 0 0 0-2 2" />
          <path d="M14 10V9a2 2 0 0 0-2-2a2 2 0 0 0-2 2v1" />
          <path d="M10 9.5V4a2 2 0 0 0-2-2a2 2 0 0 0-2 2v10" />
          <path d="M18 11a2 2 0 1 1 4 0v3a8 8 0 0 1-8 8h-2c-2.8 0-4.5-.86-5.99-2.34l-3.6-3.6a2 2 0 0 1 2.83-2.82L7 15" />
        </svg>
        <div className="flex flex-col gap-1">
          <h2 className="text-24 font-medium tracking-[var(--tracking-tight)]">Press and hold anywhere</h2>
          <p className="text-16 text-foreground-muted">{does}</p>
        </div>
        <Button variant="primary" className="w-full" onClick={onClose}>
          Done
        </Button>
      </div>
    </AboutSheet>
  );
}

/**
 * Whether to say it now: once per device for `key`, a moment after the prototype is there (`on`). Marked as seen when it shows, not
 * before: a development build runs effects twice, and the first must not use it up.
 */
export function onceAfter(key: string, show: () => void, wait = 800) {
  try {
    if (localStorage.getItem(key)) return () => {};
  } catch {
    return () => {};
  }
  const timer = window.setTimeout(() => {
    try {
      localStorage.setItem(key, "1");
    } catch {
      // Shown again next time without storage.
    }
    show();
  }, wait);
  return () => window.clearTimeout(timer);
}
