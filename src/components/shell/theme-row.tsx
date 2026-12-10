"use client";

import { Toggle } from "@/components/ui/toggle";
import { themePreferences, useTheme, type ThemePreference } from "@/lib/theme";

import { MoonIcon, SunIcon, SystemIcon } from "./nav-icons";

const icons: Record<ThemePreference, React.ReactNode> = {
  light: <SunIcon />,
  dark: <MoonIcon />,
  system: <SystemIcon />,
};

/** Light, dark or the system's, chosen from the user menu. */
export function ThemeRow() {
  const { preference, setPreference } = useTheme();

  return (
    <div className="flex min-h-8 items-center justify-between gap-3 px-4 py-3">
      <span className="text-14 text-foreground">Theme</span>
      <Toggle
        label="Theme"
        value={preference}
        onChange={setPreference}
        options={themePreferences.map((id) => ({ id, label: id[0].toUpperCase() + id.slice(1), icon: icons[id] }))}
      />
    </div>
  );
}
