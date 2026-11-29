/* Discord Rich Presence for the desktop app (main process only).
   Needs only the public application ID, no token or client secret.
   If Discord is not running the game just keeps going and tries again later. */
const { Client } = require("@xhayper/discord-rpc");

const CLIENT_ID = "1576656180347011184";
const RETRY_MS = 30_000;

let client = null;
let retryTimer = null;
let stopped = false;
const startedAt = new Date();

function dropClient() {
  const old = client;
  client = null;
  if (old) old.destroy().catch(() => {});
}

function scheduleRetry(retryMs) {
  dropClient();
  if (stopped || retryTimer) return;
  retryTimer = setTimeout(() => {
    retryTimer = null;
    connect(retryMs);
  }, retryMs);
}

function connect(retryMs) {
  if (stopped) return;
  const c = new Client({ clientId: CLIENT_ID });
  client = c;
  c.on("ready", () => {
    if (!c.user) return;
    c.user
      .setActivity({
        details: "Gra w Ore Rush",
        state: "Kopie w kopalni",
        startTimestamp: startedAt,
        instance: false,
      })
      .catch(() => {});
  });
  c.on("disconnected", () => scheduleRetry(retryMs));
  c.on("error", () => {});
  c.login().catch(() => scheduleRetry(retryMs));
}

function startDiscord(options = {}) {
  stopped = false;
  try {
    connect(options.retryMs ?? RETRY_MS);
  } catch {
    /* Rich Presence is optional, never let it break the game */
  }
}

function stopDiscord() {
  stopped = true;
  if (retryTimer) clearTimeout(retryTimer);
  retryTimer = null;
  dropClient();
}

module.exports = { startDiscord, stopDiscord };
