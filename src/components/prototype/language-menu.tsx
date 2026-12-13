"use client";

import { useState } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { ChevronDownIcon, GlobeIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";
import { Toggle } from "@/components/ui/toggle";
import { LANGUAGES, type LanguageId } from "@/lib/languages";
import { setLanguage as setOwn, useLanguage } from "@/lib/use-language";

/** The language the prototype is shown in: a globe, and the language it is in now. Choosing one loads the page again in it. */
export function LanguageMenu({ value, onChange, only }: { value?: LanguageId; onChange?: (language: LanguageId) => void; only?: readonly string[] } = {}) {
  const own = useLanguage();
  const language = value ?? own;
  const choose = onChange ?? setOwn;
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
          {/* From a tablet down there is no room for it: the code says it. */}
          <GlobeIcon className="size-4 max-lg:hidden" />
          <span className="uppercase">{language}</span>
          <ChevronDownIcon className="size-3.5 text-foreground-subtle" />
        </IconButton>
      }
    >
      <div role="menu" className="flex flex-col p-1.5">
        {LANGUAGES.filter((one) => !only || only.includes(one.id)).map((one) => (
          <button
            key={one.id}
            type="button"
            role="menuitemradio"
            aria-checked={one.id === language}
            onClick={() => {
              choose(one.id);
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
export function LanguageToggle({ locked, only, value, onChange }: { locked: boolean; /** Only these languages are offered (a request for translations names them). */ only?: readonly string[]; /** Controlled: the language this one chooses, and what to do when another is chosen. Left out, it is the page's own language. */ value?: LanguageId; onChange?: (language: LanguageId) => void }) {
  const own = useLanguage();
  const language = value ?? own;
  const setLanguage = onChange ?? setOwn;
  const [open, setOpen] = useState(false);
  const choices = only ? LANGUAGES.filter((one) => only.includes(one.id)) : LANGUAGES;
  const other = choices.slice(2);
  const inOther = other.some((one) => one.id === language);
  const shown = inOther ? [...choices.slice(0, 2), ...other.filter((one) => one.id === language)] : choices.slice(0, 2);
  return (
    <div title={locked ? "Saving first. The language can change once the edits are written." : undefined} inert={locked} className={`inline-flex items-center gap-2 transition-opacity duration-[var(--dur-standard)] ease-[var(--curve-standard)] ${locked ? "opacity-40" : ""}`}>
      <Toggle label="Language to edit" value={language} onChange={setLanguage} options={shown.map((one) => ({ id: one.id, label: one.id.toUpperCase(), showLabel: true }))} />
      {other.length ? (
      <MotionPopover
        open={open}
        onClose={() => setOpen(false)}
        onOpen={() => setOpen(true)}
        align="end"
        className="w-40"
        trigger={
          <IconButton label="More languages" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((value) => canHover() || !value)}>
            <GlobeIcon className="size-4" />
          </IconButton>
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
      ) : null}
    </div>
  );
}
