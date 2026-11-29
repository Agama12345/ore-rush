const { app, BrowserWindow, shell, Menu } = require("electron");
const path = require("node:path");
const { Client } = require("@xhayper/discord-rpc");

const CLIENT_ID = "1576656180347011184";

let rpc;
let rpcConnected = false;
const gameStart = new Date();

function connectDiscord() {
  try {
    rpc = new Client({ clientId: CLIENT_ID });

    rpc.on("ready", () => {
      console.log("[ORERUSH] Discord RPC connected!");

      rpcConnected = true;

      rpc.user?.setActivity({
        details: "Exploring the world",
        state: "Mining ores",
        startTimestamp: gameStart,
        largeImageKey: "orerush_logo",
        largeImageText: "ORERUSH",
      });
    });

    rpc.login().catch((error) => {
      console.log("[ORERUSH] Discord unavailable:", error.message);
    });
  } catch (error) {
    console.error("[ORERUSH] RPC error:", error);
  }
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1280,
    height: 720,
    minWidth: 800,
    minHeight: 500,
    title: "Ore Rush",
    backgroundColor: "#8fc7ff",
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  Menu.setApplicationMenu(null);
  win.once("ready-to-show", () => win.show());

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event) => event.preventDefault());

  win.loadFile(path.join(__dirname, "game", "index.html"));
}

app.whenReady().then(() => {
  connectDiscord();
  createWindow();

  app.on("activate", () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on("before-quit", () => {
  if (rpcConnected) {
    rpc.user?.clearActivity();
  }
  rpc?.destroy();
});

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});
