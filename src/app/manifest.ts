import type { MetadataRoute } from "next";

import { workingCopiesOn } from "@/lib/local";

/**
 * Lets the studio be added to a phone's home screen, which is what lets iOS send it notifications. The studio on a Mac (added from the
 * Add to phone code) is named after the Mac, so it isn't mistaken for the deployed one beside it, and opens on Live.
 */
export default function manifest(): MetadataRoute.Manifest {
  const mac = workingCopiesOn() ? process.env.NEXT_PUBLIC_LOCAL_HOSTNAME?.replace(/\.local$/, "").replace(/-/g, " ") : undefined;
  return {
    name: mac ? `Studio · ${mac}` : "Studio",
    short_name: "Studio",
    start_url: mac ? "/live" : "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      { src: "/icons/studio-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/studio-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
