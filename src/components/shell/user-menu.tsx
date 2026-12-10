"use client";

import Link from "next/link";
import { useState, type ReactNode } from "react";

import { MotionPopover } from "@/components/motion";
import { IconButton } from "@/components/ui/button";
import { menuItem } from "@/components/ui/menu-item";
import { useDesktopApp } from "@/lib/desktop-app";
import { signOut, useCanSignOut } from "@/lib/use-account";
import { useUser } from "@/lib/use-user";

import { AddToPhoneDialog } from "./add-to-phone";
import { BoxIcon, GearIcon, LargePhoneIcon, LogOutIcon } from "./nav-icons";
import { UserAvatar } from "./user-avatar";

const item = `${menuItem} text-foreground`;

/** The person: opened with a click, it holds Components, Add to phone (in the Mac app), Settings and Log out. */
export function UserMenu({
  onSettings,
  trigger,
  beside = false,
}: {
  onSettings: () => void;
  /**
   * Another control to open it from (the side nav's row). The menu then opens above that row, as wide as the nav, or
   * with `beside` (the nav collapsed to its rail) to the right of it.
   */
  trigger?: (control: { open: boolean; toggle: () => void }) => ReactNode;
  beside?: boolean;
}) {
  const { ready, name } = useUser();
  const signedIn = useCanSignOut();
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState(false);
  const inApp = !!useDesktopApp();

  if (!ready) return null;

  const toggle = () => setOpen((value) => !value);
  const placement = !trigger
    ? { align: "end" as const, className: "w-60" }
    : beside
      ? { align: "start" as const, beside: true, className: "w-60" }
      : { align: "start" as const, above: true, className: "right-0" };

  return (
    <>
      <MotionPopover
        open={open}
        onClose={() => setOpen(false)}
        {...placement}
        trigger={
          trigger ? (
            trigger({ open, toggle })
          ) : (
            <IconButton
              label={name || "Guest"}
              variant="ghost"
              // The face is 24px against the others' 18px glyphs, so less padding keeps the button the same width as theirs.
              className="!px-[0.5625rem]"
              onClick={toggle}
              aria-haspopup="menu"
              aria-expanded={open}
            >
              <UserAvatar name={name} className="size-6" />
            </IconButton>
          )
        }
      >
        <div role="menu" aria-label="User" className="flex flex-col">
          <Link href="/components" role="menuitem" onClick={() => setOpen(false)} className={item}>
            <BoxIcon />
            Components
          </Link>
          {inApp ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                setPhone(true);
              }}
              className={item}
            >
              <LargePhoneIcon />
              Add to phone
            </button>
          ) : null}
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              onSettings();
            }}
            className={item}
          >
            <GearIcon />
            Settings
          </button>
          {signedIn ? (
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                void signOut();
              }}
              className={`${menuItem} text-destructive`}
            >
              <LogOutIcon />
              Log out
            </button>
          ) : null}
        </div>
      </MotionPopover>
      {inApp ? <AddToPhoneDialog open={phone} onClose={() => setPhone(false)} /> : null}
    </>
  );
}
