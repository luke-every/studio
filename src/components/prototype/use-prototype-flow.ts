"use client";

import { useEffect, useState } from "react";

import { flowSchema, type Flow } from "@/lib/flow";

/**
 * The flow a version of a prototype describes, if its `studio.json` has one.
 * Null while loading, and for the many prototypes that are a single screen.
 */
export function usePrototypeFlow(base: string | undefined) {
  const [loaded, setLoaded] = useState<{ base: string; flow: Flow | null } | null>(null);

  useEffect(() => {
    if (!base) return;
    let current = true;

    const get = (file: string) => fetch(`${base}/${file}`).then((response) => (response.ok ? response.json() : null)).catch(() => null);
    // A pushed version has its flow in studio.json. A working copy hasn't been pushed, so it falls back to the `flow.json` in its own folder, where the flow is written.
    get("studio.json")
      .then(async (json) => {
        const parsed = flowSchema.safeParse(json);
        if (parsed.success) return parsed.data.flow;
        const seed = flowSchema.shape.flow.safeParse(await get("flow.json"));
        return seed.success ? seed.data : null;
      })
      .then((flow) => current && setLoaded({ base, flow }));

    return () => {
      current = false;
    };
  }, [base]);

  return loaded && loaded.base === base ? loaded.flow : null;
}
