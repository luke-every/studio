"use client";

import { useSyncExternalStore, type ReactNode } from "react";

import { InstagramBottomBar, InstagramTopBar, INSTAGRAM_BOTTOM, INSTAGRAM_TOP, INSTAGRAM_WIDTH } from "@/components/prototype/in-app-chrome";
import { PagedSheet, SheetChoice, SheetRow, SheetRows, type SheetPage } from "@/components/share/paged-sheet";
import { Button } from "@/components/ui/button";
import { LANGUAGES } from "@/lib/languages";
import { setLanguage, useLanguage } from "@/lib/use-language";

export type PhoneOpenedIn = "browser" | "instagram";

/** The screen's width, for drawing Instagram's bars (drawn 420 wide) at the phone's own size. */
function useScreenWidth() {
  return useSyncExternalStore(
    (listener) => {
      window.addEventListener("resize", listener);
      return () => window.removeEventListener("resize", listener);
    },
    () => window.innerWidth,
    () => INSTAGRAM_WIDTH,
  );
}

/**
 * The room Instagram's bars take on this phone, top and bottom, in screen pixels: the prototype is laid out between them, as it is
 * when someone opens it from an ad. None in the browser.
 */
export function usePhoneBars(openedIn: PhoneOpenedIn) {
  const k = useScreenWidth() / INSTAGRAM_WIDTH;
  return openedIn === "instagram" ? { top: INSTAGRAM_TOP * k, bottom: INSTAGRAM_BOTTOM * k, k } : { top: 0, bottom: 0, k };
}

/** Instagram's bars round the prototype, at the phone's size; they take no taps. */
export function PhoneBars({ openedIn }: { openedIn: PhoneOpenedIn }) {
  const { k } = usePhoneBars(openedIn);
  if (openedIn !== "instagram") return null;
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-[var(--z-raised)]">
      <div style={{ transform: `scale(${k})` }} className="absolute left-0 top-0 origin-top-left">
        <InstagramTopBar />
      </div>
      <div style={{ transform: `scale(${k})` }} className="absolute bottom-0 left-0 origin-bottom-left">
        <InstagramBottomBar compact={false} />
      </div>
    </div>
  );
}

const OPENED_IN: { id: PhoneOpenedIn; label: string }[] = [
  { id: "browser", label: "Browser" },
  { id: "instagram", label: "Instagram" },
];

/**
 * The studio's controls over a prototype opened full screen on a phone (`?phone=1`, from Live), opened by pressing and holding the
 * prototype: the same heading as a share page's, Close prototype and Reload, then a row for each thing that can be changed, each its
 * own page: where it is opened (the browser, Instagram's bars drawn round it, or Safari itself), its options, its language and version.
 */
export function PhoneControls({
  open,
  onClose,
  label,
  heading,
  onCloseProto,
  onReload,
  safariUrl,
  openedIn,
  onOpenedIn,
  options,
  optionsValue,
  languages,
  versions,
}: {
  open: boolean;
  onClose: () => void;
  label: string;
  heading: ReactNode;
  onCloseProto: () => void;
  onReload: () => void;
  safariUrl?: string;
  openedIn: PhoneOpenedIn;
  onOpenedIn: (next: PhoneOpenedIn) => void;
  /** The prototype's variants, pages and switches; null when it has none. */
  options: ReactNode;
  optionsValue?: string;
  /** Whether its language can be changed (a live version). */
  languages: boolean;
  /** Its versions, when there is more than one to choose. */
  versions?: { items: { id: string; label: string }[]; selected: string; onSelect: (id: string) => void };
}) {
  const language = useLanguage();
  const pages: Record<string, SheetPage> = {
    browser: {
      title: "Browser",
      body: (
        <>
          <SheetRows>
            {OPENED_IN.map((one) => (
              <SheetChoice key={one.id} label={one.label} on={openedIn === one.id} onClick={() => onOpenedIn(one.id)} />
            ))}
          </SheetRows>
          {safariUrl ? (
            <Button href={safariUrl} external className="w-full">
              Open in Safari
            </Button>
          ) : null}
        </>
      ),
    },
    language: {
      title: "Language",
      body: (
        <SheetRows>
          {LANGUAGES.map((one) => (
            <SheetChoice key={one.id} label={one.name} detail={one.id} on={language === one.id} onClick={() => setLanguage(one.id)} />
          ))}
        </SheetRows>
      ),
    },
    options: { title: "Options", body: <div className="flex flex-col gap-6">{options}</div> },
    ...(versions
      ? {
          version: {
            title: "Version",
            body: (
              <SheetRows>
                {versions.items.map((one) => (
                  <SheetChoice key={one.id} label={one.label} on={versions.selected === one.id} onClick={() => versions.onSelect(one.id)} />
                ))}
              </SheetRows>
            ),
          },
        }
      : {}),
  };

  return (
    <PagedSheet
      open={open}
      onClose={onClose}
      label={label}
      pages={pages}
      home={(go) => (
        <>
          {heading}
          <div className="grid grid-cols-2 gap-2">
            <Button onClick={onCloseProto}>Close prototype</Button>
            <Button
              onClick={() => {
                onClose();
                onReload();
              }}
            >
              Reload
            </Button>
          </div>
          <SheetRows>
            <SheetRow label="Browser" value={OPENED_IN.find((one) => one.id === openedIn)?.label} onClick={() => go("browser")} />
            {options ? <SheetRow label="Options" value={optionsValue} onClick={() => go("options")} /> : null}
            {languages ? <SheetRow label="Language" value={LANGUAGES.find((one) => one.id === language)?.name} onClick={() => go("language")} /> : null}
            {versions ? <SheetRow label="Version" value={versions.items.find((one) => one.id === versions.selected)?.label} onClick={() => go("version")} /> : null}
          </SheetRows>
        </>
      )}
    />
  );
}
