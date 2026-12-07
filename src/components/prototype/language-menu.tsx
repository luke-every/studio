"use client";

import { useState } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { ChevronDownIcon, GlobeIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";
import { LANGUAGES } from "@/lib/languages";
import { setLanguage, useLanguage } from "@/lib/use-language";

/** The language the prototype is shown in: a globe, and the language it is in now. Choosing one loads the page again in it. */
export function LanguageMenu() {
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  return (
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      align="center"
      className="w-44"
      trigger={
        <IconButton onClick={() => setOpen((value) => canHover() || !value)} aria-haspopup="menu" aria-expanded={open} aria-label={`Language, ${LANGUAGES.find((one) => one.id === language)?.name}`}>
          <GlobeIcon className="size-4" />
          <span className="uppercase">{language}</span>
          <ChevronDownIcon className="size-3.5 text-foreground-subtle" />
        </IconButton>
      }
    >
      <div role="menu" className="flex flex-col p-1.5">
        {LANGUAGES.map((one) => (
          <button
            key={one.id}
            type="button"
            role="menuitemradio"
            aria-checked={one.id === language}
            onClick={() => {
              setLanguage(one.id);
              setOpen(false);
            }}
            className={`${menuItem} justify-between ${one.id === language ? "text-foreground" : "text-foreground-muted"}`}
          >
            {one.name}
            <span className="text-11 uppercase text-foreground-subtle">{one.id}</span>
          </button>
        ))}
      </div>
    </MotionPopover>
  );
}

/**
 * The language while editing copy: English and German side by side, the two most used, and the others under an ellipsis. Edits are saved into the language
 * shown, so it can't change while there are edits not yet saved (`locked`).
 */
export function LanguageToggle({ locked }: { locked: boolean }) {
  const language = useLanguage();
  const [open, setOpen] = useState(false);
  const other = LANGUAGES.slice(2);
  const inOther = other.some((one) => one.id === language);
  const segment = (on: boolean) =>
    `inline-flex h-8 min-w-9 items-center justify-center rounded-[var(--r-full)] px-3 text-12 font-medium uppercase transition-colors duration-[var(--dur-fast)] ease-[var(--curve-standard)] disabled:opacity-40 ${on ? "bg-surface-inset text-foreground ring-1 ring-border-strong" : "text-foreground-muted hover:bg-surface-hover hover:text-foreground"}`;
  return (
    <div role="radiogroup" aria-label="Language to edit" title={locked ? "Saving first. The language can change once the edits are written." : undefined} className="inline-flex items-center gap-0.5 rounded-[var(--r-full)] border border-border bg-surface p-0.5">
      {LANGUAGES.slice(0, 2).map((one) => (
        <button key={one.id} type="button" role="radio" aria-checked={language === one.id} disabled={locked} onClick={() => setLanguage(one.id)} className={segment(language === one.id)}>
          {one.id}
        </button>
      ))}
      <MotionPopover
        open={open}
        onClose={() => setOpen(false)}
        onOpen={() => setOpen(true)}
        align="end"
        className="w-40"
        trigger={
          <button type="button" aria-haspopup="menu" aria-expanded={open} aria-label="More languages" disabled={locked} onClick={() => setOpen((value) => canHover() || !value)} className={segment(inOther)}>
            {inOther ? language : <GlobeIcon className="size-4" />}
          </button>
        }
      >
        <div role="menu" className="flex flex-col p-1.5">
          {other.map((one) => (
            <button
              key={one.id}
              type="button"
              role="menuitemradio"
              aria-checked={one.id === language}
              onClick={() => {
                setLanguage(one.id);
                setOpen(false);
              }}
              className={`${menuItem} justify-between ${one.id === language ? "text-foreground" : "text-foreground-muted"}`}
            >
              {one.name}
              <span className="text-11 uppercase text-foreground-subtle">{one.id}</span>
            </button>
          ))}
        </div>
      </MotionPopover>
    </div>
  );
}
