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
 */
export function RequestLinkButton({ kind, slug, id, name }: { kind: "review" | "copy"; slug: string; id: string; name: string }) {
  const { notify } = useStudioActions();
  const [copied, setCopied] = useState(false);

  const copy = () => {
    const link = requestLink(kind, slug, id, name).then((result) => {
      if (!result.ok) throw new Error(result.error);
      // Where the live address isn't known the link is a path, which is only good on this studio.
      return result.value.startsWith("/") ? `${publicOrigin()}${result.value}` : result.value;
    });
    writeClipboard(link).then(
      () => {
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1500);
      },
      (error: unknown) => notify(error instanceof Error && error.message ? error.message : "Couldn't copy the link", true),
    );
  };

  return (
    <IconButton variant="ghost" size="sm" label={copied ? "Copied" : `Copy ${name}'s link`} tooltipAlign="end" onClick={copy}>
      {copied ? <CheckIcon className="size-3.5" /> : <LinkIcon className="size-3.5" />}
    </IconButton>
  );
}
