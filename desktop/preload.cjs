"use strict";
// What the studio's page can ask of the app (see `src/lib/desktop-app.ts`). The app answers only its own studio's page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("studioApp", {
  // The strip above the studio has the sidebar toggle and back and forward (an app built before it lacks this).
  stripControls: true,
  version: () => ipcRenderer.invoke("studio-app:version"),
  update: () => ipcRenderer.invoke("studio-app:update"),
  website: () => ipcRenderer.invoke("studio-app:website"),
  updateWebsite: () => ipcRenderer.invoke("studio-app:update-website"),
  conventions: () => ipcRenderer.invoke("studio-app:conventions"),
  updateConventions: () => ipcRenderer.invoke("studio-app:update-conventions"),
  mode: () => ipcRenderer.invoke("studio-app:mode"),
  setMode: (mode) => ipcRenderer.invoke("studio-app:set-mode", mode),
  github: () => ipcRenderer.invoke("studio-app:github"),
  signOut: () => ipcRenderer.invoke("studio-app:sign-out"),
});

// The setup page (setup.html): a button pressed, or the password given. The app listens only while it is showing that page.
contextBridge.exposeInMainWorld("studioSetup", {
  act: (action, value) => ipcRenderer.send("studio-setup:act", String(action), typeof value === "string" ? value : ""),
});

// The page's background colour, for the strip above it (main.cjs): said when the page loads and whenever its theme may have changed.
// A theme change can ease from one colour to the other, so it is said again once that has settled.
const CLEAR = "rgba(0, 0, 0, 0)";
const colour = () => {
  const body = document.body && getComputedStyle(document.body).backgroundColor;
  return body && body !== CLEAR ? body : getComputedStyle(document.documentElement).backgroundColor;
};
let said = null;
const say = () => {
  const now = colour();
  if (!now || now === CLEAR || now === said) return;
  said = now;
  ipcRenderer.send("studio-app:background", now);
};
const sayAgain = () => {
  say();
  setTimeout(say, 600);
};

window.addEventListener("DOMContentLoaded", () => {
  say();
  const watch = new MutationObserver(sayAgain);
  watch.observe(document.documentElement, { attributes: true });
  if (document.body) watch.observe(document.body, { attributes: true });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", sayAgain);
});
