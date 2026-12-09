import { B } from "./blocks";

export const CHUNK_SIZE = 16;
/** how high the player may build; chunk storage only grows that tall where someone actually builds */
export const WORLD_HEIGHT = 1000;
/** lowest block of the world; everything from y -1 down to here is generated lazily in slabs */
export const WORLD_MIN = -800;
/** layers per deep slab */
export const SLAB_H = 64;
/** edits of deep blocks are stored under index DEEP_BASE + (-y-1)*256 + lx + lz*16 */
export const DEEP_BASE = 1 << 24;
/** height of the generated terrain buffer (chunks start at this size) */
export const GEN_HEIGHT = 256;
export const SEA_LEVEL = 34;
export const CHUNK_VOLUME = CHUNK_SIZE * CHUNK_SIZE * GEN_HEIGHT;

export const Biome = {
  OCEAN: 0,
  BEACH: 1,
  PLAINS: 2,
  FOREST: 3,
  DESERT: 4,
  SNOWY: 5,
  MOUNTAINS: 6,
  SAVANNA: 7,
  MEADOW: 8,
  TAIGA: 9,
} as const;

export const BIOME_NAMES: Record<number, string> = {
  [Biome.OCEAN]: "Ocean",
  [Biome.BEACH]: "Beach",
  [Biome.PLAINS]: "Plains",
  [Biome.FOREST]: "Forest",
  [Biome.DESERT]: "Desert",
  [Biome.SNOWY]: "Snowy Peaks",
  [Biome.MOUNTAINS]: "Mountains",
  [Biome.SAVANNA]: "Savanna",
  [Biome.MEADOW]: "Flower Meadow",
  [Biome.TAIGA]: "Taiga",
};

export const blockIndex = (x: number, y: number, z: number) => x + z * CHUNK_SIZE + y * CHUNK_SIZE * CHUNK_SIZE;

/* ---------------- Fast deterministic noise ---------------- */
const INV32 = 1 / 4294967296;

function mixHash(h: number) {
  h ^= h >>> 16;
  h = Math.imul(h, 0x7feb352d);
  h ^= h >>> 15;
  h = Math.imul(h, 0x846ca68b);
  h ^= h >>> 16;
  return h >>> 0;
}

function hash2(x: number, y: number, seed: number) {
  const xi = Math.round(x * 16);
  const yi = Math.round(y * 16);
  return mixHash((Math.imul(xi, 374761393) ^ Math.imul(yi, 668265263) ^ Math.imul(seed | 0, 2246822519)) >>> 0) * INV32;
}

function hash3(x: number, y: number, z: number, seed: number) {
  const xi = Math.round(x * 16);
  const yi = Math.round(y * 16);
  const zi = Math.round(z * 16);
  return (
    mixHash((Math.imul(xi, 374761393) ^ Math.imul(yi, 668265263) ^ Math.imul(zi, 1274126177) ^ Math.imul(seed | 0, 2246822519)) >>> 0) * INV32
  );
}

const smooth = (t: number) => t * t * (3 - 2 * t);

export function noise2(x: number, y: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const a = hash2(xi, yi, seed);
  const b = hash2(xi + 1, yi, seed);
  const c = hash2(xi, yi + 1, seed);
  const d = hash2(xi + 1, yi + 1, seed);
  return (a + (b - a) * xf) * (1 - yf) + (c + (d - c) * xf) * yf;
}

export function noise3(x: number, y: number, z: number, seed: number) {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const zi = Math.floor(z);
  const xf = smooth(x - xi);
  const yf = smooth(y - yi);
  const zf = smooth(z - zi);
  const c000 = hash3(xi, yi, zi, seed);
  const c100 = hash3(xi + 1, yi, zi, seed);
  const c010 = hash3(xi, yi + 1, zi, seed);
  const c110 = hash3(xi + 1, yi + 1, zi, seed);
  const c001 = hash3(xi, yi, zi + 1, seed);
  const c101 = hash3(xi + 1, yi, zi + 1, seed);
  const c011 = hash3(xi, yi + 1, zi + 1, seed);
  const c111 = hash3(xi + 1, yi + 1, zi + 1, seed);
  const x00 = c000 + (c100 - c000) * xf;
  const x10 = c010 + (c110 - c010) * xf;
  const x01 = c001 + (c101 - c001) * xf;
  const x11 = c011 + (c111 - c011) * xf;
  const y0 = x00 + (x10 - x00) * yf;
  const y1 = x01 + (x11 - x01) * yf;
  return y0 + (y1 - y0) * zf;
}

export function fbm2(x: number, y: number, seed: number, octaves = 4, lacunarity = 2, gain = 0.5) {
  let amp = 1;
  let freq = 1;
  let sum = 0;
  let norm = 0;
  for (let i = 0; i < octaves; i++) {
    sum += noise2(x * freq, y * freq, seed + i * 31) * amp;
    norm += amp;
    amp *= gain;
    freq *= lacunarity;
  }
  return sum / norm;
}

/* ---------------- Column shape ---------------- */
export type ColumnInfo = { height: number; biome: number };

export function sampleColumn(wx: number, wz: number, seed: number, coldMode = false): ColumnInfo {
  const contrast = (v: number, amount: number) => Math.max(0, Math.min(1, (v - 0.5) * amount + 0.5));
  const continent = contrast(fbm2(wx * 0.0042, wz * 0.0042, seed, 4), 2.1);
  const hills = fbm2(wx * 0.016, wz * 0.016, seed + 97, 3);
  const detail = fbm2(wx * 0.06, wz * 0.06, seed + 311, 2);
  const mountainMask = contrast(fbm2(wx * 0.0031, wz * 0.0031, seed + 555, 3), 2.3);
  const temperature = fbm2(wx * 0.0027, wz * 0.0027, seed + 1201, 1);
  const humidity = fbm2(wx * 0.003, wz * 0.003, seed + 2203, 1);
  const flatness = fbm2(wx * 0.0072, wz * 0.0072, seed + 3307, 2);

  let height = 24 + continent * 26 + hills * 9 + detail * 3;
  if (flatness > 0.54 && mountainMask < 0.56) {
    const t = Math.min(1, (flatness - 0.54) / 0.24);
    height = height * (1 - t * 0.55) + (SEA_LEVEL + 5) * (t * 0.55);
  }
  if (mountainMask > 0.6) {
    const m = (mountainMask - 0.6) / 0.4;
    height += m * m * 62;
  }
  if (height < SEA_LEVEL - 2) height = SEA_LEVEL - 2 - (SEA_LEVEL - 2 - height) * 0.75;
  height = Math.max(3, Math.min(GEN_HEIGHT - 10, Math.round(height)));

  if (coldMode) {
    return {
      height,
      biome: height > SEA_LEVEL + 24 ? Biome.SNOWY : height > SEA_LEVEL + 8 ? Biome.TAIGA : Biome.SNOWY,
    };
  }

  let biome: number;
  if (height <= SEA_LEVEL - 2) biome = Biome.OCEAN;
  else if (height <= SEA_LEVEL + 1) biome = Biome.BEACH;
  else if (height > SEA_LEVEL + 34) biome = Biome.SNOWY;
  else if (height > SEA_LEVEL + 21) biome = Biome.MOUNTAINS;
  else if (temperature < 0.24) biome = Biome.SNOWY;
  else if (temperature < 0.36 && humidity > 0.5) biome = Biome.TAIGA;
  else if (temperature > 0.72 && humidity < 0.36) biome = Biome.DESERT;
  else if (temperature > 0.62 && humidity < 0.46) biome = Biome.SAVANNA;
  else if (flatness > 0.54 && humidity > 0.38) biome = Biome.MEADOW;
  else if (humidity > 0.64) biome = Biome.FOREST;
  else biome = Biome.PLAINS;

  return { height, biome };
}

/* ---------------- Caves, ore veins, lava lakes ---------------- */
export type GenOptions = { seed: number; oreBoost: boolean; coldMode?: boolean };

/** caves sit low: the highest cave block is y 38 and never within 22 blocks of the surface */
const CAVE_CEILING = 38;

function caveAt(wx: number, y: number, wz: number, seed: number, height: number) {
  if (y > height - 22 || y > CAVE_CEILING) return false;
  const lift = Math.min(1, Math.max(0.4, (CAVE_CEILING - y) / 26)); // 1 deep down, 0.4 right under the ceiling
  const region = noise2(wx * 0.006, wz * 0.006, seed + 1511);

  // winding "spaghetti" tunnels: where two noise fields are both near their midpoint, a thin
  // tube is left, so tunnels are long, connected and walkable instead of isolated bubbles.
  // The band is narrow (0.04) so the tunnels stay small, about 2-3 blocks across.
  if (y > 5 && region > 0.3) {
    const a = noise3(wx * 0.028, y * 0.04, wz * 0.028, seed + 3001);
    if (Math.abs(a - 0.5) < 0.04 * lift) {
      const b = noise3(wx * 0.028 + 91, y * 0.04, wz * 0.028 - 53, seed + 3002);
      if (Math.abs(b - 0.5) < 0.04 * lift) return true;
    }
  }

  if (region < 0.5) return false;

  // short worm pockets: a higher threshold than before, so they are rarer and smaller
  const worm = noise3(wx * 0.042, y * 0.075, wz * 0.042, seed + 77);
  const threshold = 0.79 - (region - 0.5) * 0.1 + (1 - lift) * 0.06;
  if (worm > threshold) return true;

  if (y < 26) {
    const cavern = noise3(wx * 0.02, y * 0.045, wz * 0.02, seed + 909);
    if (cavern > 0.86) return true;
  }
  return false;
}

/* Ores: small veins. Coal is common near the top, iron is the main ore in the middle and deep,
   gold and redstone/lapis come from deeper, diamonds only in the deepest layer, emeralds only in mountains.
   Nothing grows on the surface. */
/* Ore bands by depth, modelled on how ores are usually laid out in voxel games:
 * coal is common everywhere, iron sits mid-depth, gold / redstone / lapis are
 * deeper and rarer, diamonds are the deepest and rarest. Each band is a bell
 * curve around `peak`, so the chance is highest at its peak and fades out. */
const ORE_BANDS: { id: number; peak: number; spread: number; min: number; max: number; weight: number }[] = [
  { id: B.COAL, peak: 58, spread: 34, min: 6, max: 999, weight: 1.2 },
  { id: B.IRON, peak: 30, spread: 14, min: 8, max: 64, weight: 0.9 },
  { id: B.GOLD, peak: 12, spread: 6, min: 3, max: 32, weight: 0.3 },
  { id: B.REDSTONE, peak: 9, spread: 5, min: 3, max: 26, weight: 0.45 },
  { id: B.LAPIS, peak: 8, spread: 5, min: 3, max: 24, weight: 0.25 },
  { id: B.DIAMOND, peak: 5, spread: 3.5, min: 2, max: 16, weight: 0.1 },
];

function oreAt(wx: number, y: number, wz: number, seed: number, height: number, boost: boolean): number {
  if (y < 2 || y > height - 2) return 0;
  const vein = noise3(wx * 0.55, y * 0.55, wz * 0.55, seed + 4242);
  if (vein < (boost ? 0.87 : 0.905)) return 0;
  const roll = hash3(wx, y, wz, seed + 31337);
  if (height > SEA_LEVEL + 20 && y >= 40 && roll < 0.03) return B.EMERALD;
  // weight of every ore that can exist at this depth
  let total = 0;
  const weights: number[] = [];
  for (const band of ORE_BANDS) {
    let w = 0;
    if (y >= band.min && y <= band.max) {
      const d = (y - band.peak) / band.spread;
      w = band.weight * Math.exp(-0.5 * d * d);
    }
    weights.push(w);
    total += w;
  }
  if (total <= 0) return 0;
  // choose the ore for this block in proportion to its weight
  let pick = hash3(wx, y, wz, seed + 90210) * total;
  for (let i = 0; i < ORE_BANDS.length; i++) {
    pick -= weights[i];
    if (pick <= 0) return ORE_BANDS[i].id;
  }
  return ORE_BANDS[ORE_BANDS.length - 1].id;
}

function lavaLakeAt(wx: number, y: number, wz: number, seed: number) {
  if (y > 12) return false;
  const lake = noise2(wx * 0.021, wz * 0.021, seed + 6101);
  if (lake < 0.63) return false;
  const depth = 4 + Math.floor((lake - 0.63) * 22);
  return y <= depth;
}

function stoneVariant(wx: number, y: number, wz: number, seed: number): number {
  const v = noise3(wx * 0.045, y * 0.045, wz * 0.045, seed + 7777);
  if (v > 0.74) return B.GRANITE;
  if (v < 0.26) return B.DIORITE;
  const a = noise3(wx * 0.05 + 11, y * 0.05, wz * 0.05 - 7, seed + 8888);
  if (a > 0.76) return B.ANDESITE;
  return B.STONE;
}

/* ---------------- The deep world: y -1 down to WORLD_MIN, generated one 64-layer slab at a time ---------------- */
const DEEP_ORES: { id: number; peak: number; spread: number; min: number; max: number; weight: number }[] = [
  // depth = -y
  { id: B.COAL, peak: 10, spread: 90, min: 1, max: 400, weight: 0.7 },
  { id: B.IRON, peak: 70, spread: 90, min: 1, max: 500, weight: 0.9 },
  { id: B.REDSTONE, peak: 220, spread: 140, min: 20, max: 700, weight: 0.5 },
  { id: B.LAPIS, peak: 170, spread: 110, min: 20, max: 600, weight: 0.35 },
  { id: B.GOLD, peak: 300, spread: 170, min: 30, max: 800, weight: 0.5 },
  { id: B.DIAMOND, peak: 480, spread: 260, min: 40, max: 950, weight: 0.45 },
  { id: B.EMERALD, peak: 650, spread: 200, min: 200, max: 990, weight: 0.2 },
];

function deepOreAt(wx: number, y: number, wz: number, seed: number, boost: boolean): number {
  const vein = noise3(wx * 0.55, y * 0.55, wz * 0.55, seed + 4243);
  if (vein < (boost ? 0.87 : 0.9)) return 0;
  const depth = -y;
  let total = 0;
  const weights: number[] = [];
  for (const band of DEEP_ORES) {
    let w = 0;
    if (depth >= band.min && depth <= band.max) {
      const d = (depth - band.peak) / band.spread;
      w = band.weight * Math.exp(-0.5 * d * d);
    }
    weights.push(w);
    total += w;
  }
  if (total <= 0) return 0;
  let pick = hash3(wx, y, wz, seed + 90211) * total;
  for (let i = 0; i < DEEP_ORES.length; i++) {
    pick -= weights[i];
    if (pick <= 0) return DEEP_ORES[i].id;
  }
  return 0;
}

/** one slab: layers y = -(slab*SLAB_H) - 1 down to -(slab*SLAB_H) - SLAB_H, index lx + lz*16 + layer*256 */
export function generateDeepSlab(cx: number, cz: number, slab: number, seed: number, boost: boolean, out: Uint8Array) {
  for (let layer = 0; layer < SLAB_H; layer++) {
    const y = -(slab * SLAB_H + layer) - 1;
    if (y < WORLD_MIN) continue;
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        const wx = cx * CHUNK_SIZE + lx;
        const wz = cz * CHUNK_SIZE + lz;
        const idx = lx + lz * CHUNK_SIZE + layer * CHUNK_SIZE * CHUNK_SIZE;
        // unbreakable floor with a rough top
        if (y <= WORLD_MIN + 1) {
          out[idx] = y === WORLD_MIN || hash3(wx, y, wz, seed + 6) > 0.5 ? B.BEDROCK : B.STONE;
          continue;
        }
        let id: number = stoneVariant(wx, y, wz, seed);
        const ore = deepOreAt(wx, y, wz, seed, boost);
        if (ore) id = ore;
        else if (noise3(wx * 0.09, y * 0.09, wz * 0.09, seed + 809) > 0.88) id = B.GRAVEL;
        else if (y > -120 && noise3(wx * 0.1, y * 0.12, wz * 0.1, seed + 2049) > 0.86) id = B.CLAY;
        else if (y < -300 && noise3(wx * 0.07, y * 0.07, wz * 0.07, seed + 5151) > 0.9) id = B.OBSIDIAN;

        let air = caveAt(wx, y, wz, seed, 99999);
        // huge caverns, more of them the deeper you go
        if (!air && y < -30) {
          const big = noise3(wx * 0.012, y * 0.02, wz * 0.012, seed + 6161);
          if (big > 0.8 - Math.min(0.08, -y / 12000)) air = true;
        }
        if (air) {
          const sea = -380 - noise2(wx * 0.008, wz * 0.008, seed + 7171) * 220; // lava level of this region
          const lavaPool = y <= sea || (y > -120 && lavaLakeAt(wx, y, wz, seed));
          out[idx] = lavaPool ? B.LAVA : 0; // no webs here: they would float in the air
          continue;
        }
        out[idx] = id;
      }
    }
  }
}

/* ---------------- Chunk generation ---------------- */
export function generateChunk(
  cx: number,
  cz: number,
  blocks: Uint8Array,
  heights: Uint16Array,
  biomes: Uint8Array,
  opts: GenOptions
) {
  const { seed, coldMode } = opts;
  blocks.fill(0);
  const carve = buildEntranceCarve(cx, cz, seed, !!coldMode);

  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = cx * CHUNK_SIZE + lx;
      const wz = cz * CHUNK_SIZE + lz;
      const { height, biome } = sampleColumn(wx, wz, seed, coldMode);
      const colIdx = lx + lz * CHUNK_SIZE;
      heights[colIdx] = height;
      biomes[colIdx] = biome;

      const dirtDepth = biome === Biome.MOUNTAINS || biome === Biome.SNOWY ? 2 : biome === Biome.MEADOW ? 5 : 4;
      const sandy = !coldMode && (biome === Biome.DESERT || biome === Biome.BEACH || biome === Biome.OCEAN);

      let variant: number = B.STONE;
      for (let y = 0; y <= height; y++) {
        const depth = height - y;
        if ((y & 3) === 0) variant = stoneVariant(wx, y, wz, seed);
        let id: number;

        if (y <= 1) {
          id = B.STONE; // bedrock now lies at the bottom of the deep world (y -800)
        } else if (depth === 0) {
          if (coldMode) {
            id = height > SEA_LEVEL + 28 ? B.SNOW : B.SNOW_GRASS;
          } else if (sandy) {
            id = B.SAND;
          } else if (biome === Biome.SNOWY) {
            id = B.SNOW_GRASS;
          } else if (biome === Biome.TAIGA) {
            id = hash2(wx, wz, seed + 51) > 0.6 ? B.PODZOL : B.GRASS;
          } else if (biome === Biome.MOUNTAINS && height > SEA_LEVEL + 26) {
            id = variant;
          } else {
            id = B.GRASS;
          }
          if (height <= SEA_LEVEL && !sandy && !coldMode) id = B.GRAVEL;
        } else if (depth <= dirtDepth) {
          if (coldMode && depth === 1) id = B.DIRT;
          else if (sandy) id = depth <= 2 ? B.SAND : B.SANDSTONE;
          else if (biome === Biome.TAIGA && depth === 1) id = B.DIRT;
          else id = B.DIRT;
        } else {
          id = variant;
          const ore = oreAt(wx, y, wz, seed, height, opts.oreBoost);
          if (ore) id = ore;
          else if (noise3(wx * 0.09, y * 0.09, wz * 0.09, seed + 808) > 0.88) id = B.GRAVEL;
          else if (y < 20 && noise3(wx * 0.1, y * 0.12, wz * 0.1, seed + 2048) > 0.84) id = B.CLAY;
        }

        // keep the top two layers solid so grass, flowers and trees never hang over a cave
        const carved = carve !== null && carve[blockIndex(lx, y, lz)] === 1;
        if (y > 2 && ((depth > 1 && caveAt(wx, y, wz, seed, height)) || carved)) {
          // lava pools only sit on something solid, never float in mid-air
          const below = blocks[blockIndex(lx, y - 1, lz)];
          const supported = below !== 0 && below !== B.COBWEB;
          if (supported && lavaLakeAt(wx, y, wz, seed)) blocks[blockIndex(lx, y, lz)] = B.LAVA;
          else if (supported && hash3(wx, y, wz, seed + 4141) > 0.992) blocks[blockIndex(lx, y, lz)] = B.COBWEB; // webs only sit on a floor
          continue;
        }

        blocks[blockIndex(lx, y, lz)] = id;
      }

      // Underground lava basins
      for (let y = 3; y <= 12; y++) {
        if (blocks[blockIndex(lx, y, lz)] !== 0) continue;
        if (lavaLakeAt(wx, y, wz, seed)) blocks[blockIndex(lx, y, lz)] = B.LAVA;
      }

      // Oceans and lakes (frozen in cold mode)
      for (let y = height + 1; y <= SEA_LEVEL; y++) {
        if (coldMode) {
          blocks[blockIndex(lx, y, lz)] = y === SEA_LEVEL ? B.ICE : B.WATER;
        } else {
          blocks[blockIndex(lx, y, lz)] = biome === Biome.SNOWY && y === SEA_LEVEL ? B.ICE : B.WATER;
        }
      }

      if (height >= SEA_LEVEL) {
        const surfaceY = height + 1;
        const r = hash2(wx * 7.3, wz * 3.1, seed + 99);
        if ((coldMode || biome === Biome.SNOWY) && blocks[blockIndex(lx, height, lz)] !== B.SNOW_GRASS && r > 0.35) {
          blocks[blockIndex(lx, surfaceY, lz)] = B.SNOW;
        }
      }
    }
  }

  decorate(cx, cz, blocks, heights, biomes, opts);
}

function placeLeafSphere(
  blocks: Uint8Array,
  cx: number,
  cy: number,
  cz: number,
  rx: number,
  ry: number,
  rz: number,
  leafId: number,
  seed: number
) {
  for (let dy = -ry; dy <= ry; dy++) {
    const sy = 1 - Math.abs(dy) / (ry + 0.5);
    const crx = rx * sy;
    const crz = rz * sy;
    for (let dx = -Math.floor(crx); dx <= Math.floor(crx); dx++) {
      if (Math.abs(dx) > crx) continue;
      for (let dz = -Math.floor(crz); dz <= Math.floor(crz); dz++) {
        if (Math.abs(dz) > crz) continue;
        if (Math.abs(dx) / crx + Math.abs(dz) / crz > 1.1) continue;
        if (hash3(cx + dx, cy + dy, cz + dz, seed + 777) > 0.82) continue;
        placeIfAir(blocks, cx + dx, cy + dy, cz + dz, leafId);
      }
    }
  }
}

function placeIfAir(blocks: Uint8Array, lx: number, y: number, lz: number, id: number) {
  if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || y < 0 || y >= GEN_HEIGHT) return;
  const i = blockIndex(lx, y, lz);
  if (blocks[i] === 0) blocks[i] = id;
}

function surfaceKind(biome: number, height: number): "grass" | "sand" | "snow" | "stone" | "none" {
  if (height <= SEA_LEVEL) return "none";
  if (biome === Biome.DESERT || biome === Biome.BEACH || biome === Biome.OCEAN) return "sand";
  if (biome === Biome.SNOWY) return "snow";
  if (biome === Biome.MOUNTAINS && height > SEA_LEVEL + 26) return "stone";
  return "grass";
}

/* ---------------- Cave entrances ----------------
 * One slanted shaft per 56x56 cell: it starts at the surface, runs down at an angle and ends in a
 * small chamber, so there are real ways into the caves. Positions come from the seed only, so a shaft
 * that crosses a chunk border is carved identically by both chunks. */
const MOUTH_CELL = 56;

function mouthOf(gx: number, gz: number, seed: number) {
  if (hash2(gx * 17.3, gz * 5.1, seed + 7001) < 0.42) return null;
  const px = gx * MOUTH_CELL + Math.floor(hash2(gx * 3.7, gz * 9.3, seed + 7002) * MOUTH_CELL);
  const pz = gz * MOUTH_CELL + Math.floor(hash2(gx * 8.1, gz * 2.9, seed + 7003) * MOUTH_CELL);
  const angle = hash2(gx * 6.1, gz * 4.3, seed + 7004) * Math.PI * 2;
  const length = 34 + hash2(gx * 1.9, gz * 7.7, seed + 7005) * 16;
  return { px, pz, angle, length };
}

function nearCaveMouth(wx: number, wz: number, seed: number) {
  const gx0 = Math.floor(wx / MOUTH_CELL);
  const gz0 = Math.floor(wz / MOUTH_CELL);
  for (let gz = gz0 - 1; gz <= gz0 + 1; gz++) {
    for (let gx = gx0 - 1; gx <= gx0 + 1; gx++) {
      const m = mouthOf(gx, gz, seed);
      if (!m) continue;
      for (let t = 0; t <= 12; t += 3) {
        const dx = wx - (m.px + Math.cos(m.angle) * t * 0.75);
        const dz = wz - (m.pz + Math.sin(m.angle) * t * 0.75);
        if (dx * dx + dz * dz < 36) return true;
      }
    }
  }
  return false;
}

function buildEntranceCarve(cx: number, cz: number, seed: number, coldMode: boolean): Uint8Array | null {
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;
  let carve: Uint8Array | null = null;
  const stamp = (sx: number, sy: number, sz: number, r: number) => {
    const ri = Math.ceil(r);
    if (sx + ri < x0 || sx - ri >= x0 + CHUNK_SIZE || sz + ri < z0 || sz - ri >= z0 + CHUNK_SIZE) return;
    if (!carve) carve = new Uint8Array(CHUNK_VOLUME);
    for (let dy = -ri; dy <= ri; dy++) {
      const y = Math.round(sy) + dy;
      if (y < 3 || y >= GEN_HEIGHT) continue;
      for (let dz = -ri; dz <= ri; dz++) {
        for (let dx = -ri; dx <= ri; dx++) {
          if (dx * dx + dy * dy + dz * dz > r * r) continue;
          const lx = Math.round(sx) + dx - x0;
          const lz = Math.round(sz) + dz - z0;
          if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE) continue;
          carve[blockIndex(lx, y, lz)] = 1;
        }
      }
    }
  };

  const reach = 50;
  for (let gz = Math.floor((z0 - reach) / MOUTH_CELL); gz <= Math.floor((z0 + CHUNK_SIZE + reach) / MOUTH_CELL); gz++) {
    for (let gx = Math.floor((x0 - reach) / MOUTH_CELL); gx <= Math.floor((x0 + CHUNK_SIZE + reach) / MOUTH_CELL); gx++) {
      const m = mouthOf(gx, gz, seed);
      if (!m) continue;
      if (m.px < x0 - reach || m.px > x0 + CHUNK_SIZE + reach || m.pz < z0 - reach || m.pz > z0 + CHUNK_SIZE + reach) continue;
      const col = sampleColumn(m.px, m.pz, seed, coldMode);
      if (col.height <= SEA_LEVEL + 3 || col.biome === Biome.OCEAN || col.biome === Biome.BEACH) continue;
      const dirX = Math.cos(m.angle);
      const dirZ = Math.sin(m.angle);
      let endX = m.px;
      let endY = col.height;
      let endZ = m.pz;
      for (let t = 0; t <= m.length; t += 0.7) {
        const sx = m.px + dirX * t * 0.75;
        const sz = m.pz + dirZ * t * 0.75;
        const sy = Math.max(9, col.height + 1.5 - t * 0.8);
        stamp(sx, sy, sz, Math.max(1.3, 2.0 - t * 0.02));
        endX = sx;
        endY = sy;
        endZ = sz;
      }
      stamp(endX, endY + 1, endZ, 2.9); // small chamber at the bottom
    }
  }
  return carve;
}

type TreeKind = {
  log: number;
  leaf: number;
  trunk: number;
  spruce: boolean;
  jungle: boolean;
  acacia: boolean;
} | null;

function treeAt(wx: number, wz: number, seed: number, coldMode = false): TreeKind {
  // Only one tree can win within a 5x5 area, so trunks are always 3+ blocks apart and never merge.
  const score = hash2(wx * 3.77, wz * 8.11, seed + 404);
  if (score < 0.9) return null;
  for (let dx = -2; dx <= 2; dx++) {
    for (let dz = -2; dz <= 2; dz++) {
      if (dx === 0 && dz === 0) continue;
      if (hash2((wx + dx) * 3.77, (wz + dz) * 8.11, seed + 404) >= score) return null;
    }
  }

  // villages are cleared of trees, with a margin so no crown reaches into a lot
  if (!coldMode && nearVillage(wx, wz, seed, VILLAGE_RADIUS + 6)) return null;
  const { height, biome } = sampleColumn(wx, wz, seed, coldMode);
  const kind = surfaceKind(biome, height);
  if (kind !== "grass" && kind !== "snow") return null;
  if (nearCaveMouth(wx, wz, seed)) return null;

  const accept = coldMode
    ? 0.85
    : biome === Biome.FOREST
    ? 0.92
    : biome === Biome.TAIGA
    ? 0.9
    : biome === Biome.PLAINS
    ? 0.45
    : biome === Biome.SNOWY
    ? 0.5
    : biome === Biome.SAVANNA
    ? 0.35
    : biome === Biome.MEADOW
    ? 0.3
    : 0;
  if (hash2(wx * 1.9, wz * 5.3, seed + 405) > accept) return null;

  const spruce = coldMode || biome === Biome.TAIGA || biome === Biome.SNOWY;
  const acacia = !coldMode && biome === Biome.SAVANNA;
  const jungle = !coldMode && biome === Biome.FOREST && hash2(wx * 2.1, wz * 4.4, seed + 55) > 0.72;
  const birch = !spruce && !acacia && !jungle && hash2(wx * 1.3, wz * 2.9, seed + 77) > 0.66;
  const trunk = spruce
    ? 6 + Math.floor(hash2(wx * 5.1, wz * 1.9, seed + 808) * 4)
    : jungle
    ? 5 + Math.floor(hash2(wx * 5.1, wz * 1.9, seed + 808) * 5)
    : 4 + Math.floor(hash2(wx * 5.1, wz * 1.9, seed + 808) * 3);

  return {
    log: spruce ? B.SPRUCE_LOG : acacia ? B.ACACIA_LOG : jungle ? B.JUNGLE_LOG : birch ? B.BIRCH_LOG : B.LOG,
    leaf: spruce ? B.SPRUCE_LEAVES : acacia ? B.ACACIA_LEAVES : jungle ? B.JUNGLE_LEAVES : birch ? B.BIRCH_LEAVES : B.LEAVES,
    trunk,
    spruce,
    jungle,
    acacia,
  };
}

function decorate(
  cx: number,
  cz: number,
  blocks: Uint8Array,
  heights: Uint16Array,
  biomes: Uint8Array,
  opts: GenOptions
) {
  const { seed, coldMode } = opts;
  const MARGIN = 4;

  /* Trees */
  for (let gz = -MARGIN; gz < CHUNK_SIZE + MARGIN; gz++) {
    for (let gx = -MARGIN; gx < CHUNK_SIZE + MARGIN; gx++) {
      const wx = cx * CHUNK_SIZE + gx;
      const wz = cz * CHUNK_SIZE + gz;
      const tree = treeAt(wx, wz, seed, coldMode);
      if (!tree) continue;
      const { height } = sampleColumn(wx, wz, seed, coldMode);

      for (let i = 1; i <= tree.trunk; i++) placeIfAir(blocks, gx, height + i, gz, tree.log);

      const crownY = height + tree.trunk;
      if (tree.spruce) {
        for (let dy = 0; dy <= 4; dy++) {
          const r = Math.max(1, 3 - Math.floor(dy * 0.7));
          for (let dx = -r; dx <= r; dx++) {
            for (let dz = -r; dz <= r; dz++) {
              if (Math.abs(dx) + Math.abs(dz) > r + 1) continue;
              if (hash3(wx + dx, crownY + dy, wz + dz, seed + 1717) > 0.88) continue;
              placeIfAir(blocks, gx + dx, crownY + dy, gz + dz, tree.leaf);
            }
          }
        }
        placeIfAir(blocks, gx, crownY + 5, gz, tree.leaf);
      } else if (tree.jungle) {
        placeLeafSphere(blocks, gx, crownY + 1, gz, 3, 2, 3, tree.leaf, seed);
        placeLeafSphere(blocks, gx, crownY + 3, gz, 2, 1, 2, tree.leaf, seed);
      } else if (tree.acacia) {
        for (let dx = -3; dx <= 3; dx++) {
          for (let dz = -3; dz <= 3; dz++) {
            if (Math.abs(dx) + Math.abs(dz) > 3) continue;
            if (hash3(wx + dx, crownY, wz + dz, seed + 1717) > 0.85) continue;
            placeIfAir(blocks, gx + dx, crownY, gz + dz, tree.leaf);
          }
        }
        for (let dx = -2; dx <= 2; dx++) {
          for (let dz = -2; dz <= 2; dz++) {
            if (Math.abs(dx) + Math.abs(dz) > 2) continue;
            if (hash3(wx + dx, crownY + 1, wz + dz, seed + 1717) > 0.85) continue;
            placeIfAir(blocks, gx + dx, crownY + 1, gz + dz, tree.leaf);
          }
        }
      } else {
        placeLeafSphere(blocks, gx, crownY, gz, 3, 2, 3, tree.leaf, seed);
        placeLeafSphere(blocks, gx, crownY + 2, gz, 2, 1, 2, tree.leaf, seed);
      }
    }
  }

  decorateStructures(cx, cz, blocks, heights, opts);

  /* Ground cover */
  for (let lz = 0; lz < CHUNK_SIZE; lz++) {
    for (let lx = 0; lx < CHUNK_SIZE; lx++) {
      const wx = cx * CHUNK_SIZE + lx;
      const wz = cz * CHUNK_SIZE + lz;
      const colIdx = lx + lz * CHUNK_SIZE;
      const height = heights[colIdx];
      const biome = biomes[colIdx];
      if (height <= SEA_LEVEL) continue;

      const surfaceY = height + 1;
      if (blocks[blockIndex(lx, surfaceY, lz)] !== 0) continue;
      const ground = blocks[blockIndex(lx, height, lz)];
      const grassy = ground === B.GRASS || ground === B.PODZOL || ground === B.SNOW_GRASS;
      if (!grassy && ground !== B.SAND) continue;
      if (treeAt(wx, wz, seed, coldMode)) continue;

      const flora = hash2(wx * 9.13, wz * 4.57, seed + 1919);

      if (coldMode) {
        if (flora > 0.4) placeIfAir(blocks, lx, surfaceY, lz, B.SNOW);
        continue;
      }

      if (biome === Biome.DESERT) {
        const roll = hash2(wx * 3.77, wz * 8.11, seed + 404);
        if (roll > 0.988) {
          const tall = 2 + Math.floor(hash2(wx, wz, seed + 12) * 2);
          for (let i = 1; i <= tall; i++) placeIfAir(blocks, lx, height + i, lz, B.CACTUS);
        } else if (flora > 0.93) {
          placeIfAir(blocks, lx, surfaceY, lz, B.DEAD_BUSH);
        } else if (roll < 0.004) {
          placeIfAir(blocks, lx, surfaceY, lz, B.PUMPKIN);
        }
        continue;
      }

      if (!grassy || biome === Biome.SNOWY) continue;

      const meadow = biome === Biome.MEADOW;
      const grassChance = meadow ? 0.3 : biome === Biome.PLAINS ? 0.6 : biome === Biome.SAVANNA ? 0.56 : 0.7;
      const flowerChance = meadow ? 0.6 : 0.94;
      if (flora > flowerChance) {
        const pick = hash2(wx * 2.3, wz * 6.7, seed + 2727);
        placeIfAir(blocks, lx, surfaceY, lz, pick < 0.38 ? B.POPPY : pick < 0.72 ? B.DANDELION : B.CORNFLOWER);
      } else if (flora > grassChance) {
        placeIfAir(blocks, lx, surfaceY, lz, B.TALL_GRASS);
      } else if (biome === Biome.TAIGA && flora < 0.035) {
        placeIfAir(blocks, lx, surfaceY, lz, hash2(wx, wz, seed + 3) > 0.5 ? B.MUSHROOM_RED : B.MUSHROOM_BROWN);
      } else if (biome === Biome.FOREST && flora < 0.018) {
        placeIfAir(blocks, lx, surfaceY, lz, B.SAPLING);
      }

      /* Sugar cane next to water */
      if (flora > 0.97) {
        let wet = false;
        for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
          const nx = lx + dx;
          const nz = lz + dz;
          if (nx < 0 || nz < 0 || nx >= CHUNK_SIZE || nz >= CHUNK_SIZE) continue;
          const nTop = heights[nx + nz * CHUNK_SIZE];
          if (blocks[blockIndex(nx, nTop + 1, nz)] === B.WATER || nTop < SEA_LEVEL) wet = true;
        }
        if (wet) {
          const tall = 2 + Math.floor(hash2(wx, wz, seed + 90) * 2);
          for (let i = 1; i <= tall; i++) placeIfAir(blocks, lx, height + i, lz, B.SUGAR_CANE);
        }
      }
    }
  }

  /* Lily pads on still water */
  if (!coldMode) {
    for (let lz = 0; lz < CHUNK_SIZE; lz++) {
      for (let lx = 0; lx < CHUNK_SIZE; lx++) {
        if (blocks[blockIndex(lx, SEA_LEVEL, lz)] !== B.WATER) continue;
        if (blocks[blockIndex(lx, SEA_LEVEL + 1, lz)] !== 0) continue;
        const wx = cx * CHUNK_SIZE + lx;
        const wz = cz * CHUNK_SIZE + lz;
        if (hash2(wx * 4.4, wz * 6.6, seed + 707) > 0.97) placeIfAir(blocks, lx, SEA_LEVEL + 1, lz, B.LILY_PAD);
      }
    }
  }
}

/* ---------------- Structure cells ----------------
 * The world is cut into cells of 100 x 100 columns (10 000 tiles). Each cell rolls once against the percent table
 * below and gets AT MOST ONE structure: a village, a ruin, a well, or nothing when the roll lands in the
 * remaining percent. A higher percent makes that structure more likely to appear in a cell. Everything comes
 * from the seed alone, so a structure that crosses a chunk border is built identically by every chunk it touches.
 * (Sites with unsuitable terrain - water, mountains, steep slopes - are skipped, so real density is a bit lower.)
 *
 * Edit the percents to tune the world: they should add up to 100 or less. */
export const STRUCTURE_CELL = 100;
export type StructureKind = "village" | "ruin" | "well";
export const STRUCTURE_CHANCES: { kind: StructureKind; percent: number }[] = [
  { kind: "village", percent: 12 },
  { kind: "ruin", percent: 40 },
  { kind: "well", percent: 30 },
];

/** villages are rare: each block of 10 x 10 cells (1000 x 1000 columns) holds at most this many ... */
export const VILLAGE_CAP = 2;
/** ... except that every village beyond the cap still gets this small chance (percent) of appearing */
export const VILLAGE_EXTRA_PERCENT = 0.3;
const REGION_CELLS = 10;

const cellRoll = (gx: number, gz: number, seed: number) => hash2(gx * 1.37 + 0.41, gz * 2.11 + 0.73, seed + 12000) * 100;
const villagePercent = STRUCTURE_CHANCES.find((e) => e.kind === "village")?.percent ?? 0;
const rankCache = new Map<string, number>();

/** how many village-rolling cells of the same 1000 x 1000 block have a lower roll than this one (0 = first) */
function villageRank(gx: number, gz: number, seed: number): number {
  const key = `${seed}|${gx}|${gz}`;
  const cached = rankCache.get(key);
  if (cached !== undefined) return cached;
  const rx = Math.floor(gx / REGION_CELLS) * REGION_CELLS;
  const rz = Math.floor(gz / REGION_CELLS) * REGION_CELLS;
  const mine = cellRoll(gx, gz, seed);
  let rank = 0;
  for (let z = rz; z < rz + REGION_CELLS; z++)
    for (let x = rx; x < rx + REGION_CELLS; x++) {
      if ((x === gx && z === gz) || cellRoll(x, z, seed) >= villagePercent) continue;
      const r = cellRoll(x, z, seed);
      if (r < mine || (r === mine && (z < gz || (z === gz && x < gx)))) rank++;
    }
  if (rankCache.size > 4096) rankCache.clear();
  rankCache.set(key, rank);
  return rank;
}

/** which structure (if any) the cell wants, chosen by one seeded percent roll */
export function structureOfCell(gx: number, gz: number, seed: number): StructureKind | null {
  const roll = cellRoll(gx, gz, seed);
  let acc = 0;
  for (const entry of STRUCTURE_CHANCES) {
    acc += entry.percent;
    if (roll < acc) {
      if (entry.kind === "village" && villageRank(gx, gz, seed) >= VILLAGE_CAP) {
        // over the cap: only a rare lucky cell still gets a third (fourth, ...) village
        return hash2(gx * 4.9 + 1.3, gz * 6.1 + 0.9, seed + 12100) * 100 < VILLAGE_EXTRA_PERCENT ? "village" : null;
      }
      return entry.kind;
    }
  }
  return null;
}

/* ---------------- Villages ----------------
 * Layout (+x east, +z south): a well on a cobble plaza in the middle, two gravel roads crossing it and up to
 * eight lots: four close to the plaza and four at the ends of the north-south road. */
export const VILLAGE_CELL = STRUCTURE_CELL;
export const VILLAGE_RADIUS = 26;
const VILLAGE_MARGIN = 24;

type BuildingKind = "house" | "bighouse" | "smith" | "library" | "farm" | "barn";

export type VillageBuilding = {
  kind: BuildingKind;
  /** centre of the building */
  x: number;
  z: number;
  /** which way the door faces: 0 north (-z), 1 east (+x), 2 south (+z), 3 west (-x) */
  rot: number;
  /** half sizes: hw across the door wall, hd along the depth */
  hw: number;
  hd: number;
  /** floor height */
  base: number;
  roof: number;
};

export type Village = {
  x: number;
  z: number;
  /** height of the plaza */
  base: number;
  biome: number;
  buildings: VillageBuilding[];
  /** places where a villager can stand: x, y (feet), z */
  spots: [number, number, number][];
};

const VILLAGE_BIOMES = new Set<number>([Biome.PLAINS, Biome.MEADOW, Biome.SAVANNA, Biome.DESERT, Biome.FOREST, Biome.TAIGA, Biome.SNOWY]);

/** lot centres relative to the village centre, and which way their doors face (towards the nearer road) */
const VILLAGE_SLOTS: [number, number, number][] = [
  [-10, -8, 2],
  [10, -8, 2],
  [-10, 8, 0],
  [10, 8, 0],
  [-8, -19, 1],
  [8, -19, 3],
  [-8, 19, 1],
  [8, 19, 3],
];
const INNER_KINDS: BuildingKind[] = ["house", "house", "bighouse", "library", "smith", "farm", "barn"];
const OUTER_KINDS: BuildingKind[] = ["house", "farm", "barn", "house", "smith"];
const KIND_SIZE: Record<BuildingKind, [number, number]> = {
  house: [2, 2],
  bighouse: [3, 3],
  smith: [3, 2],
  library: [2, 3],
  farm: [3, 3],
  barn: [3, 3],
};

/** local (u across, d along the depth) to a world offset; the door sits at d = -hd */
function mapUV(rot: number, u: number, d: number): [number, number] {
  return rot === 0 ? [u, d] : rot === 1 ? [-d, u] : rot === 2 ? [-u, -d] : [d, -u];
}

type VillageStyle = { wall: number; frame: number; floor: number; roofs: number[]; yard: number };
function villageStyle(biome: number): VillageStyle {
  if (biome === Biome.DESERT) return { wall: B.SANDSTONE, frame: B.TERRACOTTA, floor: B.SANDSTONE, roofs: [B.TERRACOTTA, B.SANDSTONE], yard: B.SAND };
  if (biome === Biome.TAIGA) return { wall: B.SPRUCE_PLANKS, frame: B.SPRUCE_LOG, floor: B.SPRUCE_PLANKS, roofs: [B.COBBLE, B.SPRUCE_PLANKS], yard: B.GRASS };
  if (biome === Biome.SNOWY) return { wall: B.SPRUCE_PLANKS, frame: B.SPRUCE_LOG, floor: B.SPRUCE_PLANKS, roofs: [B.COBBLE, B.SPRUCE_PLANKS, B.SNOW], yard: B.SNOW_GRASS };
  if (biome === Biome.SAVANNA) return { wall: B.PLANKS, frame: B.ACACIA_LOG, floor: B.PLANKS, roofs: [B.TERRACOTTA, B.SPRUCE_PLANKS], yard: B.GRASS };
  return { wall: B.PLANKS, frame: B.LOG, floor: B.PLANKS, roofs: [B.SPRUCE_PLANKS, B.COBBLE, B.BRICKS], yard: B.GRASS };
}

const villageCache = new Map<string, Village | null>();

function layoutVillage(px: number, pz: number, baseHeight: number, biome: number, seed: number): Village {
  const style = villageStyle(biome);
  const buildings: VillageBuilding[] = [];
  const spots: [number, number, number][] = [
    [px + 3, baseHeight + 1.02, pz + 3],
    [px - 3, baseHeight + 1.02, pz - 3],
    [px + 3, baseHeight + 1.02, pz - 3],
    [px - 3, baseHeight + 1.02, pz + 3],
  ];
  VILLAGE_SLOTS.forEach(([dx, dz, rot], i) => {
    const r = hash2(px * 0.37 + i * 5.1, pz * 0.53 + i * 2.3, seed + 11100 + i);
    if (i >= 4 && hash2(px * 0.91 + i * 1.7, pz * 0.43 - i * 3.9, seed + 11200 + i) < 0.22) return; // some outer lots stay empty
    const pool = i < 4 ? INNER_KINDS : OUTER_KINDS;
    let kind = pool[Math.floor(r * pool.length)];
    if (i === 0) kind = "house";
    if (i === 1) kind = r < 0.5 ? "bighouse" : "house";
    const [hw, hd] = KIND_SIZE[kind];
    const x = px + dx;
    const z = pz + dz;
    const base = Math.max(baseHeight - 4, Math.min(baseHeight + 4, sampleColumn(x, z, seed).height));
    const roof = style.roofs[Math.floor(hash2(x * 0.71, z * 0.29, seed + 11300) * style.roofs.length)];
    buildings.push({ kind, x, z, rot, hw, hd, base, roof });
    const [ox, oz] = mapUV(rot, 0, -hd - 1);
    spots.push([x + ox + 0.5, base + 1.02, z + oz + 0.5]);
  });
  return { x: px, z: pz, base: baseHeight, biome, buildings, spots };
}

/** the village of a structure cell, or null when its terrain is no good (water, mountains, steep slopes) */
export function villageOf(gx: number, gz: number, seed: number): Village | null {
  const key = `${seed}|${gx}|${gz}`;
  const cached = villageCache.get(key);
  if (cached !== undefined) return cached;
  if (structureOfCell(gx, gz, seed) !== "village") {
    villageCache.set(key, null);
    return null;
  }

  let found: Village | null = null;
  for (let attempt = 0; attempt < 14 && !found; attempt++) {
    const span = VILLAGE_CELL - 2 * VILLAGE_MARGIN;
    const px = gx * VILLAGE_CELL + VILLAGE_MARGIN + Math.floor(hash2(gx * 3.1 + attempt * 11.7, gz * 5.3 + attempt * 3.3, seed + 11001) * span);
    const pz = gz * VILLAGE_CELL + VILLAGE_MARGIN + Math.floor(hash2(gx * 7.7 + attempt * 2.9, gz * 1.3 + attempt * 13.1, seed + 11002) * span);
    const centre = sampleColumn(px, pz, seed);
    if (!VILLAGE_BIOMES.has(centre.biome) || centre.height <= SEA_LEVEL + 2 || centre.height > SEA_LEVEL + 26) continue;
    let lo = centre.height;
    let hi = centre.height;
    let ok = true;
    for (let i = 0; i < 8 && ok; i++) {
      const a = (i * Math.PI) / 4;
      const s = sampleColumn(Math.round(px + Math.cos(a) * 16), Math.round(pz + Math.sin(a) * 16), seed);
      if (s.height <= SEA_LEVEL + 1 || s.biome === Biome.OCEAN || s.biome === Biome.BEACH || s.biome === Biome.MOUNTAINS) ok = false;
      lo = Math.min(lo, s.height);
      hi = Math.max(hi, s.height);
    }
    if (!ok || hi - lo > 10) continue;
    found = layoutVillage(px, pz, centre.height, centre.biome, seed);
  }
  if (villageCache.size > 2048) villageCache.clear();
  villageCache.set(key, found);
  return found;
}

/** every village whose centre lies within `radius` of a point */
export function villagesNear(wx: number, wz: number, radius: number, seed: number): Village[] {
  const out: Village[] = [];
  for (let gz = Math.floor((wz - radius) / VILLAGE_CELL); gz <= Math.floor((wz + radius) / VILLAGE_CELL); gz++) {
    for (let gx = Math.floor((wx - radius) / VILLAGE_CELL); gx <= Math.floor((wx + radius) / VILLAGE_CELL); gx++) {
      const v = villageOf(gx, gz, seed);
      if (v && Math.hypot(v.x - wx, v.z - wz) <= radius) out.push(v);
    }
  }
  return out;
}

function nearVillage(wx: number, wz: number, seed: number, radius: number) {
  return villagesNear(wx, wz, radius, seed).length > 0;
}

function buildVillage(v: Village, cx: number, cz: number, blocks: Uint8Array, heights: Uint16Array, seed: number) {
  const x0c = cx * CHUNK_SIZE;
  const z0c = cz * CHUNK_SIZE;
  const inChunk = (wx: number, wz: number) => wx >= x0c && wz >= z0c && wx < x0c + CHUNK_SIZE && wz < z0c + CHUNK_SIZE;
  const put = (wx: number, y: number, wz: number, id: number) => {
    if (inChunk(wx, wz)) setIn(blocks, wx - x0c, y, wz - z0c, id);
  };
  const groundAt = (wx: number, wz: number) => heights[wx - x0c + (wz - z0c) * CHUNK_SIZE];
  const style = villageStyle(v.biome);
  const under = style.yard === B.SAND ? B.SANDSTONE : B.DIRT;
  const rnd = (a: number, b: number, c: number) => hash3(a, b, c, seed + 11400);

  /** flatten a rectangle to `base`: fill below with earth, clear everything above, lay `top` */
  const level = (xa: number, za: number, xb: number, zb: number, base: number, top: number | ((wx: number, wz: number) => number)) => {
    for (let wz = za; wz <= zb; wz++) {
      for (let wx = xa; wx <= xb; wx++) {
        if (!inChunk(wx, wz)) continue;
        const g = groundAt(wx, wz);
        for (let y = g + 1; y < base; y++) put(wx, y, wz, under);
        for (let y = base + 1; y <= Math.max(g, base + 9); y++) put(wx, y, wz, 0);
        put(wx, base, wz, typeof top === "number" ? top : top(wx, wz));
      }
    }
  };

  /* plaza and well */
  level(v.x - 4, v.z - 4, v.x + 4, v.z + 4, v.base, (wx, wz) => (rnd(wx, 0, wz) < 0.3 ? B.GRAVEL : B.COBBLE));
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = -1; dx <= 1; dx++) {
      const wx = v.x + dx;
      const wz = v.z + dz;
      put(wx, v.base + 4, wz, style.roofs[0]);
      if (dx === 0 && dz === 0) {
        put(wx, v.base, wz, B.WATER);
        put(wx, v.base - 1, wz, B.WATER);
        continue;
      }
      put(wx, v.base + 1, wz, rnd(wx, 1, wz) < 0.3 ? B.MOSSY : B.COBBLE);
      if (Math.abs(dx) === 1 && Math.abs(dz) === 1) {
        put(wx, v.base + 2, wz, style.frame);
        put(wx, v.base + 3, wz, style.frame);
      }
    }
  }

  /* lamp posts around the plaza */
  const lamp = (wx: number, wz: number, y: number) => {
    for (let i = 1; i <= 3; i++) put(wx, y + i, wz, style.frame);
    put(wx, y + 4, wz, B.TORCH);
  };
  lamp(v.x - 4, v.z - 4, v.base);
  lamp(v.x + 4, v.z - 4, v.base);
  lamp(v.x - 4, v.z + 4, v.base);
  lamp(v.x + 4, v.z + 4, v.base);

  /* gravel roads follow the terrain */
  const road = (wx: number, wz: number) => {
    if (!inChunk(wx, wz)) return;
    const g = groundAt(wx, wz);
    if (g <= SEA_LEVEL) return;
    put(wx, g, wz, rnd(wx, 2, wz) < 0.25 ? B.COBBLE : B.GRAVEL);
    put(wx, g + 1, wz, 0);
    put(wx, g + 2, wz, 0);
  };
  for (let d = 5; d <= 24; d++) {
    for (let w = -1; w <= 1; w++) {
      road(v.x + d, v.z + w);
      road(v.x - d, v.z + w);
      road(v.x + w, v.z + d);
      road(v.x + w, v.z - d);
    }
  }

  /* buildings */
  const at = (b: VillageBuilding, u: number, y: number, d: number, id: number) => {
    const [ox, oz] = mapUV(b.rot, u, d);
    put(b.x + ox, b.base + y, b.z + oz, id);
  };

  const shell = (b: VillageBuilding, wall: number, frame: number, wideDoor: boolean) => {
    const { hw, hd } = b;
    for (let d = -hd; d <= hd; d++) {
      for (let u = -hw; u <= hw; u++) {
        at(b, u, 0, d, style.floor);
        const edgeU = Math.abs(u) === hw;
        const edgeD = Math.abs(d) === hd;
        if (!edgeU && !edgeD) continue;
        const corner = edgeU && edgeD;
        for (let y = 1; y <= 3; y++) {
          let id = corner ? frame : wall;
          if (d === -hd && (wideDoor ? Math.abs(u) <= 1 : u === 0) && y <= 2) id = 0;
          else if (!corner && y === 2 && ((edgeU && d === 0) || (d === hd && u === 0))) id = B.GLASS;
          at(b, u, y, d, id);
        }
      }
    }
    // solid stepped gable roof with a one block overhang
    for (let k = 0; k <= hw + 1; k++) {
      for (let d = -hd - 1; d <= hd + 1; d++) {
        for (let u = -(hw + 1 - k); u <= hw + 1 - k; u++) at(b, u, 4 + k, d, b.roof);
      }
    }
  };

  for (const b of v.buildings) {
    const ex = b.rot % 2 === 0 ? b.hw : b.hd;
    const ez = b.rot % 2 === 0 ? b.hd : b.hw;
    // the lot may be in another chunk while its path still crosses this one
    const lotHere = !(b.x + ex + 1 < x0c || b.x - ex - 1 >= x0c + CHUNK_SIZE || b.z + ez + 1 < z0c || b.z - ez - 1 >= z0c + CHUNK_SIZE);
    if (lotHere) {
      level(b.x - ex - 1, b.z - ez - 1, b.x + ex + 1, b.z + ez + 1, b.base, style.yard);
      const { hw, hd } = b;
      if (b.kind === "farm") {
        for (let d = -hd; d <= hd; d++) {
          for (let u = -hw; u <= hw; u++) {
            const edge = Math.abs(u) === hw || Math.abs(d) === hd;
            if (edge) {
              at(b, u, 0, d, style.floor);
              if (Math.abs(u) === hw && Math.abs(d) === hd) {
                at(b, u, 1, d, style.frame);
                at(b, u, 2, d, B.TORCH);
              }
            } else if (u === 0) {
              at(b, u, 0, d, B.WATER);
            } else {
              at(b, u, 0, d, B.DIRT);
              const r = rnd(b.x + u, d, b.z + 7);
              at(b, u, 1, d, r < 0.35 ? B.MELON : r < 0.62 ? B.PUMPKIN : r < 0.75 ? B.TALL_GRASS : 0);
            }
          }
        }
      } else if (b.kind === "house") {
        shell(b, style.wall, style.frame, false);
        at(b, 1, 1, 1, B.BED);
        at(b, 1, 1, 0, B.BED_HEAD);
        at(b, -1, 1, 1, B.CRAFTING);
        at(b, -1, 1, -1, B.TORCH);
        if (rnd(b.x, 3, b.z) < 0.6) at(b, 1, 1, -1, B.CHEST);
      } else if (b.kind === "bighouse") {
        shell(b, style.wall, style.frame, false);
        for (let d = -1; d <= 1; d++) for (let u = -1; u <= 1; u++) at(b, u, 0, d, B.WOOL_RED);
        at(b, 2, 1, 2, B.BED);
        at(b, 2, 1, 1, B.BED_HEAD);
        at(b, -2, 1, 2, B.BED);
        at(b, -2, 1, 1, B.BED_HEAD);
        at(b, 0, 1, 2, B.CRAFTING);
        for (let y = 1; y <= 2; y++) {
          at(b, -2, y, 0, B.BOOKSHELF);
          at(b, -2, y, -1, B.BOOKSHELF);
        }
        at(b, 2, 1, -1, B.CHEST);
        at(b, -2, 1, -2, B.TORCH);
        at(b, 2, 1, -2, B.TORCH);
      } else if (b.kind === "library") {
        shell(b, style.wall, style.frame, false);
        for (let d = 0; d <= 2; d++) {
          for (let y = 1; y <= 2; y++) {
            at(b, -1, y, d, B.BOOKSHELF);
            at(b, 1, y, d, B.BOOKSHELF);
          }
        }
        at(b, 0, 1, 2, B.CRAFTING);
        at(b, -1, 1, -2, B.TORCH);
        at(b, 1, 1, -2, B.TORCH);
      } else if (b.kind === "smith") {
        shell(b, B.COBBLE, style.frame, false);
        at(b, -2, 1, 1, B.FURNACE);
        at(b, -1, 1, 1, B.FURNACE);
        at(b, 0, 1, 1, B.CRAFTING);
        at(b, 1, 1, 1, B.IRON_BLOCK);
        at(b, 2, 1, 1, B.CHEST);
        at(b, -2, 1, -1, B.TORCH);
        at(b, 2, 1, -1, B.TORCH);
      } else {
        // barn: dark walls, a wide door and hay bales
        shell(b, B.SPRUCE_PLANKS, B.SPRUCE_LOG, true);
        for (const [u, d, h] of [[-2, 2, 2], [-1, 2, 1], [-2, 1, 1], [2, 2, 2], [1, 2, 1], [2, 1, 1]] as const) {
          for (let y = 1; y <= h; y++) at(b, u, y, d, B.HAY);
        }
        at(b, -2, 1, -2, B.CHEST);
        at(b, 2, 1, -2, B.TORCH);
      }
    }

    // a gravel path from the door to the road
    const dist = b.rot % 2 === 0 ? Math.abs(b.z - v.z) : Math.abs(b.x - v.x);
    for (let t = 1; t <= dist - b.hd - 1; t++) {
      const [ox, oz] = mapUV(b.rot, 0, -b.hd - t);
      const wx = b.x + ox;
      const wz = b.z + oz;
      if (!inChunk(wx, wz)) continue;
      if (t === 1) {
        put(wx, b.base, wz, B.GRAVEL);
      } else {
        const g = groundAt(wx, wz);
        if (g <= SEA_LEVEL) continue;
        put(wx, g, wz, B.GRAVEL);
        put(wx, g + 1, wz, 0);
      }
    }
  }
}

/* ---------------- Ruins & wells ----------------
 * Placed in the cells whose percent roll (see STRUCTURE_CHANCES) picked "ruin" or "well". */
const REGION = STRUCTURE_CELL;

function setIn(blocks: Uint8Array, lx: number, y: number, lz: number, id: number) {
  if (lx < 0 || lz < 0 || lx >= CHUNK_SIZE || lz >= CHUNK_SIZE || y < 1 || y >= GEN_HEIGHT) return;
  blocks[blockIndex(lx, y, lz)] = id;
}

function decorateStructures(cx: number, cz: number, blocks: Uint8Array, heights: Uint16Array, opts: GenOptions) {
  const { seed, coldMode } = opts;
  if (coldMode) return;
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;

  for (let gz = Math.floor((z0 - VILLAGE_RADIUS) / VILLAGE_CELL); gz <= Math.floor((z0 + CHUNK_SIZE + VILLAGE_RADIUS) / VILLAGE_CELL); gz++) {
    for (let gx = Math.floor((x0 - VILLAGE_RADIUS) / VILLAGE_CELL); gx <= Math.floor((x0 + CHUNK_SIZE + VILLAGE_RADIUS) / VILLAGE_CELL); gx++) {
      const v = villageOf(gx, gz, seed);
      if (!v) continue;
      if (v.x + VILLAGE_RADIUS < x0 || v.x - VILLAGE_RADIUS >= x0 + CHUNK_SIZE || v.z + VILLAGE_RADIUS < z0 || v.z - VILLAGE_RADIUS >= z0 + CHUNK_SIZE) continue;
      buildVillage(v, cx, cz, blocks, heights, seed);
    }
  }

  const minX = x0 - 6;
  const maxX = x0 + CHUNK_SIZE + 6;
  const minZ = z0 - 6;
  const maxZ = z0 + CHUNK_SIZE + 6;

  for (let gz = Math.floor(minZ / REGION); gz <= Math.floor(maxZ / REGION); gz++) {
    for (let gx = Math.floor(minX / REGION); gx <= Math.floor(maxX / REGION); gx++) {
      const kind = structureOfCell(gx, gz, seed);
      if (kind !== "ruin" && kind !== "well") continue;
      const sx = gx * REGION + 8 + Math.floor(hash2(gx * 3.3, gz * 9.1, seed + 9002) * (REGION - 16));
      const sz = gz * REGION + 8 + Math.floor(hash2(gx * 5.9, gz * 2.7, seed + 9003) * (REGION - 16));
      if (sx < minX || sx > maxX || sz < minZ || sz > maxZ) continue;

      const { height, biome } = sampleColumn(sx, sz, seed);
      if (height <= SEA_LEVEL + 2 || biome === Biome.OCEAN || biome === Biome.BEACH || biome === Biome.SNOWY || biome === Biome.MOUNTAINS) continue;
      if (nearVillage(sx, sz, seed, VILLAGE_RADIUS + 8)) continue;

      const well = kind === "well";
      const base = height;
      const rx0 = sx - 2;
      const rz0 = sz - 2;
      const rough = (x: number, y: number, z: number) => {
        const r = hash3(x, y, z, seed + 9005);
        return r < 0.3 ? B.MOSSY : r < 0.65 ? B.STONE_BRICKS : B.COBBLE;
      };

      // level the site: foundation under low ground, clear anything above the floor
      for (let dz = 0; dz < 5; dz++) {
        for (let dx = 0; dx < 5; dx++) {
          const wx = rx0 + dx;
          const wz = rz0 + dz;
          const ground = sampleColumn(wx, wz, seed).height;
          for (let y = ground + 1; y < base; y++) setIn(blocks, wx - cx * CHUNK_SIZE, y, wz - cz * CHUNK_SIZE, B.COBBLE);
          for (let y = base + 1; y <= base + 7; y++) setIn(blocks, wx - cx * CHUNK_SIZE, y, wz - cz * CHUNK_SIZE, 0);
          setIn(blocks, wx - cx * CHUNK_SIZE, base, wz - cz * CHUNK_SIZE, rough(wx, base, wz));
        }
      }

      for (let dz = 0; dz < 5; dz++) {
        for (let dx = 0; dx < 5; dx++) {
          const wx = rx0 + dx;
          const wz = rz0 + dz;
          const lx = wx - cx * CHUNK_SIZE;
          const lz = wz - cz * CHUNK_SIZE;
          const edge = dx === 0 || dz === 0 || dx === 4 || dz === 4;
          if (well) {
            // 5x5 courtyard with a 3x3 well in the middle
            const ring = dx >= 1 && dx <= 3 && dz >= 1 && dz <= 3;
            const centre = dx === 2 && dz === 2;
            if (centre) {
              setIn(blocks, lx, base, lz, B.WATER);
              setIn(blocks, lx, base - 1, lz, B.WATER);
            } else if (ring) {
              setIn(blocks, lx, base + 1, lz, rough(wx, base + 1, wz));
              if ((dx === 1 || dx === 3) && (dz === 1 || dz === 3)) {
                for (let y = base + 2; y <= base + 3; y++) setIn(blocks, lx, y, lz, B.PLANKS);
              }
            }
            continue;
          }
          if (!edge) continue;
          const door = dz === 0 && dx === 2;
          for (let y = base + 1; y <= base + 4; y++) {
            if (door && y <= base + 2) continue;
            // the upper courses have crumbled away in places
            if (y >= base + 3 && hash3(wx, y, wz, seed + 9006) < 0.45) continue;
            setIn(blocks, lx, y, lz, rough(wx, y, wz));
          }
        }
      }
      if (!well) {
        const lx = sx - cx * CHUNK_SIZE;
        const lz = sz - cz * CHUNK_SIZE;
        setIn(blocks, lx, base + 1, lz, B.GOLD);
        setIn(blocks, lx - 1, base + 1, lz - 1, B.TORCH);
        setIn(blocks, lx + 1, base + 1, lz + 1, B.TORCH);
      }
    }
  }
}

export function columnTop(blocks: Uint8Array, lx: number, lz: number, skipLiquid = true): number {
  for (let y = Math.min(GEN_HEIGHT, Math.floor(blocks.length / (CHUNK_SIZE * CHUNK_SIZE))) - 1; y >= 0; y--) {
    const id = blocks[blockIndex(lx, y, lz)];
    if (id === 0) continue;
    if (skipLiquid && (id === B.WATER || id === B.LAVA)) continue;
    return y;
  }
  return 0;
}
