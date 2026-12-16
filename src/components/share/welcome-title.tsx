"use client";

import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from "react";

import { CommentIcon } from "@/components/shell/nav-icons";
import { decryptStep, decryptTick, decryptWait } from "@/lib/motion/tokens";

import type { WelcomeMode } from "./welcome-modal";

/**
 * A welcome's headline, which each way in writes in its own way: dev decrypts it, copywriting underlines its word by hand, with a cursor blinking after it, review pops comments
 * in between its words, and sharing just says it. The words are always there for a screen reader and for reduced motion.
 */
export function WelcomeTitle({ mode, text }: { mode: WelcomeMode; text: string }) {
  if (mode === "dev") return <Decrypted text={text} />;
  if (mode === "copy") return <Underlined text={text} />;
  if (mode === "review") return <Commented text={text} />;
  return text;
}

const reduced = () => typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const POOL = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789@#$%&*+=<>?";

/** The first `found` letters as they are, the rest noise; spaces and commas stay, so the words keep their shape. */
const scramble = (text: string, found: number) =>
  [...text].map((char, at) => (at < found || /[\s,]/.test(char) ? char : POOL[Math.floor(Math.random() * POOL.length)])).join("");

/** The words that stay in the dev colour once the rest has settled. */
const KEPT = "dev mode";

/** Noise in the dev colour that settles into the words, letter by letter from the left, each letter turning to the text's own colour as it does; "dev mode" stays green. */
function Decrypted({ text }: { text: string }) {
  // Before it starts, and for good with reduced motion.
  const [state, setState] = useState(() => (reduced() ? { shown: text, found: text.length } : { shown: text.replace(/[^\s,]/g, "#"), found: 0 }));

  useEffect(() => {
    if (reduced()) return undefined;
    const begin = performance.now() + decryptWait * 1000;
    const timer = window.setInterval(() => {
      const found = Math.floor((performance.now() - begin) / (decryptStep * 1000));
      if (found >= text.length) {
        setState({ shown: text, found: text.length });
        window.clearInterval(timer);
      } else {
        setState({ shown: scramble(text, Math.max(0, found)), found: Math.max(0, found) });
      }
    }, decryptTick * 1000);
    return () => window.clearInterval(timer);
  }, [text]);

  const kept = text.toLowerCase().indexOf(KEPT);
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {[...state.shown].map((char, at) => (
          <span key={at} className={at < state.found && !(kept >= 0 && at >= kept && at < kept + KEPT.length) ? undefined : "text-[var(--dev)]"}>
            {char}
          </span>
        ))}
      </span>
    </>
  );
}

/** Two strokes of a marker under the word it sits in, one then the other, each a little off the one before: a hand-drawn underline, behind the letters. */
function Scribble() {
  return (
    <svg
      aria-hidden
      viewBox="0 0 200 32"
      preserveAspectRatio="none"
      fill="none"
      className="pointer-events-none absolute -z-10 left-[-0.05em] bottom-[-0.05em] h-[0.3em] w-[calc(100%+0.1em)] overflow-visible text-[var(--content)]"
    >
      {["M3 27C45 19 110 13 165 12", "M30 26C85 22 150 19 195 20"].map((d, index) => (
        <path
          key={d}
          d={d}
          pathLength={1}
          stroke="currentColor"
          strokeWidth={3}
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
          style={{ "--stroke-index": index } as CSSProperties}
          className="stroke-draw"
        />
      ))}
    </svg>
  );
}

/** The headline as it is, "copywriting" in bold underlined by hand behind the words, and a cursor left blinking after it, as in a field about to be written in. */
function Underlined({ text }: { text: string }) {
  const [head, tail = ""] = text.split("copywriting");
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {head}
        {/* A stacking context of its own, so the underline at -z is behind this word's letters and not behind the dialog. */}
        <span className="relative isolate inline-block font-bold">
          copywriting
          <Scribble />
        </span>
        {tail}
        <span className="relative inline-block w-0 align-baseline motion-reduce:hidden">
          <span className="caret-blink absolute -bottom-[0.2em] left-0 h-[1.1em] w-0.5 bg-current" />
        </span>
      </span>
    </>
  );
}

/** Where a bubble sits (after which word, counting from the last), how far it leans, and what is in it: three, playfully. */
const BUBBLES: { after: number; tilt: string; look: "filled" | "plain"; icon: boolean }[] = [
  { after: 0, tilt: "-8deg", look: "filled", icon: true },
  { after: 2, tilt: "6deg", look: "plain", icon: false },
  { after: -1, tilt: "-5deg", look: "filled", icon: false },
];

function Bubble({ index, tilt, look, icon }: { index: number; tilt: string; look: "filled" | "plain"; icon: boolean }) {
  const filled = look === "filled";
  return (
    <span aria-hidden style={{ "--pop-index": index } as CSSProperties} className="bubble-room inline-grid place-items-center align-middle">
      <span
        style={{ "--pop-tilt": tilt } as CSSProperties}
        className={`bubble-pop inline-grid size-9 shrink-0 place-items-center ${
          filled
            ? "rounded-[var(--r-full)] rounded-bl-[var(--r-xs)] bg-[var(--selection)] text-[var(--selection-foreground)]"
            : "rounded-[var(--r-full)] rounded-br-[var(--r-xs)] border border-border bg-surface-elevated text-foreground-muted shadow-floating"
        }`}
      >
        {icon ? (
          <CommentIcon className="size-4" />
        ) : (
          <span className="flex flex-col gap-1">
            <span className="block h-0.5 w-4 rounded-full bg-current opacity-80" />
            <span className="block h-0.5 w-3 rounded-full bg-current opacity-80" />
          </span>
        )}
      </span>
    </span>
  );
}

/** The headline, with three comment bubbles popping in between its words. */
function Commented({ text }: { text: string }) {
  const words = text.split(" ");
  const last = words.length - 1;
  const after = (at: number): ReactNode => {
    const index = BUBBLES.findIndex((bubble) => (bubble.after < 0 ? last : bubble.after) === at);
    return index < 0 ? null : <Bubble index={index} {...BUBBLES[index]} />;
  };
  return (
    <>
      <span className="sr-only">{text}</span>
      <span aria-hidden>
        {words.map((word, at) => (
          <Fragment key={at}>
            {at > 0 ? " " : ""}
            {word}
            {after(at)}
          </Fragment>
        ))}
      </span>
    </>
  );
}
