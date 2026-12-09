"use client";

import { LivePreview } from "@/components/home/live-preview";
import { CheckMark } from "@/components/ui/check-mark";

import type { ReviewChoice } from "./use-review-choices";

/**
 * A version's variations to choose from, each as the running prototype with its name (see `useReviewChoices`). With one there is nothing to choose:
 * it is shown on its own. `chosen` are their setups.
 */
export function VariationCards({ url, ready, choices, chosen, onChange }: { url: string | undefined; ready: boolean; choices: ReviewChoice[]; chosen: string[]; onChange: (next: string[]) => void }) {
  const several = choices.length > 1;
  if (!ready)
    return (
      <div aria-label="Loading variations" className="grid grid-cols-2 gap-3">
        {[0, 1].map((index) => (
          <div key={index} className="pulse-soft aspect-[3/4] rounded-[var(--r-md)] border border-border bg-surface-inset" />
        ))}
      </div>
    );
  return (
    <div role="group" aria-label="Variations" className="grid grid-cols-2 gap-3">
      {choices.map((one) => {
        const on = several ? chosen.includes(one.setup) : true;
        return (
          <button
            key={`${url}:${one.setup || "baseline"}`}
            type="button"
            role="checkbox"
            aria-checked={on}
            disabled={!several}
            onClick={() => onChange(chosen.includes(one.setup) ? chosen.filter((was) => was !== one.setup) : [...chosen, one.setup])}
            className={`group flex flex-col overflow-hidden rounded-[var(--r-md)] border text-left transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] focus-visible:border-border-strong focus-visible:outline-none ${on && several ? "border-border-strong" : "border-border"} ${several ? "hover:bg-[var(--control-hover)]" : "col-span-2 mx-auto w-1/2"}`}
          >
            <span className="relative block aspect-[3/4] w-full overflow-hidden border-b border-border bg-surface-inset">
              {url ? <LivePreview src={`${url}${one.setup ? `?${one.setup}` : ""}`} title={one.label} /> : null}
              {several ? <CheckMark on={on} solid className="absolute right-2 top-2 size-5" /> : null}
            </span>
            <span className="truncate px-2.5 py-2 text-14">{one.label}</span>
          </button>
        );
      })}
    </div>
  );
}
