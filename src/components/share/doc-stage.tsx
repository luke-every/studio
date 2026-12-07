"use client";

import { useMemo, useState, type ReactNode } from "react";

import { LanguageMenu } from "@/components/prototype/language-menu";
import { Toggle } from "@/components/ui/toggle";
import type { LanguageId } from "@/lib/languages";
import { DEVICES, type Device } from "@/lib/phone";

const LARGE_PHONE: Device = DEVICES.find((one) => one.id === "iphone-14")!;

/**
 * What the prototype beside a document is set up with, in one place: it opens on the large phone every time (not remembered, and changed from the view menu for
 * as long as the page is open), has a Prototype | Canvas switch at the top left in place of the canvas button, a language menu in the middle that changes only the
 * prototype, and the canvas takes the same bar. Spread over the frame; with the document closed (`on` false) it hands back what the page already had.
 */
export function useDocStage({
  on,
  switcher = false,
  url,
  canvasOpen,
  onCanvasOpen,
  remembered,
}: {
  on: boolean;
  /** The Prototype | Canvas switch (and the bar that goes with it) for a page that is writing but has its document closed. */
  switcher?: boolean;
  url: string | null | undefined;
  canvasOpen: boolean;
  onCanvasOpen: (open: boolean) => void;
  /** The device the page keeps for itself, and how it is changed: what the frame uses when the document is closed. */
  remembered: { device: Device; onDevice: (device: Device) => void };
}) {
  const [device, onDevice] = useState<Device>(LARGE_PHONE);
  const [language, setLanguage] = useState<LanguageId>("en");
  const shown = useMemo(() => {
    if (!url || !on || language === "en") return url;
    const at = new URL(url, "http://studio.local");
    at.searchParams.set("lang", language);
    return url.startsWith("http")
      ? at.toString()
      : `${at.pathname}${at.search}${at.hash}`;
  }, [url, on, language]);

  const leading: ReactNode = on || switcher ? (
    <Toggle
      label="Show"
      value={canvasOpen ? "canvas" : "prototype"}
      onChange={(next) => onCanvasOpen(next === "canvas")}
      options={[
        { id: "prototype", label: "Prototype", showLabel: true },
        { id: "canvas", label: "Canvas", showLabel: true },
      ]}
    />
  ) : null;

  return {
    url: shown,
    device: on ? device : remembered.device,
    onDevice: on ? onDevice : remembered.onDevice,
    noCanvas: on || switcher,
    leading,
    // Whoever is writing copy has no language to pick: it is for reading a document that has translations.
    center: on && !switcher
      ? () => <LanguageMenu value={language} onChange={setLanguage} />
      : undefined,
  };
}
