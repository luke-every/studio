"use client";

import { useState } from "react";

import { fieldClass } from "@/components/ui/dialog-form";

/** A design QA's page, in the Live list: the path (and query) the frame opens on, which the website's own links can't be typed into. */
export type QaPage = { value: string; onApply: (path: string) => void };

export const QA_PAGE_EVENT = "qa-page";
const pageKey = (slug: string) => `studio:qa-page:${slug}`;

/** The page a design QA was last opened on, on this machine. */
export function readQaPage(slug: string) {
  try {
    return localStorage.getItem(pageKey(slug)) ?? "";
  } catch {
    return "";
  }
}

export function writeQaPage(slug: string, path: string) {
  try {
    if (path) localStorage.setItem(pageKey(slug), path);
    else localStorage.removeItem(pageKey(slug));
  } catch {
    // Not kept: the page still changes for now.
  }
  window.dispatchEvent(new Event(QA_PAGE_EVENT));
}

export function QaPageRow({ value, onApply }: QaPage) {
  const [draft, setDraft] = useState(value);

  const apply = () => {
    let path = draft.trim();
    // A whole address pasted in (http://localhost:4101/en/…) is taken as its path and query.
    if (/^https?:\/\//i.test(path)) {
      try {
        const url = new URL(path);
        path = `${url.pathname}${url.search}`;
      } catch {
        // Left as typed.
      }
    }
    path = path && !path.startsWith("/") ? `/${path}` : path;
    setDraft(path);
    onApply(path);
  };

  return (
    <div className="flex flex-col gap-1 px-3 pb-2">
      <label htmlFor="qa-page" className="text-12 text-foreground-subtle">
        Page
      </label>
      <input
        id="qa-page"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === "Enter") apply();
        }}
        onBlur={() => draft !== value && apply()}
        placeholder="/en/quizzes/quiz-2?intro"
        className={`${fieldClass} h-8 w-full py-0 text-13`}
      />
    </div>
  );
}
