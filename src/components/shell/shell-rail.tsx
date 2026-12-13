"use client";

import { createContext, useContext } from "react";

/** The column on the right of the shell's ground (`ShellFrame`), where a prototype's panels stand as the nav does on the left. Null where there is no shell (a share page), or before it is mounted. */
export const ShellRailContext = createContext<HTMLElement | null>(null);

export const useShellRail = () => useContext(ShellRailContext);
