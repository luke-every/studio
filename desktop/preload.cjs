"use strict";
// What the studio's page can ask of the app (see `src/lib/desktop-app.ts`). The app answers only its own studio's page.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("studioApp", {
  version: () => ipcRenderer.invoke("studio-app:version"),
  update: () => ipcRenderer.invoke("studio-app:update"),
});
