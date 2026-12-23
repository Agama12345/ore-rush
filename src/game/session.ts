/* Two separate things live here, both in this browser only:
   1. the general game account (name + password, checked on this computer) and how long the game remembers the sign-in;
   2. the login for a multiplayer server, remembered after the first successful join so Multiplayer is one click. */

const ACCOUNTS = "orerush-accounts.v1";
const KEY = "orerush-login.v1";
const SERVER_LOGIN = "orerush-server-login.v1";
const SERVERS = "orerush-servers";

const get = (key: string): unknown => {
  try {
    return JSON.parse(localStorage.getItem(key) ?? "null");
  } catch {
    return null;
  }
};
const put = (key: string, value: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
};

/* ---------- general account ---------- */
type LocalAccount = { name: string; salt: string; hash: string };

async function hashPw(salt: string, password: string): Promise<string> {
  const text = `${salt}:${password}`;
  try {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest("SHA-256", bytes);
    return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    let h = 2166136261;
    for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
    return "f" + (h >>> 0).toString(16);
  }
}

const accounts = (): LocalAccount[] => {
  const raw = get(ACCOUNTS);
  return Array.isArray(raw) ? raw.filter((a) => a && typeof a.name === "string" && typeof a.hash === "string") : [];
};

export const hasAccounts = () => accounts().length > 0;
export const accountExists = (name: string) => accounts().some((a) => a.name.toLowerCase() === name.trim().toLowerCase());

export async function createAccount(name: string, password: string): Promise<string | null> {
  const n = name.trim();
  if (n.length < 2) return "Nazwa musi mieć co najmniej 2 znaki.";
  if (password.length < 3) return "Hasło musi mieć co najmniej 3 znaki.";
  if (accountExists(n)) return "Takie konto już jest na tym komputerze. Zaloguj się.";
  const salt = Math.random().toString(36).slice(2, 10);
  put(ACCOUNTS, [...accounts(), { name: n, salt, hash: await hashPw(salt, password) }]);
  return null;
}

/** the account name as it was created, or null when the name or password is wrong */
export async function checkAccount(name: string, password: string): Promise<string | null> {
  const a = accounts().find((x) => x.name.toLowerCase() === name.trim().toLowerCase());
  if (!a) return null;
  return (await hashPw(a.salt, password)) === a.hash ? a.name : null;
}

export function deleteAccount(name: string) {
  put(ACCOUNTS, accounts().filter((a) => a.name.toLowerCase() !== name.trim().toLowerCase()));
  const s = readSaved();
  if (s && s.name.toLowerCase() === name.trim().toLowerCase()) clearLogin();
}

export function lastAccountName(): string {
  const s = readSaved();
  if (s) return s.name;
  const list = accounts();
  return list.length ? list[list.length - 1].name : "";
}

/* ---------- remembered sign-in ---------- */
export type SavedLogin = { name: string; password: string; savedAt: number; askEvery: number };

export function readSaved(): SavedLogin | null {
  const raw = get(KEY) as Partial<SavedLogin> | null;
  if (raw && typeof raw.name === "string" && typeof raw.password === "string") {
    return { name: raw.name, password: raw.password, savedAt: Number(raw.savedAt) || 0, askEvery: Math.min(100, Math.max(0, Number(raw.askEvery) || 0)) };
  }
  return null;
}

/** 0 days = never ask again */
export function isFresh(s: SavedLogin): boolean {
  return s.askEvery === 0 || Date.now() - s.savedAt < s.askEvery * 86_400_000;
}

export function saveLogin(name: string, password: string, askEvery: number) {
  put(KEY, { name, password, savedAt: Date.now(), askEvery });
}

export function clearLogin() {
  try {
    localStorage.removeItem(KEY);
  } catch {}
}

/* ---------- multiplayer server ---------- */
export type ServerLogin = { url: string; name: string; password: string };

export function readServerLogin(): ServerLogin | null {
  const raw = get(SERVER_LOGIN) as Partial<ServerLogin> | null;
  return raw && typeof raw.url === "string" && typeof raw.name === "string" && typeof raw.password === "string" ? { url: raw.url, name: raw.name, password: raw.password } : null;
}
export function saveServerLogin(url: string, name: string, password: string) {
  put(SERVER_LOGIN, { url, name, password });
}
export function clearServerLogin() {
  try {
    localStorage.removeItem(SERVER_LOGIN);
  } catch {}
}

export function knownServers(): string[] {
  const list = get(SERVERS);
  return Array.isArray(list) ? list.filter((x) => typeof x === "string").slice(0, 8) : [];
}

export function rememberServer(url: string) {
  const u = url.trim();
  if (!u) return;
  put(SERVERS, [u, ...knownServers().filter((x) => x !== u)].slice(0, 8));
}

/** Address the Multiplayer screen starts with. Fill in the hosted server (e.g. "wss://name.onrender.com"). */
export const DEFAULT_SERVER = "wss://ore-rush.onrender.com";
