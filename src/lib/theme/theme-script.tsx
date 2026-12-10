import { THEME_STORAGE_KEY } from "./constants";

/** Where the side nav's open or collapsed is kept in this browser (see `sidebar.tsx`). */
export const SIDEBAR_STORAGE_KEY = "studio.sidebar";

/**
 * Runs in <head>, before the first paint, to stamp onto <html> what this browser has chosen: the resolved theme, and the side
 * nav collapsed (`data-sidebar`, which its styles read through the `side-collapsed` variant). So a refresh never shows the
 * wrong colours, or the nav open and then closing. Tiny and dependency-free; everything else about theming lives in ThemeProvider.
 * A plain script in the document, not next/script: an inline `beforeInteractive` one waits for Next's own scripts to run it.
 */
const script = `(function(){try{
var k=${JSON.stringify(THEME_STORAGE_KEY)};
var p=localStorage.getItem(k)||"system";
var r=p==="system"?(window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"):p;
var e=document.documentElement;
e.dataset.theme=r;
e.dataset.themePreference=p;
e.style.colorScheme=r;
if(localStorage.getItem(${JSON.stringify(SIDEBAR_STORAGE_KEY)})==="collapsed")e.dataset.sidebar="collapsed";
}catch(_){}})();`;

export function FirstPaintScript() {
  return <script dangerouslySetInnerHTML={{ __html: script }} />;
}
