"use client";

import { useEffect, useState, type ReactNode } from "react";

/** Whether the feed has arrived once in this visit. Coming back to it, the tiles are simply there. */
let entered = false;

/** The feed's columns: one on a phone, two on a tablet, three from there up. */
export function FeedGrid({ children }: { children: ReactNode }) {
  const [enter] = useState(() => !entered);
  useEffect(() => {
    entered = true;
  }, []);
  return <div className={`${enter ? "feed-enter " : ""}grid grid-cols-1 gap-y-8 sm:grid-cols-2 sm:gap-x-4 md:grid-cols-3 md:gap-x-6 md:gap-y-10`}>{children}</div>;
}
