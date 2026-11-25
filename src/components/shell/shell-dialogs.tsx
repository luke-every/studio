"use client";

import { useState, type ReactNode } from "react";

import { SetupDialog } from "@/components/onboarding/setup-dialog";
import { useStarts } from "@/lib/terminal";

import { NewPrototypeDialog } from "./new-prototype-dialog";
import { EditProfileModal } from "./profile-modal";
import { SearchDialog } from "./search-dialog";
import { SettingsDialog } from "./settings-dialog";

/** What the top bar and the side nav can open. Both ask, and the dialogs are mounted once, in the shell. */
export type ShellActions = {
  search: () => void;
  setup: () => void;
  settings: () => void;
  profile: () => void;
  create: () => void;
};

export function useShellDialogs(): { actions: ShellActions; dialogs: ReactNode } {
  const starts = useStarts();
  const [newOpen, setNewOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [setupOpen, setSetupOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const actions: ShellActions = {
    search: () => setSearchOpen(true),
    setup: () => setSetupOpen(true),
    settings: () => setSettingsOpen(true),
    profile: () => setProfileOpen(true),
    create: () => setNewOpen(true),
  };

  const dialogs = (
    <>
      <SetupDialog open={setupOpen} onClose={() => setSetupOpen(false)} />
      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} onSetup={() => setSetupOpen(true)} />
      <EditProfileModal open={profileOpen} onClose={() => setProfileOpen(false)} />
      {newOpen && starts ? <NewPrototypeDialog starts={starts} onClose={() => setNewOpen(false)} /> : null}
      <SearchDialog open={searchOpen} onOpen={() => setSearchOpen(true)} onClose={() => setSearchOpen(false)} />
    </>
  );

  return { actions, dialogs };
}
