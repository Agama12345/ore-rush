/* Ore Rush multiplayer server.
   Start:  cd server && npm install && node index.js [port]      (default port 8080)
   Players connect to ws://<your address>:<port> and sign in with an account (name + password, optional e-mail).
   The server keeps one world: its seed and every block the players changed (world.json), the accounts and where each
   player stood when they left (accounts.json). Every game client generates the same terrain from the seed and applies
   the same list of changes, so nothing else is simulated here. */
const { WebSocketServer } = require("ws");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const DIR = process.env.DATA_DIR || __dirname;
const WORLD_FILE = path.join(DIR, "world.json");
const ACCOUNTS_FILE = path.join(DIR, "accounts.json");
const MAX_PLAYERS = 16;
const MAX_ACCOUNTS = Number(process.env.MAX_ACCOUNTS || 3);
const MAX_EDITS = 2_000_000;

/* ---------- storage ---------- */
function readJson(file, fallback) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}
function writeJson(file, data) {
  const tmp = file + ".tmp";
  fs.writeFileSync(tmp, JSON.stringify(data));
  fs.renameSync(tmp, file); // never leaves a half written file behind
}

let world = { seed: Math.floor(Math.random() * 1_000_000), edits: {} };
const savedWorld = readJson(WORLD_FILE, null);
if (savedWorld && Number.isFinite(savedWorld.seed) && savedWorld.edits && typeof savedWorld.edits === "object") world = savedWorld;
let editCount = Object.keys(world.edits).length;

let accounts = readJson(ACCOUNTS_FILE, { users: {} });
if (!accounts.users || typeof accounts.users !== "object") accounts = { users: {} };

const players = new Map(); // id -> { ws, name, account, x, y, z, yaw, pitch, has }

/* ---------- optional cloud backup (for hosts without a disk, e.g. Render free) ----------
   Set GITHUB_TOKEN (a token with the "gist" permission) and GIST_ID (an existing private gist) as environment
   variables. The server then keeps accounts and the world in that gist and loads them back after every restart. */
const GIST_ID = process.env.GIST_ID;
const GIST_TOKEN = process.env.GITHUB_TOKEN;
const GIST_API = process.env.GIST_API || "https://api.github.com";
const zlib = require("node:zlib");
const cloudOn = !!(GIST_ID && GIST_TOKEN);
let lastPush = 0;
let cloudDirty = false;
const gistFetch = (url, options = {}) =>
  fetch(url, { ...options, headers: { Authorization: `Bearer ${GIST_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "ore-rush-server", ...(options.headers || {}) } });

async function loadCloud() {
  if (!cloudOn) return;
  try {
    const res = await gistFetch(`${GIST_API}/gists/${GIST_ID}`);
    if (!res.ok) throw new Error("HTTP " + res.status);
    const gist = await res.json();
    const read = async (name) => {
      const f = gist.files && gist.files[name];
      if (!f) return null;
      return f.truncated ? await (await gistFetch(f.raw_url)).text() : f.content;
    };
    const acc = await read("accounts.json");
    if (acc) {
      const parsed = JSON.parse(acc);
      if (parsed && parsed.users) accounts = parsed;
    }
    const w = await read("world.json.gz.b64");
    if (w) {
      const parsed = JSON.parse(zlib.gunzipSync(Buffer.from(w, "base64")).toString("utf8"));
      if (Number.isFinite(parsed.seed) && parsed.edits) {
        world = parsed;
        editCount = Object.keys(world.edits).length;
      }
    }
    console.log(`cloud backup loaded: ${Object.keys(accounts.users).length} accounts, ${editCount} changes`);
  } catch (error) {
    console.log("could not load the cloud backup:", error.message);
  }
}

async function pushCloud(force) {
  if (!cloudOn || !cloudDirty) return;
  if (!force && Date.now() - lastPush < 20_000) return;
  lastPush = Date.now();
  cloudDirty = false;
  try {
    const files = {
      "accounts.json": { content: JSON.stringify(accounts) },
      "world.json.gz.b64": { content: zlib.gzipSync(Buffer.from(JSON.stringify(world))).toString("base64") },
    };
    const res = await gistFetch(`${GIST_API}/gists/${GIST_ID}`, { method: "PATCH", body: JSON.stringify({ files }), headers: { "Content-Type": "application/json" } });
    if (!res.ok) throw new Error("HTTP " + res.status);
  } catch (error) {
    cloudDirty = true;
    console.log("could not save the cloud backup:", error.message);
  }
}

let worldDirty = false;
let accountsDirty = false;
function saveAll() {
  try {
    if (worldDirty) {
      writeJson(WORLD_FILE, world);
      worldDirty = false;
      cloudDirty = true;
    }
    if (accountsDirty) {
      writeJson(ACCOUNTS_FILE, accounts);
      accountsDirty = false;
      cloudDirty = true;
    }
  } catch (error) {
    console.log("could not save:", error.message);
  }
}
const rememberPositions = () => {
  players.forEach((p) => {
    if (p.has && p.account) {
      accounts.users[p.account].last = { x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch };
      accountsDirty = true;
    }
  });
};
setInterval(() => {
  rememberPositions();
  saveAll();
  pushCloud(false);
}, 10_000);
let closing = false;
const shutdown = () => {
  if (closing) return;
  closing = true;
  rememberPositions();
  saveAll();
  const done = () => process.exit(0);
  setTimeout(done, 5000);
  pushCloud(true).then(done, done);
};
process.on("SIGINT", shutdown);
// commands typed into the server window: stop (save and quit), list (who is online), help
require("node:readline")
  .createInterface({ input: process.stdin })
  .on("line", (line) => {
    const cmd = line.trim().toLowerCase();
    if (cmd === "stop" || cmd === "exit") {
      console.log("Zapisuję świat i wyłączam serwer…");
      shutdown();
    } else if (cmd === "list") {
      console.log(players.size ? [...players.values()].map((p) => p.name).join(", ") : "Nikogo nie ma online.");
    } else if (cmd) console.log("Komendy: stop (wyłącz serwer), list (kto jest online)");
  })
  .on("close", () => {});
process.on("SIGTERM", shutdown);

/* ---------- accounts ---------- */
const NAME_RE = /^[\p{L}\p{N}_-]{3,16}$/u;
const EMAIL_RE = /^[^\s@]{1,64}@[^\s@]{1,190}\.[^\s@]{2,}$/;
const hashPassword = (password, salt) =>
  new Promise((resolve, reject) => crypto.scrypt(password, salt, 64, (error, key) => (error ? reject(error) : resolve(key.toString("hex"))))); 

const failures = new Map(); // ip -> [timestamps of failed sign-ins]
function tooManyFailures(ip) {
  const now = Date.now();
  const list = (failures.get(ip) || []).filter((t) => now - t < 10 * 60_000);
  failures.set(ip, list);
  return list.length >= 8;
}
const noteFailure = (ip) => failures.set(ip, [...(failures.get(ip) || []), Date.now()]);

async function authenticate(m, ip) {
  const name = String(m.name || "").trim();
  const password = String(m.password || "");
  if (!NAME_RE.test(name)) return { error: "Nazwa: 3–16 znaków (litery, cyfry, _ lub -)." };
  if (password.length < 4 || password.length > 64) return { error: "Hasło musi mieć 4–64 znaków." };
  const key = name.toLowerCase();
  if (tooManyFailures(ip)) return { error: "Za dużo nieudanych prób. Spróbuj za kilka minut." };

  if (m.mode === "register") {
    if (accounts.users[key]) return { error: "Taka nazwa jest już zajęta." };
    if (Object.keys(accounts.users).length >= MAX_ACCOUNTS) return { error: `Limit kont na tym serwerze (${MAX_ACCOUNTS}) jest wyczerpany.` };
    const email = String(m.email || "").trim();
    if (email && !EMAIL_RE.test(email)) return { error: "Niepoprawny adres e-mail." };
    const salt = crypto.randomBytes(16).toString("hex");
    accounts.users[key] = { name, salt, hash: await hashPassword(password, salt), email, created: Date.now(), last: null };
    accountsDirty = true;
    saveAll();
    console.log(`new account: ${name}`);
    return { key, user: accounts.users[key] };
  }

  const user = accounts.users[key];
  const ok = user && crypto.timingSafeEqual(Buffer.from(await hashPassword(password, user.salt), "hex"), Buffer.from(user.hash, "hex"));
  if (!ok) {
    noteFailure(ip);
    return { error: "Zła nazwa lub hasło." };
  }
  return { key, user };
}

/* ---------- connections ---------- */
let wss;
async function start() {
  await loadCloud();
  wss = new WebSocketServer({ port: PORT, maxPayload: 64 * 1024 });
  attach();
}

let nextId = 1;

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
const broadcast = (msg, exceptId) => {
  const data = JSON.stringify(msg);
  players.forEach((p, id) => id !== exceptId && p.ws.readyState === 1 && p.ws.send(data));
};
const cleanSkin = (s) => (typeof s === "string" && s.length < 30000 && /^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(s) ? s : null);
const cleanArmor = (a) => (Number.isInteger(a) && a <= 0 && a > -5000 ? a : 0);
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);

function attach() {
wss.on("connection", (ws, req) => {
  const ip = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "").split(",")[0].trim();
  let id = 0;
  let joined = false;
  let authing = false;
  let lastChat = 0;

  ws.on("message", async (raw) => {
    let m;
    try {
      m = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!m || typeof m.t !== "string") return;

    if (m.t === "auth" && !joined && !authing) {
      authing = true;
      try {
        const result = await authenticate(m, ip);
        if (result.error) {
          send(ws, { t: "error", text: result.error });
          return ws.close();
        }
        if (players.size >= MAX_PLAYERS) {
          send(ws, { t: "error", text: "Serwer jest pełny." });
          return ws.close();
        }
        for (const p of players.values()) {
          if (p.account === result.key) {
            send(ws, { t: "error", text: "To konto jest już zalogowane." });
            return ws.close();
          }
        }
        id = nextId++;
        joined = true;
        const name = result.user.name;
        const last = result.user.last;
        players.set(id, { ws, name, skin: cleanSkin(m.skin), armor: cleanArmor(m.armor), account: result.key, x: last ? last.x : 0, y: last ? last.y : 0, z: last ? last.z : 0, yaw: last ? last.yaw : 0, pitch: last ? last.pitch : 0, has: !!last });
        const list = [];
        players.forEach((p, pid) => pid !== id && list.push({ id: pid, name: p.name, skin: p.skin, armor: p.armor, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch }));
        send(ws, { t: "welcome", id, name, seed: world.seed, edits: world.edits, players: list, spawn: last || null });
        broadcast({ t: "join", id, name, skin: players.get(id).skin, armor: players.get(id).armor }, id);
        console.log(`+ ${name} (#${id}) joined, ${players.size} online`);
      } catch (error) {
        console.log("auth error:", error.message);
        send(ws, { t: "error", text: "Błąd serwera przy logowaniu." });
        ws.close();
      } finally {
        authing = false;
      }
      return;
    }
    if (!joined) return;
    const me = players.get(id);
    if (!me) return;

    if (m.t === "pos") {
      me.x = num(m.x, -1e6, 1e6);
      me.y = num(m.y, -2000, 3000);
      me.z = num(m.z, -1e6, 1e6);
      me.yaw = num(m.yaw, -10, 10);
      me.pitch = num(m.pitch, -3, 3);
      me.has = true;
      broadcast({ t: "pos", id, x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch }, id);
    } else if (m.t === "armor") {
      me.armor = cleanArmor(m.a);
      broadcast({ t: "armor", id, a: me.armor }, id);
    } else if (m.t === "edit") {
      const x = Math.floor(num(m.x, -1e6, 1e6));
      const y = Math.floor(num(m.y, -1000, 999));
      const z = Math.floor(num(m.z, -1e6, 1e6));
      const b = Math.floor(num(m.b, 0, 255));
      const key = `${x},${y},${z}`;
      if (!(key in world.edits)) {
        if (editCount >= MAX_EDITS) return;
        editCount++;
      }
      world.edits[key] = b;
      worldDirty = true;
      broadcast({ t: "edit", x, y, z, b }, id);
    } else if (m.t === "chat") {
      const now = Date.now();
      if (now - lastChat < 500) return;
      lastChat = now;
      const text = String(m.text || "").slice(0, 200).trim();
      if (!text) return;
      console.log(`<${me.name}> ${text}`);
      broadcast({ t: "chat", name: me.name, text });
    }
  });

  ws.on("close", () => {
    if (!joined) return;
    const me = players.get(id);
    if (me && me.has) {
      accounts.users[me.account].last = { x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch };
      accountsDirty = true;
      saveAll();
    }
    players.delete(id);
    broadcast({ t: "leave", id });
    console.log(`- ${me ? me.name : "#" + id} left, ${players.size} online`);
  });
  ws.on("error", () => {});
});

wss.on("listening", () =>
  console.log(`Ore Rush server on port ${PORT}, world seed ${world.seed}, ${editCount} saved changes, ${Object.keys(accounts.users).length}/${MAX_ACCOUNTS} accounts`)
);

}
start();
