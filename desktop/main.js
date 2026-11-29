const { app, BrowserWindow, shell, Menu, dialog } = require("electron");
const path = require("node:path");
const { Client } = require("@xhayper/discord-rpc");
const { autoUpdater } = require("electron-updater");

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

/* Updates: the installed game downloads only the changed parts of the new version
   (differential download from GitHub Releases), then offers a restart. */
function setupAutoUpdate(win) {
  if (!app.isPackaged) return; // not when running from source
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  autoUpdater.on("error", (error) => {
    console.log("[ORERUSH] Update check failed:", error && error.message);
  });
  autoUpdater.on("update-available", (info) => {
    console.log("[ORERUSH] Downloading update", info.version);
  });
  autoUpdater.on("update-downloaded", (info) => {
    dialog
      .showMessageBox(win, {
        type: "info",
        title: "Ore Rush",
        message: `Nowa wersja ${info.version} jest gotowa.`,
        detail: "Uruchom ponownie grę, aby ją zainstalować. Jeśli wybierzesz „Później”, zainstaluje się po zamknięciu gry.",
        buttons: ["Uruchom ponownie", "Później"],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) autoUpdater.quitAndInstall(true, true);
      });
  });

  autoUpdater.checkForUpdates().catch(() => {});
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

  setupAutoUpdate(win);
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
