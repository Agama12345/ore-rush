const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("orerushDesktop", {
  getGraphics: () => ipcRenderer.invoke("graphics:get"),
  setGraphics: (config) => ipcRenderer.invoke("graphics:set", config),
});
