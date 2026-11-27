import { notFound } from "next/navigation";

import { CompareView } from "@/components/design-qa/compare-view";

/** A Design QA build beside a prototype. Development only, like Design QA itself. */
export default function ComparePage() {
  if (process.env.NODE_ENV !== "development") notFound();
  return <CompareView />;
}
