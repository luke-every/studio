"use client";

import { useState } from "react";

import { canHover, MotionPopover } from "@/components/motion";
import { DocumentIcon, ExternalIcon, GithubIcon, LinkIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";

export type DocLinks = { figma?: string; notion?: string; claude?: string; notionCopy?: string; github?: string };

/** The links menu for somebody with a share link (the copy document is the Doc button's, in the bar): only what exists, and only to open. A row that has nothing behind it isn't drawn. */
export function SharedDocsMenu({ links }: { links: DocLinks }) {
  const [open, setOpen] = useState(false);
  const rows = [
    { url: links.claude, label: "Claude doc", Icon: DocumentIcon },
    { url: links.notionCopy, label: "Notion page", Icon: DocumentIcon },
    { url: links.github, label: "GitHub", Icon: GithubIcon },
  ].flatMap((row) => (row.url ? [{ ...row, url: row.url }] : []));
  if (!rows.length) return null;
  return (
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      onOpen={() => setOpen(true)}
      align="start"
      className="w-56"
      trigger={
        <IconButton label="Links" tooltip={false} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen((now) => canHover() || !now)}>
          <LinkIcon />
        </IconButton>
      }
    >
      <div role="menu" aria-label="Links" className="flex flex-col">
        {rows.map(({ url, label, Icon }) => (
          <a key={label} href={url} target="_blank" rel="noreferrer" role="menuitem" className={`${menuItem} text-foreground`}>
            <Icon />
            <span className="truncate">{label}</span>
            <ExternalIcon className="ml-auto text-foreground-subtle" />
          </a>
        ))}
      </div>
    </MotionPopover>
  );
}
