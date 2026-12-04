"use client";

import Link from "next/link";
import type { ReactNode } from "react";

import { MotionPopover } from "@/components/motion";
import { IconButton } from "@/components/ui/button";
import { useHoverOpen } from "@/lib/use-hover-open";
import { useUser } from "@/lib/use-user";

import { FirstSteps } from "./first-steps";
import { BoxIcon, ComponentIcon, GearIcon, LogOutIcon, PencilIcon, ShuffleIcon } from "./nav-icons";
import { UserAvatar } from "./user-avatar";
import { menuItem } from "@/components/ui/menu-item";

const item = `${menuItem} text-foreground`;

/** The person at the top right: who you are, how to get set up, and a way to switch or leave. */
export function UserMenu({
  onSwitch,
  onSetup,
  onSettings,
  onEditProfile,
  trigger,
}: {
  onSwitch: () => void;
  onSetup: () => void;
  onSettings: () => void;
  onEditProfile: () => void;
  /** Another control to open it from (the side nav's row), which also opens the menu beside it, to the right of the nav. */
  trigger?: (control: { open: boolean; toggle: () => void }) => ReactNode;
}) {
  const { ready, name, leave } = useUser();
  const { open, setOpen, hoverProps } = useHoverOpen();

  if (!ready) return null;

  return (
    <div {...hoverProps}>
    <MotionPopover
      open={open}
      onClose={() => setOpen(false)}
      className="w-60"
      align={trigger ? "start" : "end"}
      beside={!!trigger}
      trigger={
        trigger ? (
          trigger({ open, toggle: () => setOpen((value) => !value) })
        ) : (
        <IconButton
          label={name || "Guest"}
          variant="ghost"
          // Hovering opens the menu, which says who you are, so no label as well.
          tooltip={false}
          // The face is 24px against the others' 18px glyphs, so less padding keeps the button the same width as theirs.
          className="!px-[0.5625rem]"
          onClick={() => setOpen((value) => !value)}
          aria-haspopup="menu"
          aria-expanded={open}
        >
          <UserAvatar name={name} className="size-6" />
        </IconButton>
        )
      }
    >
      <div role="menu" aria-label="User" className="flex flex-col">
        {/* Who you are, with the ways to change it. */}
        <div className="flex items-center gap-2.5 px-2.5 pb-3 pt-2">
          <UserAvatar name={name} className="size-9" />
          <div className="min-w-0 flex-1">
            <p className="truncate text-16 font-medium text-foreground">{name || "Guest"}</p>
            {name ? null : <p className="text-11 text-foreground-muted">Browsing as a guest</p>}
          </div>
          <div className="flex items-center">
          {name ? (
              <IconButton
                label="Edit profile"
                variant="ghost"
                onClick={() => {
                  setOpen(false);
                  onEditProfile();
                }}
              >
                <PencilIcon />
              </IconButton>
            ) : null}
            <IconButton
              label="Switch user"
              variant="ghost"
              tooltipAlign="end"
              onClick={() => {
                setOpen(false);
                onSwitch();
              }}
            >
              <ShuffleIcon />
            </IconButton>
          </div>
        </div>

        <FirstSteps
          className={item}
          onSetup={() => {
            setOpen(false);
            onSetup();
          }}
        />

        <div className="flex flex-col border-t border-divider pt-1">
          <Link href="/components" role="menuitem" onClick={() => setOpen(false)} className={item}>
            <BoxIcon />
            Components
          </Link>
          <Link href="/design-system" role="menuitem" onClick={() => setOpen(false)} className={item}>
            <ComponentIcon />
            Design system
          </Link>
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
          <button
            type="button"
            role="menuitem"
            onClick={() => {
              setOpen(false);
              leave();
            }}
            className={`${menuItem} text-destructive`}
          >
            <LogOutIcon />
            Log out
          </button>
        </div>
      </div>
    </MotionPopover>
    </div>
  );
}
