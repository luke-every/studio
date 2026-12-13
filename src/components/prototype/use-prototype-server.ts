"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import type { PrototypeVersion } from "@/lib/registry/types";

import { runServer, type Server } from "./version-menu";

/**
 * Whether a prototype's dev server is running, and the way to start or stop it: what the name menu and the notice on the canvas share. `folder` is whether the
 * prototype has an app on this machine to start at all. A server comes up and goes away without this page's say, so the page's own word (starting, stopping) holds only until what it reads says
 * something else (a Live version with an address is a server running).
 */
export function usePrototypeServer(slug: string, versions: PrototypeVersion[], say: (message: string, problem: boolean) => void) {
  const router = useRouter();
  const running = versions.some((version) => version.live && !!version.liveUrl);
  const [said, setSaid] = useState<{ was: boolean; state: Server } | null>(null);
  const server: Server = said && said.was === running ? said.state : running ? "running" : "stopped";
  const setServer = (state: Server) => setSaid({ was: running, state });

  const [folder, setFolder] = useState(false);
  useEffect(() => {
    let current = true;
    void fetch(`/api/reveal?slug=${encodeURIComponent(slug)}`, { cache: "no-store" })
      .then((response) => (response.ok ? response.json() : { folder: false }))
      .then((found: { folder: boolean }) => current && setFolder(found.folder))
      .catch(() => current && setFolder(false));
    return () => {
      current = false;
    };
  }, [slug]);

  // While this page has the prototype open and in view, the studio is told every half minute, so its server is not stopped for being unused.
  useEffect(() => {
    if (server !== "running") return;
    const beat = () => {
      if (document.visibilityState === "visible") void fetch(`/api/dev-server?slug=${encodeURIComponent(slug)}&action=touch`, { method: "POST" }).catch(() => {});
    };
    beat();
    const timer = window.setInterval(beat, 30_000);
    document.addEventListener("visibilitychange", beat);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", beat);
    };
  }, [slug, server]);

  const run = (action: "start" | "stop") => runServer(slug, action, setServer, say, () => router.refresh());
  return { server, setServer, folder, start: () => run("start"), stop: () => run("stop") };
}
export type PrototypeServer = ReturnType<typeof usePrototypeServer>;
