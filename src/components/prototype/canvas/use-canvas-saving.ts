import { useRef, useState, useEffect } from "react";
import { Snap, pictureOf, pictures } from "./helpers";
import { useUser } from "@/lib/use-user";
import { useSharedComments } from "../shared-comments";
import { useCloudCanvas } from "../use-cloud-canvas";
import type { Offsets, CanvasPage, Piece, CanvasFrame } from "@/lib/canvas-saved";

/** Saving the canvas to the cloud, a moment after each change, and which sticky notes are this person's. */
export function useCanvasSaving({ historyRef, base, cloud, dev, deviceChoice, offsets, onDeviceChoice, page, pieces, setOffsets, setPage, setPieces, setShapes, shapes, viewOnly }: {
  base: string;
  cloud: { slug: string; version: string; } | undefined;
  dev: boolean;
  deviceChoice: string[] | undefined;
  offsets: Offsets;
  onDeviceChoice: ((ids: string[]) => void) | undefined;
  page: CanvasPage | undefined;
  pieces: Piece[];
  setOffsets: React.Dispatch<React.SetStateAction<Offsets>>;
  setPage: React.Dispatch<React.SetStateAction<CanvasPage | undefined>>;
  setPieces: React.Dispatch<React.SetStateAction<Piece[]>>;
  setShapes: React.Dispatch<React.SetStateAction<CanvasFrame[]>>;
  shapes: CanvasFrame[];
  viewOnly: boolean;
  historyRef: React.RefObject<{ past: Snap[]; future: Snap[]; now: Snap }>;
}) {
  // The canvas in the cloud: taken when opened, saved a moment after each change. What it brings in starts the undo history afresh.
  const user = useUser();
  const sharedAs = useSharedComments();
  // A share link's canvas (not Dev's) takes sticky notes of the viewer's own: the one thing a link can add. The notes made in this browser are kept here by id,
  // which is what makes them theirs to move, write on and delete (the studio checks the same on its side).
  const stickies = viewOnly && !!sharedAs?.token && !dev;
  const [mine, setMine] = useState<ReadonlySet<string>>(() => new Set());
  useEffect(() => {
    if (!stickies) return;
    try {
      const kept = JSON.parse(localStorage.getItem(`proto:sticky-mine:${base}`) ?? "[]") as unknown;
      // eslint-disable-next-line react-hooks/set-state-in-effect -- what this browser made can only be read once the page is there
      if (Array.isArray(kept)) setMine(new Set(kept.filter((id): id is string => typeof id === "string")));
    } catch {
      // Nothing kept: the notes already on the canvas are not theirs.
    }
  }, [stickies, base]);
  const markMine = (id: string) => {
    setMine((now) => new Set(now).add(id));
    try {
      const key = `proto:sticky-mine:${base}`;
      const kept = JSON.parse(localStorage.getItem(key) ?? "[]") as unknown;
      localStorage.setItem(key, JSON.stringify([...new Set([...(Array.isArray(kept) ? kept : []), id])]));
    } catch {
      // Blocked storage: theirs until the page closes.
    }
  };
  const stickyNow = useRef({ on: stickies, mine });
  useEffect(() => {
    stickyNow.current = { on: stickies, mine };
  });
  const [, setPictureArrived] = useState(0);
  const cloudStatus = useCloudCanvas({
    cloud,
    token: sharedAs?.token,
    base,
    viewOnly,
    by: user.name,
    stickies: stickies ? mine : undefined,
    canvas: { offsets, pieces, frames: shapes, devices: deviceChoice, page },
    adopt: (found) => {
      historyRef.current = { past: [], future: [], now: { offsets: found.offsets, pieces: found.pieces, shapes: found.frames } };
      setOffsets(found.offsets);
      setPieces(found.pieces);
      setShapes(found.frames);
      if (found.devices) onDeviceChoice?.(found.devices);
      setPage(found.page);
    },
    havePicture: (name) => !!pictureOf(name),
    pictureData: pictureOf,
    putPicture: (name, data) => {
      pictures.set(name, data);
      try {
        localStorage.setItem(`proto:canvas-image:${name}`, data);
      } catch {
        // Storage full: it is there for this session.
      }
      setPictureArrived((now) => now + 1);
    },
  });
  return { cloudStatus, markMine, mine, stickies, stickyNow, user };
}
