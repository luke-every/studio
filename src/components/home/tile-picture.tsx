"use client";

import { useEffect, useRef, useState } from "react";

import { LivePreview } from "./live-preview";

/** The pictures that have loaded in this visit, and the ones that turned out not to exist: those go straight to the running prototype next time, with no request for a picture that is not there. */
const seen = new Set<string>();
const absent = new Set<string>();

/**
 * What a tile shows of a prototype: the picture taken when it was pushed.
 *
 * An image costs a few kilobytes, is cached for good (a version never
 * changes) and can't be tapped, so a long feed stays light and nothing
 * reloads or flashes when you come back to it.
 *
 * The picture is made by a workflow on GitHub a minute or so after a push,
 * and older versions may not have one. Until it exists the request fails and
 * the tile falls back to the running prototype.
 */
export function TilePicture({ url, title, priority = false }: { url: string; title: string; priority?: boolean }) {
  const image = useRef<HTMLImageElement>(null);
  const working = /\/v0-0$/.test(url);
  // One that has been seen already this visit is ready at once: coming back to the feed it is there, not faded in again.
  const [state, setState] = useState<"loading" | "ready" | "missing">(seen.has(url) ? "ready" : absent.has(url) ? "missing" : "loading");

  // The server-rendered <img> can finish, or fail, before React is listening.
  useEffect(() => {
    const element = image.current;
    if (!element?.complete) return;
    if (element.naturalWidth > 0) seen.add(url);
    if (element.naturalWidth === 0 && !/\/v0-0$/.test(url)) absent.add(url);
    setState(element.naturalWidth > 0 ? "ready" : "missing");
  }, [url]);

  // A working copy is never run in the feed (its dev server may be stopped, and a stopped one draws an error page): its picture, or a quiet place for it.
  if (state === "missing") return working ? <div className="absolute inset-0 bg-surface" /> : <LivePreview src={url} title={title} />;

  return (
    <>
      <div
        aria-hidden
        className={`absolute inset-0 bg-surface ${state === "ready" ? "" : "pulse-soft"}`}
      />
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        ref={image}
        src={`${url}/studio-preview.jpg`}
        alt=""
        loading={priority ? "eager" : "lazy"}
        fetchPriority={priority ? "high" : undefined}
        decoding="async"
        draggable={false}
        onLoad={() => {
          seen.add(url);
          setState("ready");
        }}
        onError={() => {
          // A working copy's picture comes later (it is taken once its server has run), so it is asked for again next visit, not given up on.
          if (!/\/v0-0$/.test(url)) absent.add(url);
          setState("missing");
        }}
        data-ready={state === "ready" || undefined}
        className="fade-in absolute inset-0 size-full object-cover object-top"
      />
    </>
  );
}
