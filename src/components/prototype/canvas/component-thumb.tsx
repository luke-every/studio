"use client";

import { useEffect, useRef, useState } from "react";

import { useLoadSlot } from "@/components/handoff/preview-queue";

import { Loading } from "./component-sheet";

/** The room a thumbnail has, kept clear of the edge by a little. */
const BOX = 64;
const MARGIN = 4;
/** What the stage is laid out at: a phone's width, as the playground opens on. */
const VIEW = { width: 375, height: 640 };
/** The stage stops waiting to be told where its component is after this, and shows what it has drawn. */
const SHOW_ANYWAY_MS = 25_000;
/** While nothing has been said, the stage is asked again this often: it may have said it before anything was listening. */
const ASK_EVERY_MS = 1000;

type Clip = { left: number; top: number; width: number; height: number };
type Said = { width: number; height: number; clip?: Clip };

const isClip = (value: unknown): value is Clip => {
  const clip = value as Clip | null;
  return !!clip && [clip.left, clip.top, clip.width, clip.height].every((one) => typeof one === "number" && Number.isFinite(one)) && clip.width > 0 && clip.height > 0;
};

/**
 * One component of the prototype, drawn alone and shrunk to fit a small square, as a flow's first screen is beside its name: the prototype's own stage (what the
 * playground draws) asked for the component and left running out of reach. The stage says where on its page the component is, however it is drawn (in the page, fixed
 * to the window, or put on the body by a portal), and the thumbnail crops to that. Until it does there is a spinner; if it never does, the whole page it drew is shown,
 * so there is always a picture. Loaded a few at a time (see `useLoadSlot`), nearest the top of the list first.
 */
export function ComponentThumb({ src, title, priority, onSettled }: { src: string; title: string; priority: number; /** Told once it has a picture (or has given up), so the next can start. */ onSettled?: () => void }) {
  const { go, done } = useLoadSlot(priority);
  const frame = useRef<HTMLIFrameElement>(null);
  const [said, setSaid] = useState<Said | null>(null);
  const [anyway, setAnyway] = useState(false);
  // The stage said it could not draw the component on its own: a quiet box, not the stage's words in miniature.
  const [failed, setFailed] = useState(false);
  const settled = !!said || anyway || failed;

  useEffect(() => {
    if (!settled) return;
    done();
    onSettled?.();
    // Told once: a later size is only a better crop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [settled]);

  useEffect(() => {
    if (!go) return undefined;
    const take = (event: MessageEvent) => {
      const data = event.data as { type?: string; width?: unknown; height?: unknown; clip?: unknown } | null;
      if (event.source !== frame.current?.contentWindow) return;
      if (data?.type === "studio:stage-error") return setFailed(true);
      if (data?.type !== "studio:stage-size" || typeof data.width !== "number" || typeof data.height !== "number") return;
      setFailed(false);
      setSaid({ width: data.width, height: data.height, clip: isClip(data.clip) ? data.clip : undefined });
    };
    window.addEventListener("message", take);
    const timer = window.setTimeout(() => setAnyway(true), SHOW_ANYWAY_MS);
    return () => {
      window.removeEventListener("message", take);
      window.clearTimeout(timer);
    };
  }, [go]);

  // Asked again only until it has said: after that a change of size comes by itself.
  useEffect(() => {
    if (!go || said || failed) return undefined;
    const ask = window.setInterval(() => frame.current?.contentWindow?.postMessage({ type: "studio:stage-size:ask" }, "*"), ASK_EVERY_MS);
    return () => window.clearInterval(ask);
  }, [go, said, failed]);

  // Where the component is, when the stage says; else (an older stage) it is in the middle of the page with the stage's own padding round it; else, all of the page.
  const room = BOX - MARGIN * 2;
  let crop: Clip | null = null;
  let frameSize = VIEW;
  if (said?.clip) {
    crop = said.clip;
    frameSize = { width: VIEW.width, height: Math.max(VIEW.height, crop.top + crop.height) };
  } else if (said) {
    const [width, height] = [Math.min(said.width + 48, 1280), said.height + 48];
    frameSize = { width, height };
    crop = { left: 0, top: 0, width, height };
  } else if (anyway) {
    crop = { left: 0, top: 0, ...VIEW };
  }
  const scale = crop ? Math.min(1, room / crop.width, room / crop.height) : 1;
  const ready = !!crop || failed;
  if (failed) {
    return (
      <span role="img" aria-label={`${title}, no preview`} className="grid size-full place-items-center">
        <span className="px-1 text-center text-11 text-foreground-subtle">No preview</span>
      </span>
    );
  }
  return (
    <span role="img" aria-label={title} aria-busy={!ready} className="relative grid size-full place-items-center overflow-hidden">
      <span style={crop ? { width: crop.width * scale, height: crop.height * scale } : { width: 0, height: 0 }} className={`relative block overflow-hidden ${ready ? "" : "invisible"}`}>
        {go ? (
          <iframe
            ref={frame}
            src={src}
            title={title}
            aria-hidden
            tabIndex={-1}
            onLoad={(event) => event.currentTarget.contentWindow?.postMessage({ type: "studio:stage-size:ask" }, "*")}
            style={{ width: frameSize.width, height: frameSize.height, transform: crop ? `scale(${scale}) translate(${-crop.left}px, ${-crop.top}px)` : undefined, transformOrigin: "0 0" }}
            className="pointer-events-none absolute left-0 top-0 block max-w-none border-0 bg-transparent"
          />
        ) : null}
      </span>
      {ready ? null : <Loading />}
    </span>
  );
}
