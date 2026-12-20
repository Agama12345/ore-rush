const { contextBridge, ipcRenderer } = require("electron");

const apiArg = process.argv.find((a) => a.startsWith("--orerush-api="));
// the game page; `api` is known synchronously so the game can pick its renderer settings before it starts
contextBridge.exposeInMainWorld("orerushDesktop", {
  api: apiArg ? apiArg.slice("--orerush-api=".length) : "d3d11",
  getGraphics: () => ipcRenderer.invoke("graphics:get"),
  openLauncher: () => ipcRenderer.invoke("graphics:openLauncher"),
  ready: () => ipcRenderer.invoke("graphics:ready"),
  setPresence: (info) => ipcRenderer.send("presence:set", info),
});

// the launcher page
contextBridge.exposeInMainWorld("orerushLauncher", {
  get: () => ipcRenderer.invoke("launcher:get"),
  play: (config) => ipcRenderer.invoke("launcher:play", config),
  onUpdate: (callback) => ipcRenderer.on("update:status", (_event, status) => callback(status)),
});
