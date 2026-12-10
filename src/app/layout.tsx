import type { Metadata, Viewport } from "next";

import { NoPageZoom } from "@/components/shell/no-page-zoom";
import { FirstPaintScript, ThemeProvider } from "@/lib/theme";

import "./globals.css";

export const metadata: Metadata = {
  title: "Studio",
  description: "Explore what we're making.",
};

/** Tells the browser both schemes exist, so the blank page before the stylesheet arrives is dark for someone on dark, not white. */
// Pinned so Safari doesn't tint its toolbar from whatever colour a prototype puts at the top of the page.
export const viewport: Viewport = {
  colorScheme: "light dark",
  // So the tab bar can sit above the home indicator.
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#121211" },
  ],
};

/**
 * The document, and nothing else.
 *
 * The studio itself lives in the (studio) group, so the door at /unlock can
 * render without the nav — and, more importantly, without the studio's
 * contents being fetched for someone who has not come in yet.
 */
export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" suppressHydrationWarning className="h-full antialiased">
      <head>
        <FirstPaintScript />
      </head>
      <body className="min-h-full">
        <NoPageZoom />
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
