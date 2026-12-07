"use client";

import { useSyncExternalStore } from "react";

import type { LanguageId } from "@/lib/languages";

/**
 * The language the prototype on screen is shown in, for this person on this page: English until they choose another. It is not remembered between visits
 * (a prototype is opened in English), and the frame loads the page again when it changes.
 */
let current: LanguageId = "en";
const listeners = new Set<() => void>();

export function setLanguage(next: LanguageId) {
  if (next === current) return;
  current = next;
  listeners.forEach((listener) => listener());
}

export const useLanguage = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    () => current,
    () => "en" as LanguageId,
  );
