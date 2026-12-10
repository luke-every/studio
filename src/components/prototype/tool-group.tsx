"use client";

import { useState, type ReactNode } from "react";

import { controlOn, IconButton } from "@/components/ui/button";

/** One thing a tool group offers: a tool to hold (it becomes the group's button), or an action to do once (`action`, the group's button stays as it was). */
export type ToolOption = { id: string; label: string; icon: ReactNode; shortcut?: string; action?: boolean };

/**
 * A button in the canvas's bar with more behind it, as Figma's are: the button holds the tool last chosen from the group, and pointing at it (or focus
 * inside it) opens the rest above it, each with its shortcut and a tick on the one in hand, as the sticky note's colours open. A bridge of padding joins
 * the two, so there is no delay to cross. Choosing one closes it until the pointer has left.
 */
export function ToolGroup({ options, current, active, onChoose, onActivate }: { options: ToolOption[]; current: string; active: boolean; /** Chosen from the menu. */ onChoose: (id: string) => void; /** The button itself pressed: the tool last chosen. */ onActivate: () => void }) {
  const [chosen, setChosen] = useState(false);
  const shown = options.find((option) => option.id === current) ?? options[0];
  const opens = chosen ? "" : "group-focus-within/tools:visible group-focus-within/tools:scale-100 group-focus-within/tools:opacity-100 group-hover/tools:visible group-hover/tools:scale-100 group-hover/tools:opacity-100";
  return (
    <div className="group/tools relative flex items-center" onPointerLeave={() => setChosen(false)}>
      <IconButton tooltip={false} label={shown.shortcut ? `${shown.label} (${shown.shortcut})` : shown.label} variant="ghost" aria-pressed={active} className={active ? controlOn : ""} onClick={onActivate}>
        {shown.icon}
      </IconButton>
      <div
        className={`invisible absolute bottom-full left-0 origin-bottom-left scale-90 pb-3 opacity-0 transition-[opacity,scale,visibility] duration-[var(--dur-standard)] ease-[var(--curve-standard)] motion-reduce:scale-100 motion-reduce:transition-opacity ${opens}`}
        style={{ zIndex: "var(--z-popover)" }}
      >
        <div role="menu" aria-label={`${shown.label} tools`} className="flex w-56 flex-col rounded-[var(--r-tile)] border border-border bg-surface-elevated p-1 shadow-floating">
          {options.map((option) => (
            <button
              key={option.id}
              type="button"
              role="menuitem"
              onClick={(event) => {
                setChosen(true);
                event.currentTarget.blur();
                onChoose(option.id);
              }}
              className={`flex h-8 items-center gap-2 rounded-[var(--r-control)] px-2 text-left text-11 transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] hover:bg-surface-inset ${option.id === current && !option.action ? "text-foreground" : "text-foreground-muted hover:text-foreground"}`}
            >
              <span aria-hidden className="grid size-4 shrink-0 place-items-center text-foreground">
                {option.id === current && !option.action ? "✓" : ""}
              </span>
              <span className="grid size-4 shrink-0 place-items-center">{option.icon}</span>
              <span className="flex-1">{option.label}</span>
              {option.shortcut ? <span className="text-foreground-subtle">{option.shortcut}</span> : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
