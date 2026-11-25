"use client";

import { PageFrame } from "@/components/shell/page-frame";
import { SearchPanel } from "@/components/shell/search-panel";

/** The Search tab: the same field and results as the floating search, as a page. */
export default function SearchPage() {
  return (
    <PageFrame title="Search">
      <SearchPanel onPick={() => {}} listClassName="grid-cols-2 sm:grid-cols-4" />
    </PageFrame>
  );
}
