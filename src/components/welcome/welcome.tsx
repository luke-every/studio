"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type AnimationEvent } from "react";

import { GithubIcon } from "@/components/shell/nav-icons";

/** What went wrong on the way back from GitHub, said as what to do. */
const PROBLEMS: Record<string, string> = {
  github: "GitHub didn't sign you in. Try again.",
  setup: "Signing in with GitHub isn't set up on this studio yet.",
};

/** How often someone waiting to be let in looks again. */
const LOOK_EVERY = 10_000;

/**
 * The door: Sign in with GitHub, under the studio's star, floating. Someone GitHub signs in who isn't in the studio yet comes back to it to ask
 * to join (`ask`); the ask waits in the notifications, and once they're let in the studio opens by itself.
 *
 * Each step arrives line by line, top to bottom, and leaves all at once (`welcome-in` / `welcome-out`), into the studio.
 */
export function Welcome({ next, ask = false, problem }: { next: string; ask?: boolean; problem?: string }) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);
  const [going, setGoing] = useState(false);
  const [asked, setAsked] = useState<"no" | "asking" | "yes">("no");
  const [failed, setFailed] = useState(false);

  // Asked: look again every so often, and go in once let in.
  useEffect(() => {
    if (asked !== "yes") return undefined;
    const timer = window.setInterval(async () => {
      const response = await fetch("/api/auth/join", { method: "POST", headers: { "content-type": "application/json" }, body: "{}" }).catch(() => null);
      const answer = response?.ok ? ((await response.json()) as { in?: boolean }) : null;
      if (answer?.in) setLeaving(true);
    }, LOOK_EVERY);
    return () => window.clearInterval(timer);
  }, [asked]);

  const askToJoin = async () => {
    setAsked("asking");
    setFailed(false);
    const response = await fetch("/api/auth/join", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ ask: true }) }).catch(() => null);
    const answer = response?.ok ? ((await response.json()) as { in?: boolean }) : null;
    if (answer?.in) return setLeaving(true);
    if (answer) return setAsked("yes");
    setAsked("no");
    setFailed(true);
  };

  const left = (event: AnimationEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.animationName !== "welcome-out") return;
    router.replace(next);
  };

  const said = problem ? PROBLEMS[problem] : null;
  const spinner = (
    <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.25" strokeLinecap="round" aria-hidden className="spin size-4">
      <path d="M8 2.5a5.5 5.5 0 1 0 5.5 5.5" />
    </svg>
  );
  const pill =
    "inline-flex h-11 items-center justify-center gap-2 rounded-[var(--r-full)] bg-accent px-5 text-14 font-medium text-accent-foreground transition-colors duration-[var(--dur-standard)] ease-[var(--curve-standard)] hover:bg-accent-hover aria-busy:pointer-events-none";

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-8 overflow-hidden bg-[radial-gradient(circle_at_center,var(--backdrop-near),var(--backdrop-far))] px-5 py-16">
      <div style={{ "--welcome-wait": "var(--splash-start)" } as React.CSSProperties} className={`flex w-full justify-center ${leaving ? "welcome-out" : "welcome-in"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- the same small mark as the side nav's */}
        <img src="/studio-mark.png" alt="" className="float size-20" />
      </div>

      <div
        onAnimationEnd={left}
        // The door arrives a moment after the star above it.
        style={{ "--welcome-wait": "calc(var(--splash-start) + var(--splash-door-delay))" } as React.CSSProperties}
        className={`flex w-full max-w-[22rem] flex-col items-center text-center ${leaving ? "welcome-out pointer-events-none" : ""}`}
      >
        <h1 style={{ "--i": 1 } as React.CSSProperties} className="welcome-in text-24 font-medium tracking-[var(--tracking-tight)] text-foreground">
          {ask ? "You're not in the studio yet" : "Welcome to Studio"}
        </h1>
        <p style={{ "--i": 2 } as React.CSSProperties} className="welcome-in mt-2 text-12 text-foreground-muted">
          {!ask ? "Where our work in progress lives." : asked === "yes" ? "Asked. Studio opens by itself once you're let in." : "Ask to join, and it opens once you're let in."}
        </p>

        <div style={{ "--i": 3 } as React.CSSProperties} className="welcome-in mt-8">
          {ask ? (
            asked === "yes" ? (
              <span role="status" className="inline-flex h-11 items-center gap-2 text-12 text-foreground-muted">
                {spinner}
                Waiting to be let in
              </span>
            ) : (
              <button type="button" onClick={() => void askToJoin()} aria-busy={asked === "asking" || undefined} className={pill}>
                {asked === "asking" ? spinner : null}
                Ask to join
              </button>
            )
          ) : (
            // A link, not a fetch: GitHub is a page of its own. The spinner shows until it arrives.
            <a href={`/api/auth/start?next=${encodeURIComponent(next)}`} onClick={() => setGoing(true)} aria-busy={going || undefined} className={pill}>
              {going ? spinner : <GithubIcon className="size-4" />}
              Sign in with GitHub
            </a>
          )}
        </div>

        {said || failed ? (
          <p role="alert" className="mt-3 text-11 text-foreground-muted">
            {failed ? "The ask didn't go through. Check you're online, then try again." : said}
          </p>
        ) : null}
      </div>
    </div>
  );
}
