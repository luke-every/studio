"use client";

import { useState } from "react";

import { SetupDialog } from "@/components/onboarding/setup-dialog";
import { PageFrame } from "@/components/shell/page-frame";
import { SettingsBody } from "@/components/shell/settings-dialog";

/** Settings, as a page: reached from the side nav's user menu. */
export default function SettingsPage() {
  const [setupOpen, setSetupOpen] = useState(false);

  return (
    <PageFrame narrow title="Settings">
      <SettingsBody onSetup={() => setSetupOpen(true)} />
      <SetupDialog open={setupOpen} onClose={() => setSetupOpen(false)} />
    </PageFrame>
  );
}
