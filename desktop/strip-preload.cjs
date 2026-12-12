"use strict";
// The strip above the studio (main.cjs): its buttons ask the app, and the app tells it where the studio's history stands.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("strip", {
  act: (action) => ipcRenderer.send("strip:act", String(action)),
  onState: (listener) => ipcRenderer.on("strip:state", (_event, state) => listener(state)),
});
