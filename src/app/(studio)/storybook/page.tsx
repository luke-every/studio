import { notFound } from "next/navigation";

import { StorybookPanel } from "@/components/storybook/storybook-panel";
import { LOCAL_STUDIO } from "@/lib/local-mode";

/** The local Storybook, framed in the studio. Development only: the live build has no such page. */
export default function StorybookPage() {
  if (!LOCAL_STUDIO) notFound();
  return <StorybookPanel />;
}
