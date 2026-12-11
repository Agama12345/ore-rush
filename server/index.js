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
/* the cloud copy is only ever overwritten after it was read successfully, otherwise a failed read (GitHub hiccup, cold start)
   would let the empty state replace every account */
let cloudReady = !cloudOn;
const gistFetch = (url, options = {}) =>
  fetch(url, { ...options, headers: { Authorization: `Bearer ${GIST_TOKEN}`, Accept: "application/vnd.github+json", "User-Agent": "ore-rush-server", ...(options.headers || {}) } });

async function loadCloud() {
  if (!cloudOn) return true;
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
    cloudReady = true;
    return true;
  } catch (error) {
    console.log("could not load the cloud backup:", error.message);
    return false;
  }
}
/* try again until the backup is read (a few quick tries, then every 30 s in the background) */
async function loadCloudWithRetry() {
  for (let attempt = 1; attempt <= 6; attempt++) {
    if (await loadCloud()) return;
    await new Promise((r) => setTimeout(r, attempt * 3000));
  }
  console.log("the cloud backup is still unreachable: logins stay closed and nothing is overwritten until it loads");
  const timer = setInterval(async () => {
    if (await loadCloud()) clearInterval(timer);
  }, 30_000);
}

async function pushCloud(force) {
  if (!cloudOn || !cloudReady || !cloudDirty) return;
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
    if (p.has && p.account && accounts.users[p.account]) {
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
    } else if (cmd === "deleteall") {
      players.forEach((p) => p.ws.close());
      accounts = { users: {} };
      accountsDirty = true;
      saveAll();
      console.log("Wszystkie konta usunięte.");
    } else if (cmd.startsWith("delete ")) {
      const who = line.trim().split(/\s+/)[1].toLowerCase();
      if (accounts.users[who]) {
        players.forEach((p) => p.account === who && p.ws.close());
        delete accounts.users[who];
        accountsDirty = true;
        saveAll();
        console.log(`Konto ${who} usunięte.`);
      } else console.log("Nie ma takiego konta.");
    } else if (cmd.startsWith("reset ")) {
      // reset <nazwa> <nowe hasło>: the server owner can always set a new password
      const [, who, ...rest] = line.trim().split(/\s+/);
      const target = accounts.users[String(who || "").toLowerCase()];
      const pass = rest.join(" ");
      if (!target || pass.length < 4) console.log("Użycie: reset <nazwa konta> <nowe hasło (min. 4 znaki)>");
      else {
        const salt = crypto.randomBytes(16).toString("hex");
        hashPassword(pass, salt).then((hash) => {
          target.salt = salt;
          target.hash = hash;
          delete target.tokens;
          accountsDirty = true;
          saveAll();
          console.log(`Hasło konta ${target.name} zmienione.`);
        });
      }
    } else if (cmd) console.log("Komendy: stop (wyłącz serwer), list (kto jest online), reset <nazwa> <hasło>, delete <nazwa>, deleteall (usuń wszystkie konta)");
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
  if (!cloudReady) return { error: "Serwer wczytuje zapisane konta. Spróbuj za kilkanaście sekund." };
  const name = String(m.name || "").trim();
  const password = String(m.password || "");
  if (!NAME_RE.test(name)) return { error: "Nazwa: 3–16 znaków (litery, cyfry, _ lub -)." };
  if (m.mode === "token") {
    if (tooManyFailures(ip)) return { error: "Za dużo nieudanych prób. Spróbuj za kilka minut." };
    const user = accounts.users[name.toLowerCase()];
    const token = String(m.token || "");
    const hash = /^[0-9a-f]{64}$/.test(token) ? sha(token) : "";
    const now = Date.now();
    const ok = user && hash && (user.tokens || []).some((t) => t.exp > now && crypto.timingSafeEqual(Buffer.from(t.hash), Buffer.from(hash)));
    if (!ok) {
      noteFailure(ip);
      return { error: "Zapamiętane logowanie wygasło. Zaloguj się hasłem." };
    }
    return { key: name.toLowerCase(), user };
  }
  if (password.length < 4 || password.length > 64) return { error: "Hasło musi mieć 4–64 znaków." };
  const key = name.toLowerCase();
  if (tooManyFailures(ip)) return { error: "Za dużo nieudanych prób. Spróbuj za kilka minut." };

  if (m.mode === "register") {
    if (accounts.users[key]) return { error: "Taka nazwa jest już zajęta." };
    if (Object.keys(accounts.users).length >= MAX_ACCOUNTS) return { error: `Limit kont na tym serwerze (${MAX_ACCOUNTS}) jest wyczerpany.` };
    const email = String(m.email || "").trim();
    if (email && !EMAIL_RE.test(email)) return { error: "Niepoprawny adres e-mail." };
    if (email && Object.values(accounts.users).some((u) => u.email && u.email.toLowerCase() === email.toLowerCase())) return { error: "Ten e-mail jest już użyty przy innym koncie." };
    const salt = crypto.randomBytes(16).toString("hex");
    const first = Object.keys(accounts.users).length === 0; // the first account on a fresh server is the OP
    accounts.users[key] = { name, salt, hash: await hashPassword(password, salt), email, created: Date.now(), last: null, ...(first ? { op: true } : {}) };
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

/* ---------- password reset by e-mail code ----------
   Mail goes out through the Brevo HTTP API (free plan, no domain needed): set MAIL_API_KEY and MAIL_FROM
   (an e-mail address verified in Brevo). Without them the code is only printed in the server window. */
const MAIL_API_KEY = process.env.MAIL_API_KEY;
const MAIL_FROM = process.env.MAIL_FROM;
const MAIL_API = process.env.MAIL_API || "https://api.brevo.com";
const MAIL_WEBHOOK_URL = process.env.MAIL_WEBHOOK_URL; // Google Apps Script that sends through your own Gmail
const MAIL_WEBHOOK_SECRET = process.env.MAIL_WEBHOOK_SECRET || "";
const SMTP_HOST = process.env.SMTP_HOST; // e.g. smtp-mail.outlook.com (Outlook), smtp.gmail.com
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
const SMTP_PORT = Number(process.env.SMTP_PORT || 587);
const mailOn = !!(MAIL_WEBHOOK_URL || (SMTP_HOST && SMTP_USER && SMTP_PASS) || (MAIL_API_KEY && MAIL_FROM));
let smtp = null;
const resets = new Map(); // account key -> { hash, expires, tries, sentAt }
const sha = (text) => crypto.createHash("sha256").update(text).digest("hex");

async function sendMail(to, subject, text) {
  if (!mailOn) return false;
  if (!MAIL_WEBHOOK_URL && SMTP_HOST) {
    if (!smtp) {
      smtp = require("nodemailer").createTransport({ host: SMTP_HOST, port: SMTP_PORT, secure: SMTP_PORT === 465, auth: { user: SMTP_USER, pass: SMTP_PASS }, connectionTimeout: 15000, greetingTimeout: 15000, socketTimeout: 20000 });
    }
    await smtp.sendMail({ from: `"Ore Rush" <${process.env.MAIL_FROM || SMTP_USER}>`, to, subject, text });
    return true;
  }
  if (MAIL_WEBHOOK_URL) {
    const hook = await fetch(MAIL_WEBHOOK_URL, { method: "POST", headers: { "content-type": "text/plain" }, body: JSON.stringify({ secret: MAIL_WEBHOOK_SECRET, to, subject, text }) });
    const answer = (await hook.text()).trim();
    if (!hook.ok || answer !== "ok") throw new Error("mail webhook: " + answer.slice(0, 80));
    return true;
  }
  const res = await fetch(`${MAIL_API}/v3/smtp/email`, {
    method: "POST",
    headers: { "api-key": MAIL_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify({ sender: { name: "Ore Rush", email: MAIL_FROM }, to: [{ email: to }], subject, textContent: text }),
  });
  if (!res.ok) throw new Error("mail HTTP " + res.status);
  return true;
}

/* by "name" + e-mail (forgot the password) or by e-mail alone (recover the account) */
async function resetRequest(m, ip) {
  const generic = { ok: true, text: mailOn ? "Jeśli dane się zgadzają, na ten e-mail wysłano kod (ważny 10 minut)." : "Ten serwer nie wysyła e-maili. Kod pojawił się w oknie serwera – poproś właściciela serwera o jego przekazanie." };
  const email = String(m.email || "").trim().toLowerCase();
  if (!EMAIL_RE.test(email)) return { ok: false, text: "Wpisz poprawny adres e-mail." };
  if (tooManyFailures(ip)) return { ok: false, text: "Za dużo prób. Spróbuj za kilka minut." };
  noteFailure(ip); // every request counts, so nobody can spam codes
  const name = String(m.name || "").trim().toLowerCase();
  const key = Object.keys(accounts.users).find((k) => (accounts.users[k].email || "").toLowerCase() === email && (!name || k === name));
  if (!key) return generic;
  const old = resets.get(key);
  if (old && Date.now() - old.sentAt < 60_000) return { ok: false, text: "Kod został już wysłany. Następny możesz poprosić po minucie." };
  const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  resets.set(key, { hash: sha(code + key), expires: Date.now() + 10 * 60_000, tries: 0, sentAt: Date.now() });
  const user = accounts.users[key];
  const text = `Cześć ${user.name}!\n\nKod do zresetowania hasła w Ore Rush: ${code}\nNazwa Twojego konta: ${user.name}\nKod jest ważny 10 minut. Jeśli to nie Ty, zignoruj tę wiadomość.`;
  try {
    if (!(await sendMail(user.email, "Ore Rush – kod odzyskiwania konta", text))) console.log(`[KOD] konto ${user.name}: ${code} (e-mail nie jest skonfigurowany)`);
  } catch (error) {
    console.log("could not send the e-mail:", error.message);
    return { ok: false, text: "Nie udało się wysłać e-maila. Spróbuj później." };
  }
  return generic;
}

async function resetConfirm(m, ip) {
  const email = String(m.email || "").trim().toLowerCase();
  const name = String(m.name || "").trim().toLowerCase();
  const code = String(m.code || "").trim();
  const password = String(m.password || "");
  if (password.length < 4 || password.length > 64) return { ok: false, text: "Hasło musi mieć 4–64 znaków." };
  if (tooManyFailures(ip)) return { ok: false, text: "Za dużo prób. Spróbuj za kilka minut." };
  const key = Object.keys(accounts.users).find((k) => (accounts.users[k].email || "").toLowerCase() === email && (!name || k === name));
  const entry = key && resets.get(key);
  const fail = (text) => {
    noteFailure(ip);
    return { ok: false, text };
  };
  if (!entry || Date.now() > entry.expires) return fail("Kod jest błędny lub wygasł.");
  entry.tries++;
  if (entry.tries > 5) {
    resets.delete(key);
    return fail("Za dużo błędnych kodów. Poproś o nowy.");
  }
  if (!/^\d{6}$/.test(code) || !crypto.timingSafeEqual(Buffer.from(sha(code + key)), Buffer.from(entry.hash))) return fail("Kod jest błędny lub wygasł.");
  const salt = crypto.randomBytes(16).toString("hex");
  accounts.users[key].salt = salt;
  accounts.users[key].hash = await hashPassword(password, salt);
  delete accounts.users[key].tokens;
  accountsDirty = true;
  saveAll();
  resets.delete(key);
  console.log(`password reset: ${accounts.users[key].name}`);
  return { ok: true, text: `Hasło zmienione. Zaloguj się na konto „${accounts.users[key].name}”.`, name: accounts.users[key].name };
}

/* ---------- recovery key (works without any e-mail) ----------
   Every account gets a one-time recovery key like ABCD-EFGH-JKLM, shown to the player once. With the account name and
   that key the password can be reset at any time. Only a hash of the key is stored. */
/* OP: the first account created on the server, plus names listed in the OPS variable (comma separated) */
const OPS = String(process.env.OPS || "").toLowerCase().split(",").map((x) => x.trim()).filter(Boolean);
const isOpUser = (key, user) => !!(user && user.op) || OPS.includes(String(key).toLowerCase());

const KEY_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
/* "remember me" gets a random token (only its hash is stored), so the browser never keeps the password; a device keeps
   it for a year, an account holds at most 5, and changing the password drops them all */
const TOKEN_LIFE = 365 * 86_400_000;
function issueToken(user) {
  const token = crypto.randomBytes(32).toString("hex");
  const now = Date.now();
  user.tokens = [...(user.tokens || []).filter((t) => t.exp > now), { hash: sha(token), exp: now + TOKEN_LIFE }].slice(-5);
  accountsDirty = true;
  saveAll();
  return token;
}

function newRecoveryKey(user) {
  let key = "";
  for (let i = 0; i < 12; i++) key += KEY_ALPHABET[crypto.randomInt(0, KEY_ALPHABET.length)];
  const salt = crypto.randomBytes(16).toString("hex");
  user.recovery = { salt, hash: sha(key + salt) };
  accountsDirty = true;
  return `${key.slice(0, 4)}-${key.slice(4, 8)}-${key.slice(8)}`;
}
const normKey = (text) => String(text || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function resetWithKey(m, ip) {
  const key = String(m.name || "").trim().toLowerCase();
  const user = accounts.users[key];
  const password = String(m.password || "");
  if (password.length < 4 || password.length > 64) return { ok: false, text: "Hasło musi mieć 4–64 znaków." };
  if (tooManyFailures(ip)) return { ok: false, text: "Za dużo prób. Spróbuj za kilka minut." };
  const given = normKey(m.key);
  const ok = user && user.recovery && given.length === 12 && crypto.timingSafeEqual(Buffer.from(sha(given + user.recovery.salt)), Buffer.from(user.recovery.hash));
  if (!ok) {
    noteFailure(ip);
    const contact = process.env.OWNER_CONTACT ? ` Nie masz klucza? Napisz do właściciela serwera: ${process.env.OWNER_CONTACT}` : "";
    return { ok: false, text: "Nazwa konta lub klucz odzyskiwania się nie zgadza." + contact };
  }
  const salt = crypto.randomBytes(16).toString("hex");
  user.salt = salt;
  user.hash = await hashPassword(password, salt);
  delete user.tokens;
  const fresh = newRecoveryKey(user); // the old key is used up
  saveAll();
  console.log(`password reset with recovery key: ${user.name}`);
  return { ok: true, text: `Hasło zmienione. Twój NOWY klucz odzyskiwania: ${fresh} – zapisz go, stary już nie działa.`, key: fresh };
}

/* ---------- connections ---------- */
let wss;
async function start() {
  await loadCloudWithRetry();
  if (process.env.WIPE_ACCOUNTS === "1") {
    accounts = { users: {} };
    accountsDirty = true;
    saveAll();
    console.log("WIPE_ACCOUNTS=1: wszystkie konta usunięte (usuń tę zmienną po starcie).");
  }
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

const PRIVATE_ADDR = /^(::ffff:)?(127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)|^::1$|^f[cd]/i;
/* x-forwarded-for can be typed by anyone, so it only counts when the connection comes from a proxy in front of the
   server (Render, Railway, Fly connect from private addresses); the proxy appends the real client address last */
function clientIp(req) {
  const direct = req.socket.remoteAddress || "";
  const forwarded = String(req.headers["x-forwarded-for"] || "").split(",").map((s) => s.trim()).filter(Boolean);
  return forwarded.length && PRIVATE_ADDR.test(direct) ? forwarded[forwarded.length - 1] : direct;
}
const EDIT_BURST = 3000; // a chain of TNT can change a few thousand blocks at once
const EDIT_RATE = 0.3; // edits per millisecond refilled into the budget
const EDIT_REACH = 160; // blocks from the player's last known position

function attach() {
// a connection that stopped answering pings (lost Wi-Fi, closed laptop) is dropped, so its account is free again
const heartbeat = setInterval(() => {
  wss.clients.forEach((client) => {
    if (client.isAlive === false) return client.terminate();
    client.isAlive = false;
    client.ping();
  });
}, 30_000);
wss.on("close", () => clearInterval(heartbeat));
wss.on("connection", (ws, req) => {
  const ip = clientIp(req);
  let id = 0;
  let joined = false;
  let authing = false;
  let lastChat = 0;
  let lastPos = 0;
  let editBudget = EDIT_BURST;
  let editAt = Date.now();
  ws.isAlive = true;
  ws.on("pong", () => (ws.isAlive = true));

  ws.on("message", async (raw) => {
    let m;
    try {
      m = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!m || typeof m.t !== "string") return;

    if ((m.t === "reset-request" || m.t === "reset-confirm" || m.t === "reset-key") && !joined && !authing) {
      authing = true;
      try {
        const result = m.t === "reset-request" ? await resetRequest(m, ip) : m.t === "reset-key" ? await resetWithKey(m, ip) : await resetConfirm(m, ip);
        send(ws, { t: "reset-result", kind: m.t, ...result });
      } catch (error) {
        console.log("reset error:", error.message);
        send(ws, { t: "reset-result", kind: m.t, ok: false, text: "Błąd serwera." });
      } finally {
        authing = false;
      }
      return;
    }
    if (m.t === "auth" && !joined && !authing) {
      authing = true;
      try {
        const result = await authenticate(m, ip);
        if (ws.readyState !== 1) return; // the client left while the password was being checked
        if (result.error) {
          send(ws, { t: "error", text: result.error });
          return ws.close();
        }
        const giveToken = () => (m.remember && m.mode !== "token" ? issueToken(result.user) : null); // only once the sign-in really succeeds
        if (m.probe) {
          // the sign-in check at launch: confirms the account without joining the world
          const recoveryKey = result.user.recovery ? null : newRecoveryKey(result.user);
          if (recoveryKey) saveAll();
          send(ws, { t: "signed-in", name: result.user.name, recoveryKey, token: giveToken() });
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
        const recoveryKey = result.user.recovery ? null : newRecoveryKey(result.user); // shown once, only when the account has none yet
        if (recoveryKey) saveAll();
        const isOp = isOpUser(result.key, result.user);
        players.get(id).op = isOp;
        const token = giveToken();
        send(ws, { t: "welcome", id, name, op: isOp, recoveryKey, token, seed: world.seed, edits: world.edits, players: list, spawn: last || null });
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
      const now = Date.now();
      if (now - lastPos < 40) return; // the game sends 10 a second
      lastPos = now;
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
      const now = Date.now();
      editBudget = Math.min(EDIT_BURST, editBudget + (now - editAt) * EDIT_RATE);
      editAt = now;
      if (editBudget < 1) return;
      editBudget--;
      if (me.has && (Math.abs(x - me.x) > EDIT_REACH || Math.abs(z - me.z) > EDIT_REACH)) return;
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
      if (text.startsWith("/")) {
        // commands are never shown to the others; /reset <name> <new password> is for OPs only
        const reply = (line) => send(ws, { t: "chat", name: "", text: line });
        const [cmd, who, ...rest] = text.split(/\s+/);
        if (cmd.toLowerCase() === "/newkey") {
          // a logged-in player lost the recovery key: issue a fresh one (the old one stops working)
          const user = accounts.users[me.account];
          if (!user) return reply("Brak konta.");
          const fresh = newRecoveryKey(user);
          saveAll();
          return reply(`Twój NOWY klucz odzyskiwania: ${fresh} – zapisz go, stary już nie działa.`);
        }
        if (cmd.toLowerCase() !== "/reset") return reply("Nieznana komenda. Dostępne: /newkey (nowy klucz odzyskiwania), /reset nazwa nowehaslo (tylko OP)");
        if (!me.op) return reply("Tylko OP może używać tej komendy.");
        const target = accounts.users[String(who || "").toLowerCase()];
        const pass = rest.join(" ");
        if (!target || pass.length < 4) return reply("Użycie: /reset nazwa nowehaslo (hasło min. 4 znaki, konto musi istnieć)");
        const salt = crypto.randomBytes(16).toString("hex");
        hashPassword(pass, salt).then((hash) => {
          target.salt = salt;
          target.hash = hash;
          delete target.tokens;
          accountsDirty = true;
          saveAll();
          console.log(`OP ${me.name} zresetował hasło konta ${target.name}`);
          reply(`Hasło konta ${target.name} zmienione.`);
        });
        return;
      }
      console.log(`<${me.name}> ${text}`);
      broadcast({ t: "chat", name: me.name, text });
    }
  });

  ws.on("close", () => {
    if (!joined) return;
    const me = players.get(id);
    if (me && me.has && accounts.users[me.account]) {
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
