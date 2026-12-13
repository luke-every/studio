import { notFound } from "next/navigation";

import { CompareView } from "@/components/design-qa/compare-view";
import { LOCAL_STUDIO } from "@/lib/local-mode";

/** A Design QA build beside a prototype. Development only, like Design QA itself. */
export default function ComparePage() {
  if (!LOCAL_STUDIO) notFound();
  return <CompareView />;
}
