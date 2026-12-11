/* Remembered server login: kept in this browser only, and asked for again after the number of days the player chose
   (0 days = never ask again). */

const KEY = "orerush-login.v1";
const SERVERS = "orerush-servers";

/* `token` comes from the server; `password` is only in logins saved by older versions and is swapped for a token on the
   next sign-in */
export type SavedLogin = { url: string; name: string; token?: string; password?: string; savedAt: number; askEvery: number };

export function readSaved(): SavedLogin | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw.url === "string" && typeof raw.name === "string" && (typeof raw.token === "string" || typeof raw.password === "string")) {
      const secret = typeof raw.token === "string" ? { token: raw.token as string } : { password: raw.password as string };
      return { url: raw.url, name: raw.name, ...secret, savedAt: Number(raw.savedAt) || 0, askEvery: Math.min(100, Math.max(0, Number(raw.askEvery) || 0)) };
    }
  } catch {}
  return null;
}

export function isFresh(s: SavedLogin): boolean {
  return s.askEvery === 0 || Date.now() - s.savedAt < s.askEvery * 86_400_000;
}

export function saveLogin(url: string, name: string, token: string, askEvery: number, savedAt = Date.now()) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ url, name, token, savedAt, askEvery }));
  } catch {}
}

export function clearLogin() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

export function knownServers(): string[] {
  try {
    const list = JSON.parse(localStorage.getItem(SERVERS) ?? "[]");
    return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, 8) : [];
  } catch {
    return [];
  }
}

export function rememberServer(url: string) {
  const u = url.trim();
  if (!u) return;
  try {
    const list = [u, ...knownServers().filter((x) => x !== u)].slice(0, 8);
    localStorage.setItem(SERVERS, JSON.stringify(list));
  } catch {}
}
