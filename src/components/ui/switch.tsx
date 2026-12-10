"use client";

import { useState } from "react";

/**
 * On or off. On is green with a tick on the knob; off is grey with a plain knob, so the state reads without knowing
 * which side means on. The tick is drawn when the switch is turned on, not when it is merely on as the page loads.
 */
export function Switch({ on, onChange, label }: { on: boolean; onChange: (next: boolean) => void; label?: string }) {
  const [pressed, setPressed] = useState(false);
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      onClick={() => {
        setPressed(true);
        onChange(!on);
      }}
      className={`flex h-6 w-10 shrink-0 items-center rounded-[var(--r-full)] p-0.5 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus-ring)] ${on ? "justify-end bg-success" : "justify-start bg-tile"}`}
    >
      <span className="grid size-5 place-items-center rounded-[var(--r-full)] bg-surface-elevated text-success shadow-[var(--elev-raised)]">
        {on ? (
          <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden className="size-3">
            <path d="m4 8.5 2.5 2.5L12 5.5" pathLength={1} className={pressed ? "tick-draw" : undefined} />
          </svg>
        ) : null}
      </span>
    </button>
  );
}
