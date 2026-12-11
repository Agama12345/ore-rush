import * as THREE from "three";

/*
 * Minecraft-style mob models with authentic pixel textures:
 * - Cow: horns, nostrils muzzle, pink udders, spotted hide, ears
 * - Pig: 3D snout with nostrils, floppy ears, trotters
 * - Sheep: volumetric wool coat (detachable on shearing!)
 * - Chicken: red wattle, yellow beak, flapping wings, lays eggs
 * - Zombie: Steve shirt and pants, reaching arms, animated breathing
 * - Skeleton: bony skull, ribs, legs, holding a bow!
 * - Creeper: mottled camouflage green texture, 4 walking feet, swells up before exploding!
 * - Villager: long robe, big nose, unibrow, crossed arms (lives in villages)
 *
 * Every tile is painted on an 8x8 logical grid (the pixel art) but stored at 16x16, then a grain and
 * bevel pass breaks up the flat colour so the skins look fur, wool, cloth and skin instead of plastic.
 */

export const MOB = {
  PIG: 0,
  SHEEP: 1,
  COW: 2,
  ZOMBIE: 3,
  CHICKEN: 4,
  SKELETON: 5,
  CREEPER: 6,
  SPIDER: 7,
  VILLAGER: 8,
} as const;

export type MobModel = {
  root: THREE.Group;
  body: THREE.Group;
  head: THREE.Object3D;
  legs: THREE.Object3D[];
  arms: THREE.Object3D[];
  wings: THREE.Object3D[];
  woolMesh?: THREE.Mesh;
  /** hangs from the rump and swishes while the animal lives (pig, cow, sheep, chicken) */
  tail?: THREE.Object3D;
  material: THREE.MeshBasicMaterial;
  height: number;
  width: number;
  setSheared?: (sheared: boolean) => void;
};

/* ---------------- Atlas Generation ---------------- */
const LOGICAL = 8; // pixel art grid of a tile
const TILE = 16; // stored resolution of a tile
const PXS = TILE / LOGICAL;
const COLS = 8;
const SIZE = TILE * COLS;

const enum Tile {
  PigSkin,
  PigFace,
  PigSnout,
  PigHoof,
  CowHide,
  CowFace,
  CowMuzzle,
  CowHorn,
  CowUdder,
  CowHoof,
  Wool,
  SheepFace,
  SheepSkin,
  Feather,
  ChickenFace,
  Beak,
  Wattle,
  ChickenLeg,
  ZombieSkin,
  ZombieFace,
  ZombieHair,
  Shirt,
  Pants,
  Shoe,
  WoolFace,
  Bone,
  SkeletonFace,
  CreeperBody,
  CreeperFace,
  CreeperFoot,
  SpiderFur,
  SpiderFace,
  SpiderLeg,
  VillagerSkin,
  VillagerFace,
  VillagerNose,
  VillagerRobe,
  VillagerSash,
  Wood,
  Ear,
  Tuft,
  Rib,
}

type Rng = () => number;
const rng = (seed: number): Rng => {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
};

let atlasTexture: THREE.CanvasTexture | null = null;
let animalBaseTiles: Map<Tile, ImageData> | null = null;
let animalSeason = -1;

function paint(
  ctx: CanvasRenderingContext2D,
  tile: number,
  fn: (
    px: (x: number, y: number, c: string) => void,
    fill: (c: string[]) => void,
    r: Rng
  ) => void
) {
  const ox = (tile % COLS) * TILE;
  const oy = Math.floor(tile / COLS) * TILE;
  const r = rng(1000 + tile * 97);
  const px = (x: number, y: number, c: string) => {
    if (x < 0 || y < 0 || x >= LOGICAL || y >= LOGICAL) return;
    ctx.fillStyle = c;
    ctx.fillRect(ox + x * PXS, oy + y * PXS, PXS, PXS);
  };
  // the base colour is noisy at the full stored resolution, so fur and cloth get a fine grain
  const fill = (palette: string[]) => {
    for (let y = 0; y < TILE; y++) {
      for (let x = 0; x < TILE; x++) {
        ctx.fillStyle = palette[Math.floor(r() * palette.length)];
        ctx.fillRect(ox + x, oy + y, 1, 1);
      }
    }
  };
  fn(px, fill, r);
  grade(ctx, ox, oy, tile);
}

/** grain + a soft bevel: lighter top-left edge, darker bottom-right edge, so faces read as separate parts */
function grade(ctx: CanvasRenderingContext2D, ox: number, oy: number, tile: number) {
  const img = ctx.getImageData(ox, oy, TILE, TILE);
  const d = img.data;
  const g = rng(7000 + tile * 131);
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const i = (y * TILE + x) * 4;
      let k = 0.95 + g() * 0.1;
      if (y === 0 || x === 0) k *= 1.05;
      else if (y === TILE - 1 || x === TILE - 1) k *= 0.88;
      else if (y >= TILE - 3) k *= 0.96;
      d[i] = Math.min(255, d[i] * k);
      d[i + 1] = Math.min(255, d[i + 1] * k);
      d[i + 2] = Math.min(255, d[i + 2] * k);
    }
  }
  ctx.putImageData(img, ox, oy);
}

function eyes(
  px: (x: number, y: number, c: string) => void,
  y: number,
  white = "#ffffff",
  pupil = "#1d1d1d",
  inset = 1
) {
  px(inset, y, white);
  px(inset + 1, y, pupil);
  px(7 - inset - 1, y, pupil);
  px(7 - inset, y, white);
}

function buildAtlas(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d", { willReadFrequently: true })!;
  ctx.imageSmoothingEnabled = false;

  const pink = ["#efa2a6", "#f2abae", "#e8979c", "#f0a6aa"];
  paint(ctx, Tile.PigSkin, (px, fill, r) => {
    fill(pink);
    for (let i = 0; i < 5; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#dc8a90");
  });
  paint(ctx, Tile.PigFace, (px, fill) => {
    fill(pink);
    eyes(px, 3);
  });
  paint(ctx, Tile.PigSnout, (px, fill) => {
    fill(["#f5b5b8", "#f3b0b4"]);
    px(2, 3, "#9b4a52");
    px(2, 4, "#9b4a52");
    px(5, 3, "#9b4a52");
    px(5, 4, "#9b4a52");
  });
  paint(ctx, Tile.PigHoof, (_px, fill) => fill(["#c47a7f", "#b9727a"]));

  // Cow
  paint(ctx, Tile.CowHide, (px, fill, r) => {
    fill(["#4a3121", "#523726", "#432c1d"]);
    for (let i = 0; i < 3; i++) {
      const x = Math.floor(r() * 6);
      const y = Math.floor(r() * 6);
      for (let dy = 0; dy < 2 + Math.floor(r() * 2); dy++) {
        for (let dx = 0; dx < 2 + Math.floor(r() * 2); dx++) {
          px(x + dx, y + dy, r() > 0.2 ? "#ece6dc" : "#d8d0c4");
        }
      }
    }
  });
  paint(ctx, Tile.CowFace, (px, fill) => {
    fill(["#4a3121", "#523726"]);
    for (let y = 0; y < 3; y++) {
      for (let x = 2; x < 6; x++) px(x, y, "#ece6dc");
    }
    eyes(px, 3, "#ffffff", "#141414", 0);
  });
  paint(ctx, Tile.CowMuzzle, (px, fill) => {
    fill(["#cfc2b0", "#c6b8a4"]);
    px(1, 3, "#2b2016");
    px(6, 3, "#2b2016");
  });
  paint(ctx, Tile.CowHorn, (_px, fill) => fill(["#e9e2cf", "#d9d0b8"]));
  paint(ctx, Tile.CowUdder, (_px, fill) => fill(["#e9a7ae", "#e39aa2"]));
  paint(ctx, Tile.CowHoof, (_px, fill) => fill(["#2c2018", "#261b14"]));

  // Sheep
  paint(ctx, Tile.Wool, (px, fill, r) => {
    fill(["#f4f1e8", "#ebe7dc", "#fbf9f2"]);
    for (let i = 0; i < 8; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#d9d4c6");
  });
  paint(ctx, Tile.SheepFace, (px, fill) => {
    fill(["#e3cdb4", "#dcc4a9"]);
    eyes(px, 3, "#ffffff", "#2b2b2b");
    px(3, 5, "#c79c94");
    px(4, 5, "#c79c94");
  });
  paint(ctx, Tile.WoolFace, (px, fill) => {
    fill(["#f4f1e8", "#ebe7dc"]);
    for (let y = 2; y < 7; y++) {
      for (let x = 1; x < 7; x++) px(x, y, "#e3cdb4");
    }
    eyes(px, 3, "#ffffff", "#2b2b2b");
    px(3, 5, "#c79c94");
    px(4, 5, "#c79c94");
  });
  paint(ctx, Tile.SheepSkin, (_px, fill) => fill(["#e3cdb4", "#d8c0a5"]));

  // Chicken
  paint(ctx, Tile.Feather, (px, fill, r) => {
    fill(["#fbfbf8", "#f1f0ea", "#ffffff"]);
    for (let i = 0; i < 6; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#dcdad2");
  });
  paint(ctx, Tile.ChickenFace, (px, fill) => {
    fill(["#fbfbf8", "#f1f0ea"]);
    px(1, 2, "#111111");
    px(6, 2, "#111111");
  });
  paint(ctx, Tile.Beak, (_px, fill) => fill(["#f2b233", "#e7a326"]));
  paint(ctx, Tile.Wattle, (_px, fill) => fill(["#d8302b", "#c72824"]));
  paint(ctx, Tile.ChickenLeg, (_px, fill) => fill(["#e8a12f", "#d99127"]));

  // Zombie
  paint(ctx, Tile.ZombieSkin, (px, fill, r) => {
    fill(["#5c9b63", "#548f5a", "#62a369"]);
    for (let i = 0; i < 5; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#477a4c");
  });
  paint(ctx, Tile.ZombieFace, (px, fill) => {
    fill(["#5c9b63", "#548f5a"]);
    for (let x = 0; x < 8; x++) px(x, 0, "#2f5e34");
    px(1, 3, "#1f1f1f");
    px(2, 3, "#1f1f1f");
    px(5, 3, "#1f1f1f");
    px(6, 3, "#1f1f1f");
    px(3, 5, "#3d6b42");
    px(4, 5, "#3d6b42");
    for (let x = 2; x < 6; x++) px(x, 6, "#2f5233");
  });
  paint(ctx, Tile.ZombieHair, (px, fill, r) => {
    fill(["#2f5e34", "#2a5530"]);
    for (let i = 0; i < 6; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#3c6d42");
  });
  paint(ctx, Tile.Shirt, (px, fill, r) => {
    fill(["#2aa8a8", "#279c9c", "#30b2b2"]);
    for (let i = 0; i < 5; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#1f8585");
  });
  paint(ctx, Tile.Pants, (px, fill, r) => {
    fill(["#3a3fa0", "#353a92", "#4046ad"]);
    for (let i = 0; i < 4; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#2b2f78");
  });
  paint(ctx, Tile.Shoe, (_px, fill) => fill(["#4a4a4a", "#3e3e3e"]));

  // Skeleton
  paint(ctx, Tile.Bone, (px, fill, r) => {
    fill(["#dcdcd4", "#cecec6", "#e8e8e0"]);
    for (let i = 0; i < 4; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#b8b8b0");
  });
  paint(ctx, Tile.SkeletonFace, (px, fill) => {
    fill(["#dcdcd4", "#cecec6"]);
    px(1, 2, "#181818");
    px(2, 2, "#181818");
    px(5, 2, "#181818");
    px(6, 2, "#181818");
    px(3, 4, "#2a2a2a");
    px(4, 4, "#2a2a2a");
    for (let x = 1; x < 7; x++) px(x, 6, "#222222");
    px(2, 5, "#222222");
    px(5, 5, "#222222");
  });

  // Creeper
  paint(ctx, Tile.CreeperBody, (px, fill, r) => {
    fill(["#48a044", "#52b84e", "#3a8436", "#64c860"]);
    for (let i = 0; i < 8; i++) {
      px(Math.floor(r() * 8), Math.floor(r() * 8), r() > 0.5 ? "#2a6226" : "#7adc74");
    }
  });
  paint(ctx, Tile.CreeperFace, (px, fill) => {
    fill(["#48a044", "#52b84e", "#3a8436"]);
    // Iconic Creeper Face Pattern
    px(1, 1, "#181818"); px(2, 1, "#181818");
    px(1, 2, "#181818"); px(2, 2, "#181818");
    px(5, 1, "#181818"); px(6, 1, "#181818");
    px(5, 2, "#181818"); px(6, 2, "#181818");
    px(3, 3, "#181818"); px(4, 3, "#181818");
    px(2, 4, "#181818"); px(3, 4, "#181818"); px(4, 4, "#181818"); px(5, 4, "#181818");
    px(2, 5, "#181818"); px(2, 6, "#181818");
    px(5, 5, "#181818"); px(5, 6, "#181818");
    px(3, 5, "#181818"); px(4, 5, "#181818");
  });
  paint(ctx, Tile.CreeperFoot, (_px, fill) => fill(["#3a8436", "#2f6c2c"]));

  // Spider
  paint(ctx, Tile.SpiderFur, (px, fill, r) => {
    fill(["#3b312b", "#2f2723", "#463a33"]);
    for (let i = 0; i < 5; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#1d1815");
  });
  paint(ctx, Tile.SpiderFace, (px, fill) => {
    fill(["#3b312b", "#332a25"]);
    [1, 2, 5, 6].forEach((x) => px(x, 2, "#c4262e"));
    px(3, 2, "#7a1418");
    px(4, 2, "#7a1418");
    px(3, 5, "#1d1815");
    px(4, 5, "#1d1815");
  });
  paint(ctx, Tile.SpiderLeg, (px, fill, r) => {
    fill(["#2a221e", "#352c27"]);
    for (let i = 0; i < 3; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#4a3d35");
  });

  // Villager
  paint(ctx, Tile.VillagerSkin, (_px, fill) => fill(["#c8987a", "#c08f71", "#cfa085"]));
  paint(ctx, Tile.VillagerFace, (px, fill) => {
    fill(["#c8987a", "#c08f71", "#cfa085"]);
    for (let x = 1; x < 7; x++) px(x, 2, "#3b2a1d"); // one long eyebrow
    px(1, 3, "#ffffff");
    px(2, 3, "#2f7d3a");
    px(5, 3, "#2f7d3a");
    px(6, 3, "#ffffff");
    px(3, 6, "#a8745a");
    px(4, 6, "#a8745a");
  });
  paint(ctx, Tile.VillagerNose, (_px, fill) => fill(["#b9825f", "#b07a59", "#c28a68"]));
  paint(ctx, Tile.VillagerRobe, (px, fill, r) => {
    fill(["#6f4d31", "#684829", "#76532f"]);
    for (let y = 0; y < 8; y++) px(3, y, "#8a6540");
    for (let y = 0; y < 8; y++) px(4, y, "#8a6540");
    for (let i = 0; i < 4; i++) px(Math.floor(r() * 8), Math.floor(r() * 8), "#543820");
  });
  paint(ctx, Tile.VillagerSash, (px, fill) => {
    fill(["#6f4d31", "#684829"]);
    for (let x = 0; x < 8; x++) {
      px(x, 3, "#3f5f2a");
      px(x, 4, "#4a6f32");
    }
  });

  // props and small details
  paint(ctx, Tile.Wood, (_px, fill) => fill(["#7a5232", "#6d482b", "#86593a"]));
  paint(ctx, Tile.Ear, (px, fill) => {
    fill(["#d9a1a5", "#cf969b"]);
    px(3, 3, "#b27a80");
    px(4, 3, "#b27a80");
  });
  paint(ctx, Tile.Tuft, (_px, fill) => fill(["#2b2016", "#241a11", "#33261a"]));
  paint(ctx, Tile.Rib, (px, fill) => {
    fill(["#c4c4bc", "#b6b6ae"]);
    for (let x = 0; x < 8; x++) px(x, 3, "#7e7e78");
  });

  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function atlas(): THREE.CanvasTexture {
  if (!atlasTexture) atlasTexture = buildAtlas();
  return atlasTexture;
}

export function setAnimalSeason(season: number): boolean {
  const texture = atlas();
  if (animalSeason === season) return false;
  const canvas = texture.image as HTMLCanvasElement;
  const ctx = canvas.getContext("2d")!;
  const tiles = [Tile.PigSkin, Tile.CowHide, Tile.Wool, Tile.Feather, Tile.SheepSkin];
  if (!animalBaseTiles) {
    animalBaseTiles = new Map(
      tiles.map((tile) => [tile, ctx.getImageData((tile % COLS) * TILE, Math.floor(tile / COLS) * TILE, TILE, TILE)]),
    );
  }

  const tints: [number, number, number][] = [
    [1.08, 1.12, 0.98],
    [1, 1, 1],
    [1.18, 0.9, 0.72],
    [0.88, 0.98, 1.12],
  ];
  const tint = tints[((season % tints.length) + tints.length) % tints.length];
  for (const tile of tiles) {
    const base = animalBaseTiles.get(tile)!;
    const image = new ImageData(new Uint8ClampedArray(base.data), base.width, base.height);
    for (let i = 0; i < image.data.length; i += 4) {
      image.data[i] = Math.min(255, image.data[i] * tint[0]);
      image.data[i + 1] = Math.min(255, image.data[i + 1] * tint[1]);
      image.data[i + 2] = Math.min(255, image.data[i + 2] * tint[2]);
    }
    ctx.putImageData(image, (tile % COLS) * TILE, Math.floor(tile / COLS) * TILE);
  }
  texture.needsUpdate = true;
  animalSeason = season;
  return true;
}

type Faces = { all: Tile; front?: Tile; back?: Tile; top?: Tile; bottom?: Tile; side?: Tile };
const SHADE = [0.86, 0.78, 1.0, 0.6, 0.94, 0.72]; // +x -x +y -y +z -z

function tileRect(tile: Tile): [number, number, number, number] {
  const col = tile % COLS;
  const row = Math.floor(tile / COLS);
  const e = 0.002;
  return [col / COLS + e, 1 - (row + 1) / COLS + e, (col + 1) / COLS - e, 1 - row / COLS - e];
}

function box(w: number, h: number, d: number, faces: Faces, material: THREE.Material): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(w, h, d);
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  const order: Tile[] = [
    faces.side ?? faces.all,
    faces.side ?? faces.all,
    faces.top ?? faces.all,
    faces.bottom ?? faces.all,
    faces.front ?? faces.all,
    faces.back ?? faces.all,
  ];
  const colors: number[] = [];
  order.forEach((tile, f) => {
    const [u0, v0, u1, v1] = tileRect(tile);
    uv.setXY(f * 4, u0, v1);
    uv.setXY(f * 4 + 1, u1, v1);
    uv.setXY(f * 4 + 2, u0, v0);
    uv.setXY(f * 4 + 3, u1, v0);
    for (let i = 0; i < 4; i++) colors.push(SHADE[f], SHADE[f], SHADE[f]);
  });
  uv.needsUpdate = true;
  geometry.setAttribute("color", new THREE.Float32BufferAttribute(colors, 3));
  return new THREE.Mesh(geometry, material);
}

function limb(
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  faces: Faces,
  material: THREE.Material
): THREE.Group {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const mesh = box(w, h, d, faces, material);
  mesh.position.y = -h / 2;
  pivot.add(mesh);
  return pivot;
}

/** small decorative box added on a parent (details that make the blocky silhouette less plain) */
function bit(parent: THREE.Object3D, w: number, h: number, d: number, tile: Tile, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, material?: THREE.Material): THREE.Mesh {
  const mesh = box(w, h, d, { all: tile }, material ?? (parent as THREE.Object3D & { __m?: THREE.Material }).__m!);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  parent.add(mesh);
  return mesh;
}

/* =====================================================================
 *  Mob Model Builder
 * ===================================================================== */
export function createMobModel(kind: number): MobModel {
  const material = new THREE.MeshBasicMaterial({ map: atlas(), vertexColors: true });
  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const legs: THREE.Object3D[] = [];
  const arms: THREE.Object3D[] = [];
  const wings: THREE.Object3D[] = [];
  let woolMesh: THREE.Mesh | undefined;
  let tail: THREE.Object3D | undefined;
  let head: THREE.Object3D;
  let height = 1.0;
  let width = 0.9;
  let setSheared: ((s: boolean) => void) | undefined;
  const add = (parent: THREE.Object3D, w: number, h: number, d: number, tile: Tile, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
    bit(parent, w, h, d, tile, x, y, z, rx, ry, rz, material);

  if (kind === MOB.PIG) {
    const torso = box(0.62, 0.5, 1.0, { all: Tile.PigSkin }, material);
    torso.position.set(0, 0.62, 0);
    body.add(torso);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.72, 0.5);
    const skull = box(0.5, 0.5, 0.5, { all: Tile.PigSkin, front: Tile.PigFace }, material);
    skull.position.set(0, 0.05, 0.22);
    const snout = box(0.26, 0.18, 0.08, { all: Tile.PigSnout }, material);
    snout.position.set(0, -0.02, 0.5);
    const earL = box(0.12, 0.12, 0.04, { all: Tile.PigSkin }, material);
    earL.position.set(-0.2, 0.33, 0.12);
    earL.rotation.z = 0.3;
    const earR = earL.clone();
    earR.position.x = 0.2;
    earR.rotation.z = -0.3;
    headPivot.add(skull, snout, earL, earR);
    body.add(headPivot);
    head = headPivot;

    [
      [-0.18, 0.36],
      [0.18, 0.36],
      [-0.18, -0.36],
      [0.18, -0.36],
    ].forEach(([x, z]) => {
      const leg = limb(x, 0.38, z, 0.22, 0.38, 0.22, { all: Tile.PigSkin, bottom: Tile.PigHoof }, material);
      body.add(leg);
      legs.push(leg);
    });
    tail = limb(0, 0.8, -0.5, 0.06, 0.14, 0.06, { all: Tile.PigHoof }, material);
    tail.rotation.x = 0.7;
    body.add(tail);
    // details: shoulders, belly, curled tail tip, jowls, nostrils, tusks, hoof caps
    add(body, 0.68, 0.34, 0.4, Tile.PigSkin, 0, 0.7, 0.3);
    add(body, 0.5, 0.1, 0.8, Tile.PigSnout, 0, 0.36, 0);
    add(tail, 0.05, 0.05, 0.1, Tile.PigHoof, 0, -0.14, -0.04, 0.6);
    add(headPivot, 0.4, 0.14, 0.3, Tile.PigSkin, 0, -0.18, 0.28);
    add(headPivot, 0.05, 0.06, 0.04, Tile.PigHoof, -0.07, -0.02, 0.55);
    add(headPivot, 0.05, 0.06, 0.04, Tile.PigHoof, 0.07, -0.02, 0.55);
    add(headPivot, 0.04, 0.1, 0.04, Tile.Bone, -0.11, -0.12, 0.5);
    add(headPivot, 0.04, 0.1, 0.04, Tile.Bone, 0.11, -0.12, 0.5);
    legs.forEach((leg) => add(leg, 0.25, 0.08, 0.25, Tile.PigHoof, 0, -0.35, 0));
    height = 0.95;
    width = 0.8;
  } else if (kind === MOB.COW) {
    const torso = box(0.78, 0.66, 1.12, { all: Tile.CowHide }, material);
    torso.position.set(0, 1.0, 0);
    const udder = box(0.28, 0.12, 0.3, { all: Tile.CowUdder }, material);
    udder.position.set(0, 0.62, -0.2);
    body.add(torso, udder);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.12, 0.56);
    const skull = box(0.52, 0.5, 0.38, { all: Tile.CowHide, front: Tile.CowFace }, material);
    skull.position.set(0, 0.05, 0.16);
    const muzzle = box(0.34, 0.2, 0.08, { all: Tile.CowMuzzle }, material);
    muzzle.position.set(0, -0.1, 0.38);
    const hornL = box(0.08, 0.16, 0.08, { all: Tile.CowHorn }, material);
    hornL.position.set(-0.28, 0.3, 0.12);
    const hornR = hornL.clone();
    hornR.position.x = 0.28;
    headPivot.add(skull, muzzle, hornL, hornR);
    body.add(headPivot);
    head = headPivot;

    [
      [-0.24, 0.4],
      [0.24, 0.4],
      [-0.24, -0.4],
      [0.24, -0.4],
    ].forEach(([x, z]) => {
      const leg = limb(x, 0.68, z, 0.24, 0.68, 0.24, { all: Tile.CowHide, bottom: Tile.CowHoof }, material);
      body.add(leg);
      legs.push(leg);
    });
    for (const side of [-1, 1]) {
      const ear = box(0.16, 0.06, 0.1, { all: Tile.CowHide }, material);
      ear.position.set(side * 0.36, 0.2, 0.1);
      ear.rotation.z = side * -0.25;
      headPivot.add(ear);
    }
    tail = limb(0, 1.3, -0.58, 0.06, 0.6, 0.06, { all: Tile.CowHide }, material);
    const tuft = box(0.11, 0.16, 0.11, { all: Tile.Tuft }, material);
    tuft.position.y = -0.64;
    tail.add(tuft);
    body.add(tail);
    // details: shoulder hump, neck, curved horn tips, teats, knees, hoof caps, white belly
    add(body, 0.74, 0.3, 0.4, Tile.CowHide, 0, 1.28, 0.34);
    add(headPivot, 0.4, 0.34, 0.3, Tile.CowHide, 0, -0.06, -0.12);
    add(headPivot, 0.06, 0.12, 0.06, Tile.CowHorn, -0.32, 0.4, 0.12, 0, 0, 0.5);
    add(headPivot, 0.06, 0.12, 0.06, Tile.CowHorn, 0.32, 0.4, 0.12, 0, 0, -0.5);
    add(body, 0.05, 0.08, 0.05, Tile.CowUdder, -0.08, 0.56, -0.12);
    add(body, 0.05, 0.08, 0.05, Tile.CowUdder, 0.08, 0.56, -0.12);
    add(body, 0.05, 0.08, 0.05, Tile.CowUdder, -0.08, 0.56, -0.3);
    add(body, 0.05, 0.08, 0.05, Tile.CowUdder, 0.08, 0.56, -0.3);
    add(body, 0.6, 0.12, 0.9, Tile.Wool, 0, 0.7, 0);
    legs.forEach((leg) => {
      add(leg, 0.27, 0.1, 0.27, Tile.CowHoof, 0, -0.62, 0);
    });
    height = 1.45;
    width = 0.95;
  } else if (kind === MOB.SHEEP) {
    const torsoSkin = box(0.66, 0.58, 0.96, { all: Tile.SheepSkin }, material);
    torsoSkin.position.set(0, 0.9, 0);
    body.add(torsoSkin);

    const wool = box(0.78, 0.72, 1.08, { all: Tile.Wool }, material);
    wool.position.set(0, 0.9, 0);
    body.add(wool);
    woolMesh = wool;

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.06, 0.5);
    const skull = box(0.42, 0.42, 0.46, { all: Tile.Wool, front: Tile.WoolFace }, material);
    skull.position.set(0, 0.04, 0.2);
    headPivot.add(skull);
    body.add(headPivot);
    head = headPivot;

    setSheared = (sheared: boolean) => {
      if (woolMesh) woolMesh.visible = !sheared;
    };

    [
      [-0.2, 0.34],
      [0.2, 0.34],
      [-0.2, -0.34],
      [0.2, -0.34],
    ].forEach(([x, z]) => {
      const leg = limb(x, 0.6, z, 0.2, 0.6, 0.2, { all: Tile.SheepSkin, top: Tile.Wool }, material);
      body.add(leg);
      legs.push(leg);
    });
    for (const side of [-1, 1]) {
      const ear = box(0.12, 0.06, 0.16, { all: Tile.SheepSkin }, material);
      ear.position.set(side * 0.27, 0.14, 0.1);
      ear.rotation.z = side * -0.3;
      headPivot.add(ear);
    }
    tail = limb(0, 1.12, -0.56, 0.16, 0.18, 0.12, { all: Tile.Wool }, material);
    body.add(tail);
    // details: fluffy head tuft, wool socks, belly fleece layer, dark hooves
    add(headPivot, 0.34, 0.16, 0.3, Tile.Wool, 0, 0.3, 0.08);
    add(headPivot, 0.3, 0.1, 0.16, Tile.SheepSkin, 0, -0.14, 0.38);
    legs.forEach((leg) => {
      add(leg, 0.25, 0.18, 0.25, Tile.Wool, 0, -0.1, 0);
      add(leg, 0.22, 0.08, 0.22, Tile.PigHoof, 0, -0.56, 0);
    });
    add(body, 0.8, 0.3, 0.5, Tile.Wool, 0, 1.2, -0.2);
    height = 1.3;
    width = 0.9;
  } else if (kind === MOB.CHICKEN) {
    const torso = box(0.36, 0.34, 0.46, { all: Tile.Feather }, material);
    torso.position.set(0, 0.42, 0);
    body.add(torso);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.55, 0.2);
    const skull = box(0.24, 0.3, 0.18, { all: Tile.Feather, front: Tile.ChickenFace }, material);
    skull.position.set(0, 0.15, 0.04);
    const beak = box(0.2, 0.08, 0.1, { all: Tile.Beak }, material);
    beak.position.set(0, 0.17, 0.18);
    const wattle = box(0.1, 0.1, 0.06, { all: Tile.Wattle }, material);
    wattle.position.set(0, 0.06, 0.16);
    headPivot.add(skull, beak, wattle);
    body.add(headPivot);
    head = headPivot;

    [-0.19, 0.19].forEach((x) => {
      const wing = new THREE.Group();
      wing.position.set(x, 0.56, 0);
      const mesh = box(0.04, 0.24, 0.36, { all: Tile.Feather }, material);
      mesh.position.y = -0.1;
      wing.add(mesh);
      body.add(wing);
      wings.push(wing);
    });

    [-0.08, 0.08].forEach((x) => {
      const leg = limb(x, 0.26, 0.02, 0.06, 0.26, 0.06, { all: Tile.ChickenLeg }, material);
      body.add(leg);
      legs.push(leg);
    });
    const comb = box(0.05, 0.07, 0.1, { all: Tile.Wattle }, material);
    comb.position.set(0, 0.33, 0.05);
    headPivot.add(comb);
    tail = limb(0, 0.56, -0.24, 0.12, 0.18, 0.05, { all: Tile.Feather }, material);
    tail.rotation.x = 0.5;
    body.add(tail);
    // details: tail fan, neck feathers, wing tips, toes, drumstick thighs
    add(tail, 0.1, 0.2, 0.04, Tile.Feather, -0.07, -0.02, 0, 0, 0, 0.3);
    add(tail, 0.1, 0.2, 0.04, Tile.Feather, 0.07, -0.02, 0, 0, 0, -0.3);
    add(headPivot, 0.28, 0.1, 0.22, Tile.Feather, 0, -0.02, -0.02);
    wings.forEach((w) => add(w, 0.04, 0.1, 0.3, Tile.Bone, 0, -0.2, 0));
    legs.forEach((leg) => {
      add(leg, 0.14, 0.03, 0.14, Tile.ChickenLeg, 0, -0.24, 0.05);
      add(leg, 0.1, 0.12, 0.1, Tile.Feather, 0, -0.04, 0);
    });
    height = 0.75;
    width = 0.5;
  } else if (kind === MOB.SKELETON) {
    // Skeleton
    const torso = box(0.48, 0.68, 0.24, { all: Tile.Bone }, material);
    torso.position.set(0, 1.08, 0);
    body.add(torso);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.44, 0);
    const skull = box(0.48, 0.48, 0.48, { all: Tile.Bone, front: Tile.SkeletonFace }, material);
    skull.position.y = 0.24;
    headPivot.add(skull);
    body.add(headPivot);
    head = headPivot;

    for (const ribY of [1.3, 1.16, 1.02]) {
      const rib = box(0.52, 0.06, 0.28, { all: Tile.Rib }, material);
      rib.position.set(0, ribY, 0);
      body.add(rib);
    }
    const spine = box(0.1, 0.68, 0.06, { all: Tile.Bone }, material);
    spine.position.set(0, 1.08, -0.14);
    body.add(spine);

    [-0.34, 0.34].forEach((x) => {
      const arm = limb(x, 1.38, 0, 0.16, 0.68, 0.16, { all: Tile.Bone }, material);
      arm.rotation.x = -Math.PI / 2 + 0.1;
      body.add(arm);
      arms.push(arm);
      if (x > 0) {
        // the bow it is holding: a wooden stave and a taut string, upright in the hand
        const bow = box(0.04, 0.06, 0.74, { all: Tile.Wood }, material);
        bow.position.set(0, -0.7, 0);
        const bowString = box(0.015, 0.02, 0.64, { all: Tile.Bone }, material);
        bowString.position.set(0, -0.64, 0);
        arm.add(bow, bowString);
      }
    });

    [-0.12, 0.12].forEach((x) => {
      const leg = limb(x, 0.72, 0, 0.16, 0.72, 0.16, { all: Tile.Bone }, material);
      body.add(leg);
      legs.push(leg);
    });
    // details: pelvis, shoulder blades, jaw, brow ridge, knee/elbow joints, foot bones
    add(body, 0.4, 0.14, 0.22, Tile.Bone, 0, 0.74, 0);
    add(body, 0.62, 0.1, 0.26, Tile.Bone, 0, 1.4, 0);
    add(headPivot, 0.4, 0.08, 0.4, Tile.Bone, 0, 0.04, 0.02);
    add(headPivot, 0.5, 0.06, 0.1, Tile.Rib, 0, 0.36, 0.26);
    arms.forEach((arm) => add(arm, 0.2, 0.1, 0.2, Tile.Bone, 0, -0.34, 0));
    legs.forEach((leg) => {
      add(leg, 0.2, 0.1, 0.2, Tile.Bone, 0, -0.36, 0);
      add(leg, 0.2, 0.06, 0.3, Tile.Bone, 0, -0.69, 0.06);
    });
    height = 1.95;
    width = 0.6;
  } else if (kind === MOB.SPIDER) {
    const abdomen = box(0.7, 0.5, 0.85, { all: Tile.SpiderFur }, material);
    abdomen.position.set(0, 0.55, -0.45);
    const thorax = box(0.5, 0.4, 0.5, { all: Tile.SpiderFur }, material);
    thorax.position.set(0, 0.5, 0.05);
    body.add(abdomen, thorax);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 0.5, 0.32);
    const skull = box(0.42, 0.38, 0.4, { all: Tile.SpiderFur, front: Tile.SpiderFace }, material);
    skull.position.set(0, 0, 0.2);
    headPivot.add(skull);
    body.add(headPivot);
    head = headPivot;

    // 8 splayed legs: 4 per side
    [-1, 1].forEach((side) => {
      [0.22, 0.04, -0.14, -0.32].forEach((z, i) => {
        const leg = limb(side * 0.24, 0.52, z, 0.1, 0.7, 0.1, { all: Tile.SpiderLeg }, material);
        leg.rotation.z = side * (1.05 + i * 0.05);
        leg.rotation.y = side * (0.35 - i * 0.2);
        body.add(leg);
        legs.push(leg);
      });
    });
    // details: fangs, eye bulges, hairy back ridge, knee joints, pedipalps
    add(headPivot, 0.07, 0.16, 0.06, Tile.Bone, -0.1, -0.2, 0.4);
    add(headPivot, 0.07, 0.16, 0.06, Tile.Bone, 0.1, -0.2, 0.4);
    add(headPivot, 0.09, 0.09, 0.05, Tile.SpiderFace, -0.12, 0.1, 0.42);
    add(headPivot, 0.09, 0.09, 0.05, Tile.SpiderFace, 0.12, 0.1, 0.42);
    add(headPivot, 0.08, 0.08, 0.2, Tile.SpiderLeg, -0.22, -0.12, 0.42);
    add(headPivot, 0.08, 0.08, 0.2, Tile.SpiderLeg, 0.22, -0.12, 0.42);
    add(body, 0.5, 0.12, 0.7, Tile.SpiderFur, 0, 0.84, -0.45);
    add(body, 0.3, 0.1, 0.2, Tile.SpiderFace, 0, 0.5, -0.9);
    legs.forEach((leg) => add(leg, 0.14, 0.14, 0.14, Tile.SpiderFur, 0, -0.36, 0));
    height = 0.9;
    width = 1.1;
  } else if (kind === MOB.CREEPER) {
    // Creeper
    const torso = box(0.5, 0.72, 0.26, { all: Tile.CreeperBody }, material);
    torso.position.set(0, 0.82, 0);
    body.add(torso);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.18, 0);
    const skull = box(0.5, 0.5, 0.5, { all: Tile.CreeperBody, front: Tile.CreeperFace }, material);
    skull.position.y = 0.25;
    headPivot.add(skull);
    body.add(headPivot);
    head = headPivot;

    // 4 Creeper feet
    [
      [-0.18, 0.18],
      [0.18, 0.18],
      [-0.18, -0.18],
      [0.18, -0.18],
    ].forEach(([x, z]) => {
      const foot = limb(x, 0.36, z, 0.22, 0.36, 0.22, { all: Tile.CreeperBody, bottom: Tile.CreeperFoot }, material);
      body.add(foot);
      legs.push(foot);
    });
    // details: leafy mottling bands, mossy back, thicker neck, claw tips
    add(body, 0.54, 0.1, 0.3, Tile.CreeperFoot, 0, 0.62, 0);
    add(body, 0.54, 0.08, 0.3, Tile.CreeperFoot, 0, 1.0, 0);
    add(body, 0.3, 0.14, 0.28, Tile.CreeperBody, 0, 1.2, 0);
    add(headPivot, 0.54, 0.08, 0.54, Tile.CreeperFoot, 0, 0.02, 0);
    add(headPivot, 0.3, 0.1, 0.3, Tile.CreeperFoot, 0, 0.52, 0);
    legs.forEach((leg) => add(leg, 0.25, 0.06, 0.25, Tile.CreeperFoot, 0, -0.33, 0));
    height = 1.7;
    width = 0.6;
  } else if (kind === MOB.VILLAGER) {
    const torso = box(0.52, 0.8, 0.32, { all: Tile.VillagerRobe, front: Tile.VillagerSash }, material);
    torso.position.set(0, 1.05, 0);
    const skirt = box(0.58, 0.52, 0.38, { all: Tile.VillagerRobe }, material);
    skirt.position.set(0, 0.62, 0);
    body.add(torso, skirt);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.45, 0);
    const skull = box(0.5, 0.58, 0.5, { all: Tile.VillagerSkin, front: Tile.VillagerFace }, material);
    skull.position.y = 0.29;
    const nose = box(0.12, 0.22, 0.14, { all: Tile.VillagerNose }, material);
    nose.position.set(0, 0.2, 0.31);
    headPivot.add(skull, nose);
    body.add(headPivot);
    head = headPivot;

    // crossed arms in front of the chest
    const folded = box(0.68, 0.24, 0.24, { all: Tile.VillagerRobe }, material);
    folded.position.set(0, 1.02, 0.22);
    folded.rotation.x = -0.3;
    const hands = box(0.28, 0.14, 0.12, { all: Tile.VillagerSkin }, material);
    hands.position.set(0, 1.0, 0.36);
    body.add(folded, hands);

    [-0.14, 0.14].forEach((x) => {
      const leg = limb(x, 0.4, 0, 0.22, 0.4, 0.24, { all: Tile.VillagerRobe, bottom: Tile.Shoe }, material);
      body.add(leg);
      legs.push(leg);
    });
    // details: unibrow, hood-like shoulders, rope belt, sleeves, shoes
    add(headPivot, 0.46, 0.08, 0.08, Tile.ZombieHair, 0, 0.42, 0.28);
    add(body, 0.64, 0.12, 0.4, Tile.VillagerRobe, 0, 1.4, 0);
    add(body, 0.56, 0.08, 0.36, Tile.Wood, 0, 0.84, 0);
    add(body, 0.18, 0.22, 0.14, Tile.VillagerRobe, -0.36, 1.0, 0.2, -0.3);
    add(body, 0.18, 0.22, 0.14, Tile.VillagerRobe, 0.36, 1.0, 0.2, -0.3);
    legs.forEach((leg) => add(leg, 0.26, 0.1, 0.3, Tile.Shoe, 0, -0.36, 0.03));
    height = 1.95;
    width = 0.6;
  } else {
    // Zombie
    const torso = box(0.5, 0.72, 0.26, { all: Tile.Shirt }, material);
    torso.position.set(0, 1.08, 0);
    body.add(torso);

    const headPivot = new THREE.Group();
    headPivot.position.set(0, 1.44, 0);
    const skull = box(0.5, 0.5, 0.5, { all: Tile.ZombieSkin, front: Tile.ZombieFace, top: Tile.ZombieHair }, material);
    skull.position.y = 0.25;
    headPivot.add(skull);
    body.add(headPivot);
    head = headPivot;

    [-0.37, 0.37].forEach((x) => {
      const arm = limb(x, 1.38, 0, 0.24, 0.72, 0.24, { all: Tile.ZombieSkin, top: Tile.Shirt }, material);
      arm.rotation.x = -Math.PI / 2;
      body.add(arm);
      arms.push(arm);
    });

    [-0.125, 0.125].forEach((x) => {
      const leg = limb(x, 0.72, 0, 0.25, 0.72, 0.25, { all: Tile.Pants, bottom: Tile.Shoe }, material);
      body.add(leg);
      legs.push(leg);
    });
    // details: torn shirt hem, ragged sleeves, jaw, brow, hair clumps, shoes, hands
    add(body, 0.54, 0.12, 0.3, Tile.Shirt, 0, 0.7, 0);
    add(body, 0.12, 0.18, 0.3, Tile.Shirt, -0.16, 0.6, 0);
    add(body, 0.1, 0.14, 0.3, Tile.Shirt, 0.17, 0.62, 0);
    add(headPivot, 0.42, 0.08, 0.42, Tile.ZombieSkin, 0, 0.04, 0.04);
    add(headPivot, 0.5, 0.06, 0.1, Tile.ZombieHair, 0, 0.44, 0.24);
    add(headPivot, 0.14, 0.12, 0.14, Tile.ZombieHair, 0.18, 0.54, -0.1);
    arms.forEach((arm) => {
      add(arm, 0.28, 0.2, 0.28, Tile.Shirt, 0, -0.08, 0);
      add(arm, 0.2, 0.1, 0.22, Tile.ZombieSkin, 0, -0.7, 0);
    });
    legs.forEach((leg) => add(leg, 0.28, 0.1, 0.32, Tile.Shoe, 0, -0.68, 0.04));
    height = 1.95;
    width = 0.6;
  }

  return { root, body, head, legs, arms, wings, woolMesh, tail, material, height, width, setSheared };
}
