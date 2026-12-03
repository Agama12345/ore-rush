const { contextBridge, ipcRenderer } = require("electron");

// the game page
contextBridge.exposeInMainWorld("orerushDesktop", {
  getGraphics: () => ipcRenderer.invoke("graphics:get"),
  openLauncher: () => ipcRenderer.invoke("graphics:openLauncher"),
  ready: () => ipcRenderer.invoke("graphics:ready"),
});

// the launcher page
contextBridge.exposeInMainWorld("orerushLauncher", {
  get: () => ipcRenderer.invoke("launcher:get"),
  play: (config) => ipcRenderer.invoke("launcher:play", config),
});
