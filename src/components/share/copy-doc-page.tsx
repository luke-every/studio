"use client";

import { useEffect, useMemo, useState } from "react";

import { SharedCommentsContext } from "@/components/prototype/shared-comments";
import { LanguageMenu } from "@/components/prototype/language-menu";
import { isLanguage, languageName, type LanguageId } from "@/lib/languages";
import type { ContentLine } from "@/lib/content";
import { listSharedContent } from "@/lib/registry/actions";

import { Button } from "@/components/ui/button";
import { useUser } from "@/lib/use-user";

import { CopyDoc, useSharedCopy } from "./copy-doc";
import { useDocComments } from "./doc-comments";
import { sectionLink } from "@/lib/section-link";

/** How often the suggestions are read again, so the page is never far behind the writers. */
const LIVE_MS = 10_000;

/** What a reader sees for a line: the newest words anyone has suggested for it (drafts included), as one suggestion. */
const newest = (lines: ContentLine[]): ContentLine[] =>
  lines.map((line) => {
    const latest = line.options.filter((option) => option.text.trim() && option.text.trim() !== line.was.trim()).sort((a, b) => a.at.localeCompare(b.at)).at(-1);
    return { ...line, options: latest ? [{ ...latest, by: "" }] : [] };
  });

/** A version's copy document on its own, to read and comment on: the prototype's name and what it is, the sections, what each line says now, and what has been suggested. Nothing here changes but the comments. */
export function CopyDocPage(props: { token: string; slug: string; versionKey: string; name: string; description: string; versionLabel: string; languages: string[] }) {
  // Comments are read and left with the link's token, as on any shared page.
  return (
    <SharedCommentsContext.Provider value={{ token: props.token }}>
      <Page {...props} />
    </SharedCommentsContext.Provider>
  );
}

function Page({ token, slug, versionKey, name, description, versionLabel, languages }: { token: string; slug: string; versionKey: string; name: string; description: string; versionLabel: string; languages: string[] }) {
  const asked = useMemo(() => languages.filter(isLanguage), [languages]);
  const choices = useMemo(() => (asked.length ? ["en", ...asked] : []), [asked]);
  const [language, setLanguage] = useState<LanguageId>("en");
  const copy = useSharedCopy(token, true, language);
  const [lines, setLines] = useState<ContentLine[]>([]);
  const user = useUser();
  const comments = useDocComments({ slug, version: versionKey, by: user.name, language, active: true, onName: user.choose });

  useEffect(() => {
    let stale = false;
    const read = () =>
      void listSharedContent(token, language).then((result) => {
        if (!stale && result.ok) setLines(newest(result.value));
      });
    read();
    const timer = window.setInterval(read, LIVE_MS);
    return () => {
      stale = true;
      window.clearInterval(timer);
    };
  }, [token, language]);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[72rem] flex-col gap-8 px-5 py-8 sm:px-8 sm:py-12">
      <header className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-2">
          <h1 className="text-24 font-medium tracking-[var(--tracking-tight)] text-foreground">{name}</h1>
          {description ? <p className="max-w-[40rem] text-14 text-foreground-muted">{description}</p> : null}
          <p className="text-12 text-foreground-subtle">{versionLabel}</p>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {choices.length ? <LanguageMenu value={language} onChange={setLanguage} only={choices} /> : null}
          <Button href={`/s/${token}`}>Open prototype</Button>
        </div>
      </header>
      {copy.status === "ready" ? (
        // Keyed by language: another language is another set of columns.
        <div className="overflow-x-auto">
          <div className="min-w-[40rem]">
            <CopyDoc key={language} readOnly comments={comments} sectionLink={(section) => sectionLink(token, section.find)} language={choices.length && language !== "en" ? languageName(language) : null} sections={copy.sections} lines={lines} by="" focus={null} onFocusLine={() => undefined} onText={() => undefined} onLive={() => undefined} />
          </div>
        </div>
      ) : (
        <p className="text-14 text-foreground-subtle">{copy.status === "loading" ? "Loading the copy" : "This version has no copy to show."}</p>
      )}
    </main>
  );
}
