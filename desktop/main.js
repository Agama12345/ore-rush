const { app, BrowserWindow, shell, Menu, dialog, ipcMain } = require("electron");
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
   (differential download from GitHub Releases), tells the player what is new and how big it is. */
const fs = require("node:fs");

function readChangelog() {
  try {
    return fs.readFileSync(path.join(__dirname, "changelog.txt"), "utf8").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  } catch {
    return [];
  }
}
const mb = (bytes) => (bytes / 1048576).toFixed(1).replace(".", ",") + " MB";

/* small banner drawn on top of the game page (no preload needed) */
function showBanner(win, { title, lines = [], footer = "", progress = null, sticky = false, id = "orerush-banner" }) {
  const payload = JSON.stringify({ title, lines, footer, progress, sticky, id });
  win.webContents
    .executeJavaScript(`(() => {
      const d = ${payload};
      let el = document.getElementById(d.id);
      if (!el) {
        el = document.createElement("div");
        el.id = d.id;
        el.style.cssText = "position:fixed;right:16px;bottom:16px;z-index:99999;max-width:360px;padding:14px 16px;border-radius:10px;background:rgba(18,22,30,.94);color:#f2f5f8;font:13px/1.45 system-ui,sans-serif;box-shadow:0 6px 24px rgba(0,0,0,.5);border:1px solid #4aa3ff";
        document.body.appendChild(el);
      }
      const esc = (t) => String(t).replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" }[c]));
      el.innerHTML = '<div style="font-weight:700;font-size:14px;margin-bottom:6px">' + esc(d.title) + "</div>" +
        (d.lines.length ? '<ul style="margin:0 0 8px 18px;padding:0">' + d.lines.map((l) => "<li>" + esc(l) + "</li>").join("") + "</ul>" : "") +
        (d.progress !== null ? '<div style="height:6px;background:#2c3544;border-radius:3px;overflow:hidden;margin:6px 0"><div style="height:100%;width:' + d.progress + '%;background:#4aa3ff"></div></div>' : "") +
        (d.footer ? '<div style="color:#9fb0c3">' + esc(d.footer) + "</div>" : "") +
        '<button style="margin-top:8px;padding:4px 12px;border:0;border-radius:5px;background:#4aa3ff;color:#fff;cursor:pointer" onclick="this.parentNode.remove()">OK</button>';
      clearTimeout(el._t);
      if (!d.sticky) el._t = setTimeout(() => el.remove(), 20000);
    })()`)
    .catch(() => {});
}

function setupAutoUpdate(win) {
  if (!app.isPackaged) return; // not when running from source
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;

  const stateFile = path.join(app.getPath("userData"), "last-version.txt");
  let last = "";
  try { last = fs.readFileSync(stateFile, "utf8").trim(); } catch {}
  if (last !== app.getVersion()) {
    win.webContents.once("did-finish-load", () =>
      setTimeout(() => showBanner(win, { title: `Zaktualizowano do wersji ${app.getVersion()}`, lines: readChangelog(), footer: "Co nowego w tej wersji", sticky: true, id: "orerush-whatsnew" }), 1500),
    );
  }
  try { fs.writeFileSync(stateFile, app.getVersion()); } catch {}

  autoUpdater.on("checking-for-update", () => console.log("[ORERUSH] Checking for updates"));
  autoUpdater.on("update-not-available", () => console.log("[ORERUSH] Up to date"));
  autoUpdater.on("error", (error) => {
    console.log("[ORERUSH] Update check failed:", error && error.message);
  });
  autoUpdater.on("update-available", (info) => {
    const full = info.files && info.files[0] && info.files[0].size ? mb(info.files[0].size) : "?";
    let notes = [];
    if (typeof info.releaseNotes === "string") notes = info.releaseNotes.replace(/<[^>]+>/g, "\n").split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
    showBanner(win, {
      title: `Nowa aktualizacja ${info.version}`,
      lines: notes,
      footer: `Pełny rozmiar wersji: ${full}. Pobieram tylko zmiany…`,
      progress: 0,
      sticky: true,
      id: "orerush-update",
    });
  });
  autoUpdater.on("download-progress", (p) => {
    showBanner(win, {
      title: "Pobieranie aktualizacji",
      footer: `${mb(p.transferred)} z ${mb(p.total)} (do pobrania łącznie) · ${Math.round(p.percent)}%`,
      progress: Math.round(p.percent),
      sticky: true,
      id: "orerush-update",
    });
  });
  autoUpdater.on("update-downloaded", (info) => {
    showBanner(win, { title: `Aktualizacja ${info.version} pobrana`, footer: "Uruchom grę ponownie, aby ją zainstalować.", progress: 100, sticky: true, id: "orerush-update" });
    dialog
      .showMessageBox(win, {
        type: "info",
        title: "Ore Rush",
        message: `Nowa wersja ${info.version} jest gotowa.`,
        detail: "Co nowego:\n• " + (readChangelog().join("\n• ") || "drobne poprawki") + "\n\nUruchom ponownie grę, aby ją zainstalować. Jeśli wybierzesz „Później”, zainstaluje się po zamknięciu gry.",
        buttons: ["Uruchom ponownie", "Później"],
        defaultId: 0,
        cancelId: 1,
      })
      .then(({ response }) => {
        if (response === 0) autoUpdater.quitAndInstall(true, true);
      });
  });

  // check now, retry once if the network was not ready yet, then every 15 minutes while the game is open
  const check = () => autoUpdater.checkForUpdates().catch(() => {});
  win.webContents.once("did-finish-load", () => {
    check();
    setTimeout(check, 30000);
  });
  setInterval(check, 15 * 60 * 1000);
}

/* Update check inside the launcher: the new version is downloaded and installed BEFORE the game starts,
   with a progress bar, and the game restarts by itself. If anything fails the player can just play. */
function setupLauncherUpdate(win) {
  const send = (state, text, percent) => {
    if (!win.isDestroyed()) win.webContents.send("update:status", { state, text, percent: percent ?? null });
  };
  if (!app.isPackaged) return send("none", "");
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = false;
  let busy = false;
  const giveUp = setTimeout(() => { if (!busy) send("none", ""); }, 12000);
  autoUpdater.on("checking-for-update", () => send("checking", "Sprawdzanie aktualizacji…"));
  autoUpdater.on("update-not-available", () => { clearTimeout(giveUp); send("none", "Masz najnowszą wersję"); });
  autoUpdater.on("update-available", (info) => {
    busy = true;
    clearTimeout(giveUp);
    send("downloading", `Pobieranie wersji ${info.version}…`, 0);
  });
  autoUpdater.on("download-progress", (p) =>
    send("downloading", `Pobieranie aktualizacji: ${mb(p.transferred)} z ${mb(p.total)}`, Math.round(p.percent))
  );
  autoUpdater.on("update-downloaded", (info) => {
    send("installing", `Instaluję wersję ${info.version}… gra uruchomi się sama`, 100);
    setTimeout(() => autoUpdater.quitAndInstall(true, true), 1500);
  });
  autoUpdater.on("error", (error) => {
    clearTimeout(giveUp);
    console.log("[ORERUSH] Launcher update failed:", error && error.message);
    busy = false;
    send("none", "Nie udało się sprawdzić aktualizacji (możesz grać)");
  });
  win.webContents.once("did-finish-load", () => setTimeout(() => autoUpdater.checkForUpdates().catch(() => {}), 400));
}

/* ---- Launcher + graphics mode (like the BeamNG.drive launcher). The game draws with WebGL, which Chromium runs on
   top of ANGLE. The mode is chosen in a small launcher window before the game starts, because ANGLE reads it when the
   GPU process starts; the game is then relaunched with it:
     d3d11  - DirectX 11, the standard mode: the whole loaded world is drawn
     d3d12  - "DirectX 12": no frame limit, longer view distance (up to 16 chunks), vsync stays on
     sodium - Sodium style: only what the player can see is drawn (the game reads the mode and turns culling on).
              It draws on DirectX 11: ANGLE's Vulkan backend gives a white screen in Chromium's WebGL on Windows.
   If a non-default mode never shows a picture (or the GPU process crashes) the game falls back to DirectX 11. ---- */
const GFX_FILE = path.join(app.getPath("userData"), "graphics.json");
const GFX_DEFAULT = { api: "d3d11", skipLauncher: false, pending: false, fellBack: false };
// D3D11-on-12 is a translation layer and was the reason this mode ran badly: all modes draw on native DirectX 11 now
const ANGLE_BACKEND = { d3d11: "d3d11", d3d12: "d3d11", sodium: "d3d11" };
const GAME_FLAG = "--orerush-game";

function readGfx() {
  try {
    const saved = JSON.parse(fs.readFileSync(GFX_FILE, "utf8"));
    if (saved.api === "vulkan") saved.api = "sodium"; // old name
    return { ...GFX_DEFAULT, ...saved, api: ANGLE_BACKEND[saved.api] ? saved.api : "d3d11" };
  } catch {
    return { ...GFX_DEFAULT };
  }
}
function writeGfx(config) {
  try {
    fs.writeFileSync(GFX_FILE, JSON.stringify(config));
  } catch {}
}

let gfx = readGfx();
const gamePhase = process.argv.includes(GAME_FLAG) || gfx.skipLauncher;
if (gamePhase && gfx.pending && gfx.api !== "d3d11") gfx = { ...gfx, api: "d3d11", pending: false, fellBack: true }; // last start with this mode never finished
const activeGfx = { ...gfx };
let pictureShown = false;

if (gamePhase) {
  writeGfx({ ...gfx, pending: gfx.api !== "d3d11" });
  app.commandLine.appendSwitch("use-angle", ANGLE_BACKEND[gfx.api]);
  app.commandLine.appendSwitch("ignore-gpu-blocklist");
  app.commandLine.appendSwitch("enable-gpu-rasterization");
  if (gfx.api === "d3d12") {
    app.commandLine.appendSwitch("disable-frame-rate-limit");
  }
} else {
  app.disableHardwareAcceleration(); // the launcher is plain HTML, it does not need the GPU
}

function relaunch(extraArgs) {
  app.relaunch({ args: process.argv.slice(1).filter((a) => a !== GAME_FLAG).concat(extraArgs) });
  app.exit(0);
}

ipcMain.handle("launcher:get", () => ({ api: gfx.api, skipLauncher: gfx.skipLauncher, fellBack: gfx.fellBack, version: app.getVersion() }));
ipcMain.handle("launcher:play", (_event, config) => {
  const api = config && ANGLE_BACKEND[config.api] ? config.api : "d3d11";
  writeGfx({ api, skipLauncher: !!(config && config.skipLauncher), pending: false, fellBack: false });
  relaunch([GAME_FLAG]);
});
ipcMain.handle("graphics:ready", () => {
  pictureShown = true;
  writeGfx({ ...readGfx(), api: activeGfx.api, pending: false, fellBack: activeGfx.fellBack });
});
const discord = require("./discord");
ipcMain.on("presence:set", (_event, info) => {
  try {
    discord.setPresence(info || {});
  } catch {}
});
app.on("before-quit", () => discord.stop());
ipcMain.handle("graphics:get", () => ({ api: activeGfx.api, fellBack: activeGfx.fellBack }));
ipcMain.handle("graphics:openLauncher", () => {
  writeGfx({ ...readGfx(), skipLauncher: false, pending: false });
  relaunch([]);
});
app.on("child-process-gone", (_event, details) => {
  if (gamePhase && details.type === "GPU" && activeGfx.api !== "d3d11" && details.reason !== "clean-exit") {
    writeGfx({ ...GFX_DEFAULT, skipLauncher: true, fellBack: true });
    relaunch([GAME_FLAG]);
  }
});

function createLauncher() {
  const win = new BrowserWindow({
    width: 680,
    height: 470,
    resizable: false,
    maximizable: false,
    title: "Ore Rush",
    backgroundColor: "#12161e",
    autoHideMenuBar: true,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      preload: path.join(__dirname, "preload.js"),
    },
  });
  Menu.setApplicationMenu(null);
  win.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  win.loadFile(path.join(__dirname, "launcher.html"));
  setupLauncherUpdate(win);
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
      additionalArguments: [`--orerush-api=${activeGfx.api}`],
      preload: path.join(__dirname, "preload.js"),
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
  // the game loaded fine with this backend: do not fall back next time
  // watchdog: a mode that never shows a picture (white screen) falls back to DirectX 11
  win.webContents.once("did-finish-load", () =>
    setTimeout(() => {
      if (!pictureShown && activeGfx.api !== "d3d11") {
        writeGfx({ ...GFX_DEFAULT, skipLauncher: true, fellBack: true });
        relaunch([GAME_FLAG]);
      }
    }, 20000)
  );

  setupAutoUpdate(win);
}

app.whenReady().then(() => {
  if (!gamePhase) {
    createLauncher();
    return;
  }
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
