/* Remembered server login: kept in this browser only, and asked for again after the number of days the player chose
   (0 days = never ask again). */

const KEY = "orerush-login.v1";
const SERVERS = "orerush-servers";

export type SavedLogin = { url: string; name: string; password: string; savedAt: number; askEvery: number };

export function readSaved(): SavedLogin | null {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? "null");
    if (raw && typeof raw.url === "string" && typeof raw.name === "string" && typeof raw.password === "string") {
      return { url: raw.url, name: raw.name, password: raw.password, savedAt: Number(raw.savedAt) || 0, askEvery: Math.min(100, Math.max(0, Number(raw.askEvery) || 0)) };
    }
  } catch {}
  return null;
}

export function isFresh(s: SavedLogin): boolean {
  return s.askEvery === 0 || Date.now() - s.savedAt < s.askEvery * 86_400_000;
}

export function saveLogin(url: string, name: string, password: string, askEvery: number) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ url, name, password, savedAt: Date.now(), askEvery }));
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
