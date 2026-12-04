"use client";

import { useEffect } from "react";

import { openCopyAs } from "@/lib/registry/actions";

/** Says the writer has opened their link. Once is enough: the server keeps only the first time. */
export function CopyOpened({ slug, id, keyOf }: { slug: string; id: string; keyOf: string }) {
  useEffect(() => {
    void openCopyAs(slug, id, keyOf);
  }, [slug, id, keyOf]);
  return null;
}
