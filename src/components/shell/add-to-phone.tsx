"use client";

import { useEffect, useState } from "react";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { qrPath } from "@/lib/qr";

type Code = { url: string; name: string } | { error: string } | null;

/**
 * Add to phone, from the user menu in the Mac app: a code a phone's camera opens this studio with, over the Wi-Fi, letting that phone
 * in (see lib/phone-pass). A fresh one each time it opens, since a code runs out after a few minutes.
 */
export function AddToPhoneDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [code, setCode] = useState<Code>(null);

  useEffect(() => {
    if (!open) return;
    let live = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- each opening starts from no code, while a new one is made
    setCode(null);
    void fetch("/api/phone/code", { cache: "no-store" })
      .then((response) => response.json() as Promise<{ url: string; name: string } | { error: string }>)
      .catch(() => ({ error: "The studio didn't answer. Close this and try again." }))
      .then((answer) => live && setCode(answer));
    return () => {
      live = false;
    };
  }, [open]);

  const qr = code && "url" in code ? qrPath(code.url) : null;

  return (
    <MotionStepModal open={open} onClose={onClose} label="Add to phone" step={0} hug>
      {[
        <ModalStep key="code" title="Add to phone" footer={<Button onClick={onClose}>Done</Button>}>
          <div className="flex flex-col items-center gap-4 text-center">
            <div className="grid size-48 place-items-center rounded-[var(--r-control)] bg-[var(--qr-bg)] p-3 text-[var(--qr-fg)]">
              {qr ? (
                <svg viewBox={`0 0 ${qr.size} ${qr.size}`} role="img" aria-label="Code to open Studio on your phone" shapeRendering="crispEdges" className="size-full">
                  <path d={qr.path} fill="currentColor" />
                </svg>
              ) : code && "error" in code ? null : (
                <span aria-label="Making a code" className="pulse-soft size-full rounded-[var(--r-tag)] bg-surface-hover" />
              )}
            </div>
            {code && "error" in code ? (
              <p role="alert" className="text-12 text-destructive">{code.error}</p>
            ) : (
              <p className="max-w-64 text-12 text-foreground-muted">Scan with your phone&rsquo;s camera, on the same Wi-Fi as this Mac. Then add it to your Home Screen.</p>
            )}
          </div>
        </ModalStep>,
      ]}
    </MotionStepModal>
  );
}
