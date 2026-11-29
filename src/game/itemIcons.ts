import * as THREE from "three";
import { I, ITEMS } from "./items";

/*
 * Pixel-art icons (16x16) for every non-tool item. One painter per item, so a leather scrap, a feather and a
 * piece of string no longer share the same generic blob. The same pixels are used for:
 *  - the inventory / hotbar icon (data URL)
 *  - the item held in the hand and lying on the ground (a thin extruded sprite, like Minecraft)
 */

const N = 16;
type Grid = (string | null)[][];

function newGrid(): Grid {
  return Array.from({ length: N }, () => Array<string | null>(N).fill(null));
}

function hexToRgb(hex: string): [number, number, number] {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255];
}
function rgbToHex(r: number, g: number, b: number): string {
  const c = (x: number) => Math.max(0, Math.min(255, Math.round(x))).toString(16).padStart(2, "0");
  return `#${c(r)}${c(g)}${c(b)}`;
}
function shade(hex: string, f: number): string {
  const [r, g, b] = hexToRgb(hex);
  return f >= 1 ? rgbToHex(r + (255 - r) * (f - 1), g + (255 - g) * (f - 1), b + (255 - b) * (f - 1)) : rgbToHex(r * f, g * f, b * f);
}

/** tiny drawing kit: every call paints into the grid */
class Pen {
  g = newGrid();
  px(x: number, y: number, c: string) {
    x = Math.round(x);
    y = Math.round(y);
    if (x >= 0 && y >= 0 && x < N && y < N) this.g[y][x] = c;
  }
  rect(x: number, y: number, w: number, h: number, c: string) {
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, c);
  }
  line(x0: number, y0: number, x1: number, y1: number, c: string, w = 1) {
    const steps = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
    for (let s = 0; s <= steps; s++) {
      const x = x0 + ((x1 - x0) * s) / steps;
      const y = y0 + ((y1 - y0) * s) / steps;
      for (let j = 0; j < w; j++) for (let i = 0; i < w; i++) this.px(x + i - (w - 1) / 2 + 0.01, y + j - (w - 1) / 2 + 0.01, c);
    }
  }
  ellipse(cx: number, cy: number, rx: number, ry: number, c: string) {
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        const dx = (x + 0.5 - cx) / rx;
        const dy = (y + 0.5 - cy) / ry;
        if (dx * dx + dy * dy <= 1) this.g[y][x] = c;
      }
  }
}

/** outline + top-left light + bottom-right shade + a little grain so flat fills read as material */
function finish(pen: Pen, seed: number, outline = true): Grid {
  const src = pen.g;
  const out = newGrid();
  let s = seed * 9301 + 49297;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const at = (x: number, y: number) => (x < 0 || y < 0 || x >= N || y >= N ? null : src[y][x]);
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = src[y][x];
      if (!c) continue;
      let f = 1 + (rnd() - 0.5) * 0.1;
      if (!at(x - 1, y) || !at(x, y - 1)) f *= 1.12;
      else if (!at(x + 1, y) || !at(x, y + 1)) f *= 0.86;
      out[y][x] = f >= 1 ? shade(c, 1 + (f - 1)) : shade(c, f);
    }
  if (outline) {
    for (let y = 0; y < N; y++)
      for (let x = 0; x < N; x++) {
        if (src[y][x]) continue;
        const n = [at(x - 1, y), at(x + 1, y), at(x, y - 1), at(x, y + 1)].find(Boolean);
        if (n) out[y][x] = shade(n, 0.38);
      }
  }
  return out;
}

type Painter = (p: Pen) => void;

const bucketBody = (p: Pen, fill: string | null) => {
  p.rect(4, 5, 8, 8, "#b9bcc2");
  p.rect(5, 13, 6, 1, "#9a9da3");
  p.line(3, 4, 12, 4, "#8d9097");
  p.rect(4, 3, 1, 2, "#8d9097");
  p.rect(11, 3, 1, 2, "#8d9097");
  p.rect(4, 6, 1, 6, "#d6d8dc");
  if (fill) p.rect(5, 5, 6, 2, fill);
};

const drumstick = (p: Pen, meat: string, bone: string, dark: string) => {
  p.ellipse(7, 7, 4.5, 4, meat);
  p.rect(5, 6, 2, 2, shade(meat, 1.25));
  p.rect(8, 9, 3, 1, dark);
  p.line(9, 9, 13, 13, bone, 2);
  p.px(13, 12, bone);
  p.px(12, 13, bone);
};

const chest = (p: Pen, base: string, trim: string) => {
  p.rect(3, 2, 10, 12, base);
  p.rect(1, 2, 3, 6, base);
  p.rect(12, 2, 3, 6, base);
  p.rect(6, 2, 4, 3, "#000000");
  p.rect(6, 2, 4, 3, shade(base, 0.45));
  p.rect(3, 11, 10, 3, trim);
  p.rect(7, 5, 2, 7, shade(base, 1.2));
};

/* one painter per item id */
const PAINTERS: Record<number, Painter> = {
  [I.STICK]: (p) => {
    p.line(3, 13, 12, 3, "#8a6236", 2);
    p.line(4, 13, 13, 4, "#6e4b27", 1);
  },
  [I.COAL]: (p) => {
    p.ellipse(8, 8.5, 5, 4.5, "#2a2a2c");
    p.rect(5, 6, 3, 2, "#4a4a50");
    p.rect(9, 9, 3, 2, "#1a1a1c");
    p.px(10, 6, "#5a5a62");
  },
  [I.CHARCOAL]: (p) => {
    p.ellipse(8, 8.5, 5, 4.5, "#3a2f2a");
    p.rect(5, 6, 3, 2, "#5a4a42");
    p.rect(9, 9, 3, 2, "#241c18");
    p.px(10, 6, "#6b5a50");
    p.px(6, 10, "#6b3d24");
  },
  [I.RAW_IRON]: (p) => {
    p.ellipse(8, 8.5, 5, 4.5, "#a89c92");
    p.rect(5, 6, 2, 2, "#c2b8ae");
    for (const [x, y] of [[9, 7], [7, 10], [10, 10], [6, 8]]) p.px(x, y, "#c97b4a");
  },
  [I.RAW_GOLD]: (p) => {
    p.ellipse(8, 8.5, 5, 4.5, "#c9b27a");
    p.rect(5, 6, 2, 2, "#e6d6a0");
    for (const [x, y] of [[9, 7], [7, 10], [10, 10], [6, 8]]) p.px(x, y, "#f3c431");
  },
  [I.IRON_INGOT]: (p) => {
    p.rect(3, 6, 10, 5, "#d4d6d8");
    p.rect(4, 5, 8, 1, "#eceeef");
    p.rect(3, 11, 10, 1, "#9ea1a4");
    p.rect(11, 7, 2, 4, "#b4b7ba");
  },
  [I.GOLD_INGOT]: (p) => {
    p.rect(3, 6, 10, 5, "#f2c230");
    p.rect(4, 5, 8, 1, "#ffe27a");
    p.rect(3, 11, 10, 1, "#c28a14");
    p.rect(11, 7, 2, 4, "#d9a21d");
  },
  [I.DIAMOND]: (p) => {
    p.rect(6, 3, 4, 1, "#a8f3f0");
    p.rect(4, 4, 8, 3, "#52e0dc");
    p.rect(5, 7, 6, 3, "#39c4c4");
    p.rect(6, 10, 4, 2, "#2aa2ac");
    p.rect(5, 5, 2, 2, "#d6fffd");
  },
  [I.EMERALD]: (p) => {
    p.rect(6, 3, 4, 1, "#9af0a6");
    p.rect(4, 4, 8, 3, "#32c05a");
    p.rect(5, 7, 6, 3, "#25a04a");
    p.rect(6, 10, 4, 2, "#1a7e38");
    p.rect(5, 5, 2, 2, "#c6ffcf");
  },
  [I.LAPIS]: (p) => {
    p.ellipse(8, 9, 5, 3.5, "#2f4bb8");
    p.ellipse(8, 7.5, 3.5, 2.5, "#3d5fd6");
    for (const [x, y] of [[6, 7], [9, 8], [8, 6], [10, 10]]) p.px(x, y, "#7a97ff");
  },
  [I.REDSTONE]: (p) => {
    p.ellipse(8, 9, 5, 3.5, "#a31212");
    p.ellipse(8, 7.5, 3.5, 2.5, "#d31c1c");
    for (const [x, y] of [[6, 7], [9, 8], [8, 6], [10, 10]]) p.px(x, y, "#ff5a4a");
  },
  [I.FLINT]: (p) => {
    p.rect(7, 3, 2, 2, "#5a5d62");
    p.rect(6, 5, 4, 3, "#4a4c52");
    p.rect(5, 8, 6, 3, "#3a3c42");
    p.rect(4, 11, 8, 2, "#2c2e33");
    p.rect(7, 5, 1, 4, "#8a8e95");
  },
  [I.LEATHER]: (p) => {
    p.rect(3, 4, 10, 9, "#a6602c");
    p.rect(2, 5, 2, 3, "#a6602c");
    p.rect(12, 5, 2, 3, "#a6602c");
    p.rect(3, 4, 10, 2, "#c27a3c");
    p.rect(4, 10, 8, 2, "#8a4d20");
    p.px(6, 8, "#7b4519");
    p.px(9, 7, "#7b4519");
  },
  [I.STRING]: (p) => {
    p.line(3, 12, 6, 4, "#f2f2ee");
    p.line(6, 4, 9, 12, "#e6e6e0");
    p.line(9, 12, 12, 4, "#f2f2ee");
    p.px(12, 3, "#cfcfc8");
  },
  [I.FEATHER]: (p) => {
    p.ellipse(8.5, 7.5, 3.2, 5.5, "#f1f1ee");
    p.rect(7, 4, 2, 6, "#d8d8d4");
    p.line(4, 13, 11, 3, "#bdbdb6");
    p.px(4, 14, "#8a8a84");
    p.rect(10, 5, 2, 2, "#ffffff");
  },
  [I.CLAY_BALL]: (p) => {
    p.ellipse(8, 8, 5, 5, "#9ba6bd");
    p.ellipse(7, 7, 2.5, 2.5, "#b4bfd4");
    p.rect(9, 10, 3, 2, "#7f8aa3");
  },
  [I.BRICK]: (p) => {
    p.rect(2, 5, 12, 7, "#b4503a");
    p.rect(2, 8, 12, 1, "#d8c2b0");
    p.rect(7, 5, 1, 3, "#d8c2b0");
    p.rect(5, 9, 1, 3, "#d8c2b0");
    p.rect(11, 9, 1, 3, "#d8c2b0");
    p.rect(2, 5, 12, 1, "#cc6a50");
  },
  [I.BONE]: (p) => {
    p.line(4, 12, 12, 4, "#ece6d4", 2);
    p.rect(11, 2, 3, 3, "#ece6d4");
    p.rect(2, 11, 3, 3, "#ece6d4");
    p.px(12, 4, "#cfc8b2");
    p.px(3, 12, "#cfc8b2");
  },
  [I.ARROW]: (p) => {
    p.line(4, 12, 12, 4, "#9a7340", 1);
    p.rect(11, 2, 3, 3, "#8e9196");
    p.px(14, 1, "#8e9196");
    p.line(2, 10, 5, 13, "#f0f0ee", 1);
    p.line(2, 12, 4, 14, "#e2e2de", 1);
    p.line(3, 9, 6, 12, "#e2e2de", 1);
  },
  [I.WHEAT]: (p) => {
    p.line(5, 14, 5, 5, "#c9a63a");
    p.line(8, 14, 8, 3, "#d8b546");
    p.line(11, 14, 11, 5, "#c9a63a");
    for (const [x, y] of [[4, 6], [4, 8], [7, 4], [7, 6], [7, 8], [10, 6], [10, 8]]) p.rect(x, y, 2, 1, "#e8c85a");
    p.rect(4, 13, 8, 1, "#8a6a2a");
  },
  [I.EGG]: (p) => {
    p.ellipse(8, 8.5, 3.8, 5, "#efe3c4");
    p.rect(6, 5, 2, 2, "#fff8e4");
    p.rect(9, 10, 2, 2, "#d3c19a");
  },

  /* ---- food ---- */
  [I.APPLE]: (p) => {
    p.ellipse(8, 9, 5, 4.7, "#d12a2a");
    p.rect(5, 6, 2, 2, "#f06a62");
    p.line(8, 5, 9, 2, "#6a4a22");
    p.rect(9, 3, 3, 2, "#4aa83a");
  },
  [I.GOLDEN_APPLE]: (p) => {
    p.ellipse(8, 9, 5, 4.7, "#f2c230");
    p.rect(5, 6, 2, 2, "#fff0a0");
    p.line(8, 5, 9, 2, "#6a4a22");
    p.rect(9, 3, 3, 2, "#4aa83a");
    p.px(11, 10, "#d9a21d");
  },
  [I.BREAD]: (p) => {
    p.ellipse(8, 8.5, 6.2, 4, "#c58a42");
    p.rect(3, 9, 10, 3, "#b27530");
    for (const x of [5, 8, 11]) p.line(x - 1, 6, x + 1, 9, "#e2b36a");
  },
  [I.RAW_PORK]: (p) => {
    p.ellipse(8, 8.5, 5.8, 4.3, "#e89aa0");
    p.ellipse(8, 8.5, 3.8, 2.6, "#f3b4b8");
    p.rect(5, 10, 6, 1, "#d77c84");
  },
  [I.COOKED_PORK]: (p) => {
    p.ellipse(8, 8.5, 5.8, 4.3, "#a85a32");
    p.ellipse(8, 8.5, 3.8, 2.6, "#c2763f");
    p.rect(5, 10, 6, 1, "#7d3e20");
  },
  [I.RAW_BEEF]: (p) => {
    p.ellipse(8, 8.5, 5.8, 4.3, "#b8262c");
    p.ellipse(8, 8, 3.2, 2.2, "#d4484c");
    p.rect(4, 7, 8, 1, "#f1d6d0");
  },
  [I.STEAK]: (p) => {
    p.ellipse(8, 8.5, 5.8, 4.3, "#7a3a1e");
    p.ellipse(8, 8, 3.8, 2.6, "#98502a");
    p.line(5, 6, 10, 11, "#4e2410");
    p.line(8, 5, 12, 9, "#4e2410");
  },
  [I.ROTTEN_FLESH]: (p) => {
    p.ellipse(8, 8.5, 5.8, 4.3, "#7a6a3a");
    p.ellipse(7, 8, 3.2, 2.2, "#8c8a46");
    p.rect(10, 6, 2, 2, "#5a7a3a");
    p.rect(5, 10, 3, 1, "#5e4a2a");
  },
  [I.MELON_SLICE]: (p) => {
    p.ellipse(8, 5, 6.5, 6.5, "#3c9a3a");
    p.ellipse(8, 5, 5.3, 5.3, "#e4eed0");
    p.ellipse(8, 5, 4.6, 4.6, "#e23a42");
    for (let y = 0; y < 5; y++) for (let x = 0; x < N; x++) p.g[y][x] = null;
    for (const [x, y] of [[5, 7], [8, 9], [10, 7], [7, 6]]) p.px(x, y, "#2a1a14");
  },
  [I.RAW_CHICKEN]: (p) => drumstick(p, "#f0b8a8", "#efe6d2", "#d89888"),
  [I.COOKED_CHICKEN]: (p) => drumstick(p, "#c8822e", "#efe6d2", "#8a5518"),
  [I.PUMPKIN_PIE]: (p) => {
    p.ellipse(8, 9, 6.5, 4, "#c97a2e");
    p.ellipse(8, 8, 5.2, 2.8, "#e08a2c");
    p.line(4, 8, 12, 8, "#f2a84a");
    p.px(8, 7, "#fff0d0");
    p.rect(3, 10, 10, 2, "#a9631f");
  },

  /* ---- special ---- */
  [I.BUCKET]: (p) => bucketBody(p, null),
  [I.WATER_BUCKET]: (p) => bucketBody(p, "#3d6fe0"),
  [I.LAVA_BUCKET]: (p) => bucketBody(p, "#f08a1c"),
  [I.FLINT_AND_STEEL]: (p) => {
    p.rect(3, 7, 5, 6, "#8d9097");
    p.rect(4, 8, 3, 4, "#4a4c52");
    p.line(8, 9, 12, 4, "#3a3c42", 2);
    p.rect(11, 2, 3, 3, "#ffb52e");
    p.px(12, 3, "#fff2a0");
  },
  [I.SHEARS]: (p) => {
    p.line(4, 3, 10, 10, "#c9ccd0", 2);
    p.line(11, 3, 5, 10, "#aeb1b6", 2);
    p.rect(3, 10, 3, 4, "#c0392b");
    p.rect(9, 10, 3, 4, "#c0392b");
    p.px(7, 7, "#555a60");
  },
  [I.SNOWBALL]: (p) => {
    p.ellipse(8, 8, 5, 5, "#f4f8ff");
    p.ellipse(6.5, 6.5, 2, 2, "#ffffff");
    p.rect(9, 10, 3, 2, "#cfd8e6");
  },
  [I.LEATHER_COAT]: (p) => chest(p, "#8e5426", "#6e3f1b"),
  [I.IRON_CHESTPLATE]: (p) => chest(p, "#c6c9cd", "#9a9da2"),
  [I.GOLD_CHESTPLATE]: (p) => chest(p, "#f0c035", "#c28a14"),
  [I.DIAMOND_CHESTPLATE]: (p) => chest(p, "#4adbd6", "#27a3a8"),
};

/* ---- tools: one shape per kind, coloured by the item's head / accent colours ---- */
const hexOf = (n: number) => `#${n.toString(16).padStart(6, "0")}`;
const HANDLE = "#8a6236";
const HANDLE_DARK = "#6a4a26";

function toolPainter(kind: string, head: string, edge: string): Painter {
  const light = shade(head, 1.3);
  switch (kind) {
    case "sword":
      return (p) => {
        p.line(6, 9, 13, 2, head, 2);
        p.line(7, 10, 14, 3, edge, 1);
        p.line(7, 8, 12, 3, light, 1);
        p.px(14, 1, light);
        p.line(4, 8, 8, 12, "#6b4a2a", 2);
        p.line(3, 13, 6, 10, HANDLE, 2);
        p.px(2, 14, HANDLE_DARK);
      };
    case "pickaxe":
      return (p) => {
        p.line(2, 14, 11, 5, HANDLE, 2);
        p.line(7, 2, 14, 9, head, 2);
        p.line(8, 1, 13, 1, edge, 1);
        p.px(6, 3, edge);
        p.px(14, 10, edge);
        p.px(15, 10, edge);
        p.line(8, 2, 12, 6, light, 1);
      };
    case "axe":
      return (p) => {
        p.line(2, 14, 11, 5, HANDLE, 2);
        const rows: [number, number, number][] = [[2, 8, 12], [3, 8, 13], [4, 9, 14], [5, 10, 14], [6, 11, 13]];
        for (const [y, x0, x1] of rows) p.rect(x0, y, x1 - x0 + 1, 1, head);
        p.line(13, 3, 14, 5, edge, 1);
        p.line(8, 2, 12, 2, light, 1);
      };
    case "shovel":
      return (p) => {
        p.line(2, 14, 10, 6, HANDLE, 2);
        p.ellipse(12, 4, 3, 3.4, head);
        p.rect(10, 6, 2, 2, edge);
        p.px(11, 2, light);
        p.px(12, 1, light);
      };
    default:
      return (p) => {
        // bow: a bent stave with a taut string
        p.line(11, 1, 6, 3, HANDLE, 2);
        p.line(6, 3, 3, 8, HANDLE, 2);
        p.line(3, 8, 5, 12, HANDLE, 2);
        p.line(5, 12, 10, 14, HANDLE, 2);
        p.line(12, 1, 11, 14, "#e8e0cd", 1);
        p.px(3, 7, HANDLE_DARK);
        p.px(3, 9, HANDLE_DARK);
      };
  }
}

const TOOL_KINDS = new Set(["sword", "pickaxe", "axe", "shovel", "bow"]);

function painterFor(id: number): Painter | null {
  if (PAINTERS[id]) return PAINTERS[id];
  const item = ITEMS[id];
  if (item && TOOL_KINDS.has(item.kind)) return toolPainter(item.kind, hexOf(item.color), hexOf(item.accent));
  return null;
}

const gridCache = new Map<number, Grid>();

/** true when this item has its own pixel painter (tools keep their older tier-coloured icons) */
export function hasPixelIcon(id: number): boolean {
  return !!painterFor(id);
}

/** true for swords, pickaxes, axes, shovels and the bow (held diagonally, larger than a food item) */
export function isToolIcon(id: number): boolean {
  const item = ITEMS[id];
  return !!item && TOOL_KINDS.has(item.kind);
}

export function itemGrid(id: number): Grid | null {
  const painter = painterFor(id);
  if (!painter) return null;
  let grid = gridCache.get(id);
  if (!grid) {
    const pen = new Pen();
    painter(pen);
    grid = finish(pen, Math.abs(id) + 3);
    gridCache.set(id, grid);
  }
  return grid;
}

const urlCache = new Map<number, string>();

/** data URL of the 16x16 icon, or null for items without a pixel painter */
export function itemIconUrl(id: number): string | null {
  const cached = urlCache.get(id);
  if (cached) return cached;
  const grid = itemGrid(id);
  if (!grid || typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = N;
  canvas.height = N;
  const ctx = canvas.getContext("2d")!;
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = grid[y][x];
      if (!c) continue;
      ctx.fillStyle = c;
      ctx.fillRect(x, y, 1, 1);
    }
  const url = canvas.toDataURL("image/png");
  urlCache.set(id, url);
  return url;
}

const geoCache = new Map<number, THREE.BufferGeometry>();

/** the icon pushed out into a thin 3D slab (1 block = 16 pixels, 1.2 pixels thick), centred on its middle */
export function itemSlabGeometry(id: number): THREE.BufferGeometry | null {
  const cached = geoCache.get(id);
  if (cached) return cached.clone();
  const grid = itemGrid(id);
  if (!grid) return null;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const u = 1 / N;
  const half = u * 0.6;
  const filled = (x: number, y: number) => x >= 0 && y >= 0 && x < N && y < N && !!grid[y][x];
  const quad = (c: string, f: number, v: number[][]) => {
    const base = pos.length / 3;
    const [r, g, b] = hexToRgb(c);
    for (const p of v) {
      pos.push(p[0], p[1], p[2]);
      col.push((r / 255) * f, (g / 255) * f, (b / 255) * f);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const c = grid[y][x];
      if (!c) continue;
      const x0 = (x - N / 2) * u;
      const x1 = x0 + u;
      const y1 = (N / 2 - y) * u;
      const y0 = y1 - u;
      quad(c, 1, [[x0, y0, half], [x1, y0, half], [x1, y1, half], [x0, y1, half]]);
      quad(c, 0.8, [[x1, y0, -half], [x0, y0, -half], [x0, y1, -half], [x1, y1, -half]]);
      if (!filled(x, y - 1)) quad(c, 1.1, [[x0, y1, half], [x1, y1, half], [x1, y1, -half], [x0, y1, -half]]);
      if (!filled(x, y + 1)) quad(c, 0.6, [[x0, y0, -half], [x1, y0, -half], [x1, y0, half], [x0, y0, half]]);
      if (!filled(x - 1, y)) quad(c, 0.75, [[x0, y0, -half], [x0, y0, half], [x0, y1, half], [x0, y1, -half]]);
      if (!filled(x + 1, y)) quad(c, 0.85, [[x1, y0, half], [x1, y0, -half], [x1, y1, -half], [x1, y1, half]]);
    }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
  geometry.setIndex(idx);
  geoCache.set(id, geometry);
  return geometry.clone();
}

/** ids of every item that is neither a tool nor covered by a pixel painter (should stay empty) */
export function itemsMissingArt(): number[] {
  return Object.values(ITEMS)
    .filter((it) => !["pickaxe", "axe", "shovel", "sword", "bow"].includes(it.kind) && !PAINTERS[it.id])
    .map((it) => it.id);
}
