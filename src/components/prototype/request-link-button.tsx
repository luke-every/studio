"use client";

import { useState } from "react";

import { CheckIcon, LinkIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { useStudioActions } from "@/lib/data/studio-store";
import { writeClipboard } from "@/lib/clipboard";
import { publicOrigin } from "@/lib/public-origin";
import { requestLink } from "@/lib/registry/actions";

/**
 * Copies one person's personal link to a request, for sending by anything but Slack (mail, a message, a person who isn't in the workspace).
 * The link is made on the server, so the clipboard is handed a promise of it: Safari only lets a page write it straight from a tap.
 * Resolves once it is on the clipboard (a toast says when it could not be).
 */
export function useCopyLink(slug: string) {
  const { notify } = useStudioActions();
  return (kind: "review" | "copy", id: string, name: string) => {
    const link = requestLink(kind, slug, id, name).then((result) => {
      if (!result.ok) throw new Error(result.error);
      // Where the live address isn't known the link is a path, which is only good on this studio.
      return result.value.startsWith("/") ? `${publicOrigin()}${result.value}` : result.value;
    });
    return writeClipboard(link).then(
      () => true,
      (error: unknown) => (notify(error instanceof Error && error.message ? error.message : "Couldn't copy the link", true), false),
    );
  };
}

export function RequestLinkButton({ kind, slug, id, name }: { kind: "review" | "copy"; slug: string; id: string; name: string }) {
  const copyLink = useCopyLink(slug);
  const [copied, setCopied] = useState(false);

  const copy = () => {
    void copyLink(kind, id, name).then((ok) => {
      if (!ok) return;
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1500);
    });
  };

  return (
    <IconButton variant="ghost" size="sm" label={copied ? "Copied" : `Copy ${name}'s link`} tooltipAlign="end" onClick={copy}>
      {copied ? <CheckIcon className="size-3.5" /> : <LinkIcon className="size-3.5" />}
    </IconButton>
  );
}
