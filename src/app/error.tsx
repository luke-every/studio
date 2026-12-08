"use client";

import { useRouter } from "next/navigation";
import { startTransition, useEffect } from "react";

import { Button } from "@/components/ui/button";

/**
 * What a page that failed shows instead of the framework's crash screen: what happened, in plain words, and the one
 * thing to do about it. What went wrong is kept out of it (the console has it), since the person reading may be anyone
 * a link was sent to, and storage and code are nothing to them.
 */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const router = useRouter();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="flex min-h-dvh flex-col items-start justify-center gap-6 px-6 sm:px-8">
      <div className="flex max-w-md flex-col gap-2">
        <h1 className="text-24 font-medium tracking-[var(--tracking-tight)] text-foreground">This page didn’t load</h1>
        <p className="text-14 text-foreground-subtle">It’s usually a moment’s hiccup. Try again, and if it still won’t load, let whoever sent you here know.</p>
      </div>
      {/* A page that failed on the server is asked for again as well as drawn again: `reset` alone only redraws what the browser has. */}
      <Button
        variant="primary"
        onClick={() =>
          startTransition(() => {
            router.refresh();
            reset();
          })
        }
      >
        Try again
      </Button>
    </main>
  );
}
