import { useSyncExternalStore } from "react";

/* Player settings: graphics, detail, sound and key bindings. One shared object that the game reads every frame
   and the settings window edits; saved in the browser storage. */

export const DEFAULT_KEYS = {
  forward: "KeyW",
  back: "KeyS",
  left: "KeyA",
  right: "KeyD",
  jump: "Space",
  sprint: "ControlLeft",
  sneak: "ShiftLeft",
  fly: "KeyF",
  drop: "KeyQ",
  inventory: "KeyE",
  chat: "KeyT",
} as const;
export type KeyAction = keyof typeof DEFAULT_KEYS;
export const KEY_ACTIONS = Object.keys(DEFAULT_KEYS) as KeyAction[];

export type Settings = {
  fov: number; // 60-110
  sensitivity: number; // 0.3-2.5, 1 = as before
  resolution: number; // 0.5-1 share of the screen resolution
  autoResolution: boolean; // lower the sharpness automatically when the frame rate sags
  bob: number; // 0-1 view and hand bobbing
  particles: number; // 0, 0.5 or 1
  showFps: boolean;
  volume: number; // 0-1 master
  ambient: number; // 0-1 wind and nature
  music: number; // 0-1 background music
  uiSounds: boolean; // clicks in the menus
  musicStyle: "auto" | "calm" | "adventure" | "warm" | "night" | "winter" | "cave";
  brightness: number; // 0.8-1.4
  fpsLimit: number; // 0 = as fast as the screen allows
  clouds: boolean;
  showHand: boolean;
  crosshair: "plus" | "dot" | "off";
  invertY: boolean;
  season: "auto" | "spring" | "summer" | "autumn" | "winter";
  seasonDays: number; // game days per season (auto)
  weather: boolean; // snow and rain
  keys: Record<KeyAction, string>;
};

export const DEFAULT_SETTINGS: Settings = {
  fov: 72,
  sensitivity: 1,
  resolution: 1,
  autoResolution: true,
  bob: 1,
  particles: 1,
  showFps: true,
  volume: 1,
  ambient: 1,
  music: 0.5,
  uiSounds: true,
  musicStyle: "auto",
  brightness: 1,
  fpsLimit: 0,
  clouds: true,
  showHand: true,
  crosshair: "plus",
  invertY: false,
  season: "auto",
  seasonDays: 5,
  weather: true,
  keys: { ...DEFAULT_KEYS },
};

const STORAGE_KEY = "orerush.settings.v1";
const clampNum = (v: unknown, lo: number, hi: number, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback);

function load(): Settings {
  const s: Settings = { ...DEFAULT_SETTINGS, keys: { ...DEFAULT_KEYS } };
  try {
    const raw = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null");
    if (raw && typeof raw === "object") {
      s.fov = clampNum(raw.fov, 60, 110, s.fov);
      s.sensitivity = clampNum(raw.sensitivity, 0.3, 2.5, s.sensitivity);
      s.resolution = clampNum(raw.resolution, 0.5, 1, s.resolution);
      s.autoResolution = raw.autoResolution !== false;
      s.bob = clampNum(raw.bob, 0, 1, s.bob);
      s.particles = [0, 0.5, 1].includes(raw.particles) ? raw.particles : s.particles;
      s.showFps = raw.showFps !== false;
      s.volume = clampNum(raw.volume, 0, 1, s.volume);
      s.ambient = clampNum(raw.ambient, 0, 1, s.ambient);
      s.music = clampNum(raw.music, 0, 1, s.music);
      s.uiSounds = raw.uiSounds !== false;
      s.musicStyle = ["auto", "calm", "adventure", "warm", "night", "winter", "cave"].includes(raw.musicStyle) ? raw.musicStyle : "auto";
      s.brightness = clampNum(raw.brightness, 0.8, 1.4, s.brightness);
      s.fpsLimit = [0, 30, 60, 120].includes(raw.fpsLimit) ? raw.fpsLimit : 0;
      s.clouds = raw.clouds !== false;
      s.showHand = raw.showHand !== false;
      s.crosshair = ["plus", "dot", "off"].includes(raw.crosshair) ? raw.crosshair : s.crosshair;
      s.invertY = raw.invertY === true;
      s.season = ["auto", "spring", "summer", "autumn", "winter"].includes(raw.season) ? raw.season : s.season;
      s.seasonDays = Math.round(clampNum(raw.seasonDays, 2, 20, s.seasonDays));
      s.weather = raw.weather !== false;
      if (raw.keys && typeof raw.keys === "object") for (const a of KEY_ACTIONS) if (typeof raw.keys[a] === "string" && raw.keys[a]) s.keys[a] = raw.keys[a];
    }
  } catch {
    /* defaults */
  }
  return s;
}

export const settings: Settings = load();
let version = 0;
const listeners = new Set<() => void>();
let reverse = new Map<string, string>(); // pressed key -> the default key the game logic knows it as
let givenAway = new Set<string>(); // default keys that no longer trigger their old action

function rebuild() {
  reverse = new Map();
  givenAway = new Set();
  const bound = new Set<string>();
  for (const a of KEY_ACTIONS) {
    const custom = settings.keys[a];
    bound.add(custom);
    if (custom !== DEFAULT_KEYS[a]) reverse.set(custom, DEFAULT_KEYS[a]);
  }
  for (const a of KEY_ACTIONS) if (settings.keys[a] !== DEFAULT_KEYS[a] && !bound.has(DEFAULT_KEYS[a])) givenAway.add(DEFAULT_KEYS[a]);
}
rebuild();

/** the key as the game logic sees it: a rebound key arrives as the action's default key */
export function remapKey(code: string): string {
  const mapped = reverse.get(code);
  if (mapped) return mapped;
  return givenAway.has(code) ? "Unbound:" + code : code;
}

export function keyIs(code: string, action: KeyAction): boolean {
  return settings.keys[action] === code;
}

export function changeSettings(patch: Partial<Omit<Settings, "keys">>) {
  Object.assign(settings, patch);
  commit();
}

/** bind a key to an action; if another action already had that key, the two swap keys */
export function bindKey(action: KeyAction, code: string) {
  const old = settings.keys[action];
  for (const other of KEY_ACTIONS) if (other !== action && settings.keys[other] === code) settings.keys[other] = old;
  settings.keys[action] = code;
  commit();
}

export function resetSettings(part: "graphics" | "sound" | "keys" | "world") {
  if (part === "keys") settings.keys = { ...DEFAULT_KEYS };
  else if (part === "sound") Object.assign(settings, { volume: DEFAULT_SETTINGS.volume, ambient: DEFAULT_SETTINGS.ambient, music: DEFAULT_SETTINGS.music, uiSounds: true, musicStyle: "auto" });
  else if (part === "world") Object.assign(settings, { season: "auto", seasonDays: 5, weather: true });
  else Object.assign(settings, { brightness: 1, fpsLimit: 0, clouds: true, showHand: true, crosshair: "plus", fov: 72, sensitivity: 1, resolution: 1, autoResolution: true, bob: 1, particles: 1, showFps: true });
  commit();
}

function commit() {
  rebuild();
  version++;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* not saved */
  }
  listeners.forEach((l) => l());
}

export function onSettingsChange(fn: () => void) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** re-renders the component whenever a setting changes */
export function useSettings(): Settings {
  useSyncExternalStore(
    (cb) => onSettingsChange(cb),
    () => version
  );
  return settings;
}

export function keyLabel(code: string, lang: "pl" | "en" = "pl"): string {
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  const names: Record<string, string> = { Space: lang === "pl" ? "Spacja" : "Space", ControlLeft: "Ctrl", ControlRight: "Ctrl (P)", ShiftLeft: "Shift", ShiftRight: "Shift (P)", AltLeft: "Alt", Tab: "Tab", Enter: "Enter", Backquote: "`", ArrowUp: "↑", ArrowDown: "↓", ArrowLeft: "←", ArrowRight: "→" };
  return names[code] ?? code;
}

/** quality presets: one tap sets the whole group of graphics options */
export const PRESETS = {
  low: { resolution: 0.7, particles: 0, clouds: false, weather: false, bob: 0.5, autoResolution: true },
  medium: { resolution: 0.85, particles: 0.5, clouds: true, weather: true, bob: 1, autoResolution: true },
  high: { resolution: 1, particles: 1, clouds: true, weather: true, bob: 1, autoResolution: true },
} as const;
export function applyPreset(name: keyof typeof PRESETS) {
  Object.assign(settings, PRESETS[name]);
  commit();
}
