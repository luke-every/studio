"use client";

import { ModalStep, MotionStepModal } from "@/components/motion";
import { Button } from "@/components/ui/button";
import { CheckMark } from "@/components/ui/check-mark";

/**
 * How handing something in is acknowledged, wherever it is: a centred card with a tick, "Thank you", one line saying what was handed in, and Done.
 * A review's last step and the copy's Submit are the same card.
 */
export function thanksStep(subtitle: string, onDone: () => void) {
  return (
    <ModalStep
      key="thanks"
      title="Thank you"
      subtitle={subtitle}
      footer={
        <Button variant="primary" className="min-w-40" onClick={onDone}>
          Done
        </Button>
      }
    >
      <CheckMark on solid className="size-10" />
    </ModalStep>
  );
}

/** The card on its own, for a hand-in that has no steps before it. */
export function ThanksDialog({ subtitle, onClose }: { subtitle: string; onClose: () => void }) {
  return (
    <MotionStepModal open onClose={onClose} label="Submitted" step={0}>
      {[thanksStep(subtitle, onClose)]}
    </MotionStepModal>
  );
}
