"use client";

import { createContext, useContext } from "react";

import { CloseIcon } from "@/components/shell/nav-icons";
import { IconButton } from "@/components/ui/button";

/** How the panel on the right of a prototype's page is closed, for whatever it holds. Null where the panel isn't that one (a sheet on a phone, a share page). */
export const PanelCloseContext = createContext<(() => void) | null>(null);

/** An X at the far right of a panel's heading. */
export function PanelClose() {
  const close = useContext(PanelCloseContext);
  return close ? (
    <IconButton label="Close" tooltipAlign="end" onClick={close}>
      <CloseIcon />
    </IconButton>
  ) : null;
}
