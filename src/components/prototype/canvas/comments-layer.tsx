"use client";

import { CameraLayer } from "./camera-layer";
import { CommentCard, Card, Composer } from "../comment-parts";
import { screenOfCopy } from "@/lib/flow";
import type { CanvasCamera } from "@/lib/canvas-camera";
import type { CommentsUi } from "@/components/prototype/comment-parts";
import type { Device } from "@/lib/phone";
import type { Spot } from "@/lib/anchor";

/** The open comment's card and a comment being written, each beside its pin. */
export function CommentsLayer({ camera, comments, copyOf, draft, draftAt, inWindow, onCanvas, openAt, openComment, retry, setDraft, setRetry, setups, visible }: {
  camera: CanvasCamera;
  comments: CommentsUi | undefined;
  copyOf: Map<string, { id: string; screen: { id: string; name: string; params: Record<string, string>; url?: string | undefined; }; device: Device; index: number; }>;
  draft: { anchor: { screen: string; selector: string | null; x: number; y: number; fx: number; fy: number; state?: string | undefined; text?: string | undefined; page?: string | undefined; flowScreen?: string | undefined; steps?: { selector: string; text?: string | undefined; }[] | undefined; }; copyId: string; } | null;
  draftAt: { key: string; id: string; copyId: string; spot: Spot; } | undefined;
  inWindow: (point: { x: number; y: number; }) => { left: number; top: number; };
  onCanvas: (copyId: string, spot: Spot) => { x: number; y: number; };
  openAt: { key: string; id: string; copyId: string; spot: Spot; } | undefined;
  openComment: { [x: string]: unknown; id: string; n: number; author: { [x: string]: unknown; login: string; name: string; }; at: string; text: string; anchor: { [x: string]: unknown; screen: string; selector: string | null; x: number; y: number; fx: number; fy: number; state?: string | undefined; text?: string | undefined; page?: string | undefined; flowScreen?: string | undefined; steps?: { selector: string; text?: string | undefined; }[] | undefined; }; resolvedAt?: string | undefined; variant?: string | undefined; device?: string | undefined; kind?: "thought" | "bug" | "critical" | undefined; note?: boolean | undefined; likes?: string[] | undefined; parentId?: string | undefined; review?: string | undefined; claude?: "queued" | "working" | undefined; undo?: "offered" | "undone" | undefined; } | undefined;
  retry: { text: string; };
  setDraft: React.Dispatch<React.SetStateAction<{ anchor: { screen: string; selector: string | null; x: number; y: number; fx: number; fy: number; state?: string | undefined; text?: string | undefined; page?: string | undefined; flowScreen?: string | undefined; steps?: { selector: string; text?: string | undefined; }[] | undefined; }; copyId: string; } | null>>;
  setRetry: React.Dispatch<React.SetStateAction<{ text: string; }>>;
  setups: Record<string, string> | undefined;
  visible: boolean;
}) {
  return (
    <>
      <CameraLayer idle={!(openComment && openAt && visible) && !(draft && draftAt && comments)} camera={camera} render={() => (<>
      {openComment && openAt && visible ? (
        <CommentCard
          comment={openComment}
          replies={comments?.replies[openComment.id] ?? []}
          at={inWindow(onCanvas(openAt.copyId, openAt.spot))}
          onClose={() => comments?.onFocus(null)}
          onReply={comments!.onReply}
          onResolve={(comment, resolved) => {
            // Resolving closes it at once.
            if (resolved) comments!.onFocus(null);
            comments!.onResolve(comment, resolved);
          }}
          onLike={comments!.onLike}
          onDelete={comments!.onDelete}
          onCopy={comments!.onCopy}
          onUndo={comments!.onUndo}
        />
      ) : null}
      {draft && draftAt && comments ? (
        <Card at={inWindow(onCanvas(draftAt.copyId, draftAt.spot))}>
          <Composer
            key={`${draft.copyId}${draft.anchor.selector}${draft.anchor.x}${draft.anchor.y}`}
            onCancel={() => {
              setDraft(null);
              setRetry({ text: "" });
            }}
            initialText={retry.text}
            placeholder={comments.noting ? "Add a note" : undefined}
            withKind={!comments.noting}
            onPost={(text, kind) => {
              // Closed at once; the comment is on the canvas, breathing, until it is saved. If it isn't, what was written comes back.
              const placed = draft;
              setDraft(null);
              setRetry({ text: "" });
              void comments.onAdd(text, placed.anchor, setups?.[screenOfCopy(placed.copyId)], copyOf.get(placed.copyId)?.device.id, comments.noting, kind).then((saved) => {
                if (saved) return;
                setRetry({ text });
                setDraft(placed);
              });
            }}
          />
        </Card>
      ) : null}

      </>)} />
    </>
  );
}
