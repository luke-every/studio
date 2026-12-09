"use client";

import { useEffect, useRef, useState } from "react";

import { mountStar } from "@/lib/star/star.mjs";

/**
 * The studio's star in 3D, turning: the loader in place of a spinner. It fills its box (give it a size). `running={false}`
 * holds it still on the frame it shows, for while it fades away. Where WebGL isn't available it is the flat picture.
 * Decorative: whatever it waits for says so in words beside it.
 */
export function StudioStar({ className = "", running = true }: { className?: string; running?: boolean }) {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  const star = useRef<ReturnType<typeof mountStar>>(null);
  const [flat, setFlat] = useState(false);
  useEffect(() => {
    if (!canvas.current) return;
    const mounted = mountStar(canvas.current);
    if (!mounted) {
      setFlat(true);
      return;
    }
    star.current = mounted;
    return () => {
      mounted.stop();
      star.current = null;
    };
  }, []);
  useEffect(() => {
    star.current?.running(running);
  }, [running]);
  return flat ? (
    // eslint-disable-next-line @next/next/no-img-element -- a small fixed picture, no need for the image pipeline
    <img src="/studio-star.png" alt="" aria-hidden className={`object-contain ${className}`} />
  ) : (
    <canvas ref={canvas} aria-hidden className={`block ${className}`} />
  );
}
