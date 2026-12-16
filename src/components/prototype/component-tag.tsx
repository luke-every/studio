import { Chip, type Tone } from "@/components/ui/chip";
import type { ComponentRecord } from "@/lib/registry/components";

/**
 * What a component is to the prototype, in words and in the one colour that says it: new is green, extended amber, and, against a handoff already made, changed since is blue.
 * Drawn the same wherever a component is named (the list in Dev view, its sheet, the handoff walk-through), so a colour means one thing.
 */
export function componentTag({ status, since }: Pick<ComponentRecord, "status" | "since">): { label: string; tone: Tone } {
  if (since?.status === "changed") return { label: "Changed since handoff", tone: "existing" };
  const label = status === "new" ? "New" : "Extended";
  return { label: since ? `${label} since handoff` : label, tone: status === "new" ? "match" : "near" };
}

export function ComponentTag({ component }: { component: Pick<ComponentRecord, "status" | "since"> }) {
  const { label, tone } = componentTag(component);
  return <Chip tone={tone}>{label}</Chip>;
}
