"use client";

import Link from "next/link";
import { useEffect, useSyncExternalStore } from "react";

const never = () => () => {};

/** What the address says this phone is here for: no pass, a code that ran out, or a pass just given (`pass`); unknown on the server. */
function useReason() {
  return useSyncExternalStore(
    never,
    () => {
      const params = new URLSearchParams(window.location.search);
      return params.has("locked") ? "locked" : params.has("expired") ? "expired" : params.get("pass") ? "paired" : "locked";
    },
    () => "unknown" as const,
  );
}

/** Opened from the home screen, the app's own window rather than Safari's. */
const standalone = () => window.matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

export function PhoneWelcome() {
  const reason = useReason();
  const fromHomeScreen = useSyncExternalStore(never, standalone, () => false);

  // From the home screen this page is only the way in: its pass is kept in the app's own cookies (see /api/phone/pair), then Live.
  useEffect(() => {
    if (reason !== "paired" || !fromHomeScreen) return;
    const pass = new URLSearchParams(window.location.search).get("pass") ?? "";
    window.location.replace(`/api/phone/pair?${new URLSearchParams({ pass })}`);
  }, [reason, fromHomeScreen]);

  // Nothing until the address has been read, and nothing on the way in from the home screen: one screen, never two in turn.
  if (reason === "unknown" || (reason === "paired" && fromHomeScreen)) return <div className="min-h-dvh bg-[radial-gradient(circle_at_center,var(--backdrop-near),var(--backdrop-far))]" />;

  const title = reason === "locked" ? "Open Studio on your Mac" : reason === "expired" ? "That code has run out" : "Add Studio to your Home Screen";

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 bg-[radial-gradient(circle_at_center,var(--backdrop-near),var(--backdrop-far))] px-5 py-16">
      {/* eslint-disable-next-line @next/next/no-img-element -- the same small mark as the side nav's */}
      <img src="/studio-mark.png" alt="" className="float size-12" />
      <div className="flex w-full max-w-[22rem] flex-col items-center gap-6 text-center">
        <div className="flex flex-col gap-2">
          <h1 className="text-24 font-medium tracking-[var(--tracking-tight)] text-foreground">{title}</h1>
          {reason === "paired" ? null : (
            <p className="text-14 text-foreground-muted">On the Mac, open Settings in Studio and scan the code under Add to phone. This phone needs the same Wi-Fi.</p>
          )}
        </div>
        {reason === "paired" ? (
          <>
            <ol className="flex w-full flex-col gap-3 text-left text-14 text-foreground">
              <li className="flex items-center gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-[var(--r-full)] bg-surface-inset text-12 font-medium">1</span>
                Tap Share in Safari&rsquo;s bar
              </li>
              <li className="flex items-center gap-3">
                <span className="grid size-6 shrink-0 place-items-center rounded-[var(--r-full)] bg-surface-inset text-12 font-medium">2</span>
                Choose Add to Home Screen
              </li>
            </ol>
            <Link href="/live" className="text-14 text-foreground-muted">
              Or open Live here
            </Link>
          </>
        ) : null}
      </div>
    </div>
  );
}
