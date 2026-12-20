/* Discord Rich Presence ("Playing Ore Rush: Survival, Spring") without extra packages: Discord listens on a local
   pipe, we say hello with the application id and then send the activity.
   The application id comes from desktop/discord.json ({"clientId": "123..."}) or the ORERUSH_DISCORD_ID variable;
   without one nothing is sent. Create the application at https://discord.com/developers/applications and upload the
   game icon as the art asset named "icon". */
const net = require("node:net");
const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");

function clientId() {
  if (process.env.ORERUSH_DISCORD_ID) return process.env.ORERUSH_DISCORD_ID;
  try {
    return String(JSON.parse(fs.readFileSync(path.join(__dirname, "discord.json"), "utf8")).clientId || "");
  } catch {
    return "";
  }
}

const OP_HANDSHAKE = 0;
const OP_FRAME = 1;
let socket = null;
let ready = false;
let pending = null;
let started = Date.now();
let retry = null;

const frame = (op, data) => {
  const body = Buffer.from(JSON.stringify(data));
  const head = Buffer.alloc(8);
  head.writeInt32LE(op, 0);
  head.writeInt32LE(body.length, 4);
  return Buffer.concat([head, body]);
};

function pipeNames() {
  if (process.platform === "win32") return [...Array(10).keys()].map((i) => `\\\\?\\pipe\\discord-ipc-${i}`);
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || "/tmp";
  return [...Array(10).keys()].map((i) => path.join(base, `discord-ipc-${i}`));
}

function tryConnect(id, names) {
  if (!names.length) {
    retry = setTimeout(() => connect(), 30_000); // Discord may not be running yet
    return;
  }
  const sock = net.createConnection(names[0]);
  let opened = false;
  sock.on("connect", () => {
    opened = true;
    socket = sock;
    sock.write(frame(OP_HANDSHAKE, { v: 1, client_id: id }));
  });
  sock.on("data", (buf) => {
    try {
      const text = buf.slice(8).toString("utf8");
      if (text.includes('"READY"')) {
        ready = true;
        if (pending) send(pending);
      }
    } catch {}
  });
  sock.on("error", () => {
    if (!opened) tryConnect(id, names.slice(1));
  });
  sock.on("close", () => {
    if (socket === sock) {
      socket = null;
      ready = false;
      retry = setTimeout(() => connect(), 30_000);
    }
  });
}

function connect() {
  const id = clientId();
  if (!id || socket) return;
  tryConnect(id, pipeNames());
}

function send(activity) {
  if (!socket || !ready) return;
  try {
    socket.write(frame(OP_FRAME, { cmd: "SET_ACTIVITY", args: { pid: process.pid, activity }, nonce: crypto.randomUUID() }));
  } catch {}
}

/** details/state: two lines under the game name; party: {size, max} when on a server */
function setPresence({ details, state, party }) {
  pending = {
    details: String(details || "Ore Rush").slice(0, 120),
    state: String(state || "").slice(0, 120) || undefined,
    timestamps: { start: started },
    assets: { large_image: "icon", large_text: "Ore Rush" },
    ...(party && party.size ? { party: { id: "orerush", size: [party.size, party.max || 16] } } : {}),
  };
  if (!socket) connect();
  else send(pending);
}

function stop() {
  clearTimeout(retry);
  try {
    socket?.destroy();
  } catch {}
}

module.exports = { setPresence, stop };
