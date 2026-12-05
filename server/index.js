/* Ore Rush multiplayer server.
   Start:  cd server && npm install && node index.js [port]      (default port 8080)
   Players connect to ws://<your address>:<port>. The server keeps one world: its seed and every block the players
   changed (saved to world.json), relays positions and chat. Nothing else is simulated here: every game client
   generates the same terrain from the seed and applies the same list of changes. */
const { WebSocketServer } = require("ws");
const fs = require("node:fs");
const path = require("node:path");

const PORT = Number(process.argv[2] || process.env.PORT || 8080);
const FILE = path.join(__dirname, "world.json");
const MAX_PLAYERS = 16;
const MAX_EDITS = 2_000_000;

let world = { seed: Math.floor(Math.random() * 1_000_000), edits: {} };
try {
  const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
  if (Number.isFinite(saved.seed) && saved.edits && typeof saved.edits === "object") world = saved;
} catch {}

let dirty = false;
setInterval(() => {
  if (!dirty) return;
  dirty = false;
  try {
    fs.writeFileSync(FILE, JSON.stringify(world));
  } catch (error) {
    console.log("could not save the world:", error.message);
  }
}, 10_000);
process.on("SIGINT", () => {
  try {
    fs.writeFileSync(FILE, JSON.stringify(world));
  } catch {}
  process.exit(0);
});

const wss = new WebSocketServer({ port: PORT, maxPayload: 16 * 1024 });
const players = new Map(); // id -> { ws, name, x, y, z, yaw, pitch }
let nextId = 1;

const send = (ws, msg) => ws.readyState === 1 && ws.send(JSON.stringify(msg));
const broadcast = (msg, exceptId) => {
  const data = JSON.stringify(msg);
  players.forEach((p, id) => id !== exceptId && p.ws.readyState === 1 && p.ws.send(data));
};
const num = (v, lo, hi) => (Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0);
const cleanName = (s) => String(s || "Gracz").replace(/[^\p{L}\p{N} _-]/gu, "").slice(0, 16) || "Gracz";

wss.on("connection", (ws) => {
  let id = 0;
  let joined = false;
  let lastChat = 0;

  ws.on("message", (raw) => {
    let m;
    try {
      m = JSON.parse(raw.toString());
    } catch {
      return;
    }
    if (!m || typeof m.t !== "string") return;

    if (m.t === "join" && !joined) {
      if (players.size >= MAX_PLAYERS) {
        send(ws, { t: "error", text: "Serwer jest pełny." });
        return ws.close();
      }
      id = nextId++;
      joined = true;
      const name = cleanName(m.name);
      players.set(id, { ws, name, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, has: false });
      const list = [];
      players.forEach((p, pid) => pid !== id && list.push({ id: pid, name: p.name, x: p.x, y: p.y, z: p.z, yaw: p.yaw, pitch: p.pitch }));
      send(ws, { t: "welcome", id, seed: world.seed, edits: world.edits, players: list });
      broadcast({ t: "join", id, name }, id);
      console.log(`+ ${name} (#${id}) joined, ${players.size} online`);
      return;
    }
    if (!joined) return;
    const me = players.get(id);

    if (m.t === "pos") {
      me.x = num(m.x, -1e6, 1e6);
      me.y = num(m.y, -2000, 3000);
      me.z = num(m.z, -1e6, 1e6);
      me.yaw = num(m.yaw, -10, 10);
      me.pitch = num(m.pitch, -3, 3);
      broadcast({ t: "pos", id, x: me.x, y: me.y, z: me.z, yaw: me.yaw, pitch: me.pitch }, id);
    } else if (m.t === "edit") {
      const x = Math.floor(num(m.x, -1e6, 1e6));
      const y = Math.floor(num(m.y, -1000, 999));
      const z = Math.floor(num(m.z, -1e6, 1e6));
      const b = Math.floor(num(m.b, 0, 255));
      const key = `${x},${y},${z}`;
      if (!(key in world.edits) && Object.keys(world.edits).length > MAX_EDITS) return;
      world.edits[key] = b;
      dirty = true;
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
    players.delete(id);
    broadcast({ t: "leave", id });
    console.log(`- ${me ? me.name : "#" + id} left, ${players.size} online`);
  });
  ws.on("error", () => {});
});

wss.on("listening", () => console.log(`Ore Rush server on port ${PORT}, world seed ${world.seed}, ${Object.keys(world.edits).length} saved changes`));
