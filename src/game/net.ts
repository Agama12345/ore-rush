/* Multiplayer client: talks to server/index.js over a WebSocket. The server owns the world seed and the list of
   changed blocks; this class only moves messages. */
export type NetPlayer = { id: number; name: string; skin?: string | null; armor?: number; x: number; y: number; z: number; yaw: number; pitch: number };

export type NetAuth = { mode: "login" | "register" | "token"; name: string; password: string; token?: string; remember?: boolean; email?: string; skin?: string; armor?: number; probe?: boolean };

/* the "remember me" token the server sent with the last successful sign-in (asked for with `remember: true`) */
let issuedToken: string | null = null;
export function takeIssuedToken(): string | null {
  const token = issuedToken;
  issuedToken = null;
  return token;
}
export type NetSpawn = { x: number; y: number; z: number; yaw: number; pitch: number };

export type NetHandlers = {
  onWelcome(info: { id: number; name: string; recoveryKey: string | null; op: boolean; seed: number; edits: [number, number, number, number][]; players: NetPlayer[]; spawn: NetSpawn | null }): void;
  onJoin(player: { id: number; name: string; skin?: string | null; armor?: number }): void;
  onArmor(id: number, armor: number): void;
  onLeave(id: number): void;
  onPos(player: Omit<NetPlayer, "name">): void;
  onEdit(x: number, y: number, z: number, block: number): void;
  onChat(name: string, text: string): void;
  onClose(reason: string): void;
};

export class NetClient {
  private ws: WebSocket | null = null;
  private opened = false;

  /** resolves after the server's welcome message, rejects with a readable reason */
  async connect(url: string, auth: NetAuth, handlers: NetHandlers): Promise<void> {
    // a sleeping free host needs up to a minute to wake: keep trying instead of giving up after a few seconds
    const started = Date.now();
    for (let attempt = 0; ; attempt++) {
      try {
        await this.connectOnce(url, auth, handlers);
        return;
      } catch (e) {
        const msg = e instanceof Error ? e.message : "";
        const retry = /Nie można połączyć|nie odpowiada|wczytuje/.test(msg);
        if (!retry || attempt >= 5 || Date.now() - started > 80000) throw e;
        this.opened = false;
        await new Promise((r) => window.setTimeout(r, 2500));
      }
    }
  }

  private connectOnce(url: string, auth: NetAuth, handlers: NetHandlers): Promise<void> {
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws: WebSocket;
      try {
        ws = new WebSocket(url);
      } catch {
        reject(new Error("Zły adres serwera."));
        return;
      }
      this.ws = ws;
      const fail = (reason: string) => {
        if (!settled) {
          settled = true;
          reject(new Error(reason));
        } else handlers.onClose(reason);
      };
      const timer = window.setTimeout(() => {
        fail("Serwer nie odpowiada.");
        ws.close();
      }, 25000);
      ws.onopen = () => {
        this.opened = true;
        ws.send(JSON.stringify({ t: "auth", ...auth }));
      };
      ws.onerror = () => {};
      ws.onclose = () => {
        window.clearTimeout(timer);
        this.ws = null;
        fail(this.opened ? "Połączenie z serwerem zostało przerwane." : "Nie można połączyć się z serwerem.");
      };
      ws.onmessage = (event) => {
        let m: any;
        try {
          m = JSON.parse(String(event.data));
        } catch {
          return;
        }
        switch (m.t) {
          case "welcome": {
            window.clearTimeout(timer);
            if (typeof m.token === "string") issuedToken = m.token;
            const edits: [number, number, number, number][] = [];
            for (const key of Object.keys(m.edits || {})) {
              const [x, y, z] = key.split(",").map(Number);
              if ([x, y, z].every(Number.isFinite)) edits.push([x, y, z, m.edits[key]]);
            }
            handlers.onWelcome({ id: m.id, name: String(m.name || auth.name), op: !!m.op, recoveryKey: typeof m.recoveryKey === "string" ? m.recoveryKey : null, seed: m.seed, edits, players: m.players || [], spawn: m.spawn && Number.isFinite(m.spawn.x) ? m.spawn : null });
            settled = true;
            resolve();
            break;
          }
          case "signed-in":
            window.clearTimeout(timer);
            if (typeof m.token === "string") issuedToken = m.token;
            handlers.onWelcome({ id: -1, name: String(m.name || auth.name), op: false, recoveryKey: typeof m.recoveryKey === "string" ? m.recoveryKey : null, seed: 0, edits: [], players: [], spawn: null });
            settled = true;
            resolve();
            break;
          case "error":
            fail(String(m.text || "Błąd serwera."));
            ws.close();
            break;
          case "join":
            handlers.onJoin({ id: m.id, name: String(m.name), skin: m.skin || null, armor: m.armor || 0 });
            break;
          case "armor":
            handlers.onArmor(m.id, m.a || 0);
            break;
          case "leave":
            handlers.onLeave(m.id);
            break;
          case "pos":
            handlers.onPos(m);
            break;
          case "edit":
            handlers.onEdit(m.x, m.y, m.z, m.b);
            break;
          case "chat":
            handlers.onChat(String(m.name), String(m.text));
            break;
        }
      };
    });
  }

  private send(msg: object) {
    if (this.ws && this.ws.readyState === 1) this.ws.send(JSON.stringify(msg));
  }
  sendPos(x: number, y: number, z: number, yaw: number, pitch: number) {
    this.send({ t: "pos", x: +x.toFixed(2), y: +y.toFixed(2), z: +z.toFixed(2), yaw: +yaw.toFixed(3), pitch: +pitch.toFixed(3) });
  }
  sendEdit(x: number, y: number, z: number, b: number) {
    this.send({ t: "edit", x, y, z, b });
  }
  sendArmor(armor: number) {
    this.send({ t: "armor", a: armor });
  }
  sendChat(text: string) {
    this.send({ t: "chat", text });
  }
  close() {
    this.ws?.close();
    this.ws = null;
  }
}

/** one-shot request to the server (password reset by e-mail code): asks, waits for the answer and hangs up */
export function resetCall(url: string, message: Record<string, string>): Promise<{ ok: boolean; text: string; key?: string }> {
  return new Promise((resolve) => {
    let done = false;
    const finish = (result: { ok: boolean; text: string; key?: string }) => {
      if (done) return;
      done = true;
      window.clearTimeout(timer);
      try {
        ws.close();
      } catch {}
      resolve(result);
    };
    let ws: WebSocket;
    try {
      ws = new WebSocket(url);
    } catch {
      return resolve({ ok: false, text: "Zły adres serwera." });
    }
    const timer = window.setTimeout(() => finish({ ok: false, text: "Serwer nie odpowiada." }), 60000);
    ws.onopen = () => ws.send(JSON.stringify(message));
    ws.onerror = () => finish({ ok: false, text: "Nie można połączyć się z serwerem." });
    ws.onclose = () => finish({ ok: false, text: "Połączenie z serwerem zostało przerwane." });
    ws.onmessage = (event) => {
      try {
        const m = JSON.parse(String(event.data));
        if (m.t === "reset-result") finish({ ok: !!m.ok, text: String(m.text || ""), key: typeof m.key === "string" ? m.key : undefined });
      } catch {}
    };
  });
}

/** turns what the player typed into a WebSocket address: public host names get TLS, local ones do not */
export function serverAddress(input: string): string {
  let a = input.trim();
  if (!/^wss?:\/\//i.test(a)) {
    const host = a.split(/[:/]/)[0];
    const local = host === "localhost" || /^[\d.]+$/.test(host) || !host.includes(".");
    a = (local ? "ws://" : "wss://") + a;
  }
  if (/^ws:\/\/[^/:]*\.(onrender\.com|up\.railway\.app|fly\.dev)/i.test(a)) a = a.replace(/^ws:/i, "wss:");
  if (a.startsWith("ws://") && !/:\d+(\/|$)/.test(a)) a += ":8080";
  return a;
}

/** knocks on the saved server once, so a sleeping free host starts waking while the game loads */
export function wakeServer(url: string, done: (ok: boolean) => void): () => void {
  let over = false;
  let ws: WebSocket | null = null;
  const end = (ok: boolean) => {
    if (over) return;
    over = true;
    window.clearTimeout(timer);
    try {
      ws?.close();
    } catch {}
    done(ok);
  };
  const timer = window.setTimeout(() => end(false), 70000);
  try {
    ws = new WebSocket(serverAddress(url));
    ws.onopen = () => end(true);
    ws.onerror = () => end(false);
    ws.onclose = () => end(false);
  } catch {
    end(false);
  }
  return () => {
    over = true;
    window.clearTimeout(timer);
    try {
      ws?.close();
    } catch {}
  };
}
