"use client";

import { useEffect } from "react";

import { PrototypeDetail } from "@/components/prototype/prototype-detail";
import type { Person, Prototype } from "@/lib/registry/types";

const STUDIO: Person = { login: "studio", name: "Studio" };
const WHEN = "2026-11-24T00:00:00.000Z";

/**
 * The studio's design system, opened in the real canvas: the one a project with no prototype yet has (`blank`: no files, no screens),
 * with all of its tools, layers, comments and cloud saving. It is never in the registry, so nothing lists it as a prototype and nothing
 * can be pushed to it; its canvas is saved as `canvas/design-system/v1.0.json`.
 */
const SYSTEM: Prototype = {
  slug: "design-system",
  teamSlug: "",
  projectSlug: null,
  name: "Design system",
  description: "",
  owner: STUDIO,
  preview: { caption: "" },
  versions: [],
  current: { id: "design-system-v1.0", version: "v1.0", key: "v1.0", title: "Design system", changes: "", author: STUDIO, createdAt: WHEN, blank: true },
  createdBy: STUDIO,
  createdAt: WHEN,
  updatedAt: WHEN,
  archived: false,
};
SYSTEM.versions = [SYSTEM.current];

export function DesignSystemCanvas() {
  // The colours are drawn from the stylesheets when the canvas opens, if they have changed since; the page is then opened again to show them.
  useEffect(() => {
    fetch("/api/design-system?quiet")
      .then((response) => response.json() as Promise<{ changed?: boolean }>)
      .then((result) => result.changed && window.location.reload())
      .catch(() => undefined);
  }, []);
  return <PrototypeDetail prototype={SYSTEM} />;
}
