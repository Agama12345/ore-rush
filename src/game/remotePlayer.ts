import * as THREE from "three";
import { I } from "./items";
import { defaultSkin, skinToCanvas } from "./skin";

/* A player model with a Minecraft style 64×64 skin and a visible chestplate, used for other players online.
   It faces -Z (like the camera); limbs are pivot groups so they can swing. */

const PX = 0.05625; // 32 skin pixels = 1.8 blocks

export type RemoteRig = {
  group: THREE.Group;
  head: THREE.Object3D;
  /** right arm, left arm, right leg, left leg */
  limbs: THREE.Object3D[];
  setArmor(id: number): void;
  dispose(): void;
};

export const ARMOR_COLOR: Record<number, number> = {
  [I.LEATHER_COAT]: 0x8b5a2b,
  [I.GOLD_CHESTPLATE]: 0xf2c53d,
  [I.IRON_CHESTPLATE]: 0xd6d9dc,
  [I.DIAMOND_CHESTPLATE]: 0x4fe3d4,
};

/** BoxGeometry whose UVs follow the Minecraft skin layout (u,v = top left of the part's unfolded cross) */
function skinBox(w: number, h: number, d: number, u: number, v: number, grow = 0): THREE.BoxGeometry {
  const geometry = new THREE.BoxGeometry((w + grow) * PX, (h + grow) * PX, (d + grow) * PX);
  const uv = geometry.getAttribute("uv") as THREE.BufferAttribute;
  // BoxGeometry face order: +x, -x, +y, -y, +z, -z. The model faces -Z, so +x is its right side.
  const faces: [number, number, number, number][] = [
    [u, v + d, d, h], // +x  (character's right)
    [u + d + w, v + d, d, h], // -x  (left)
    [u + d, v, w, d], // +y  top
    [u + d + w, v, w, d], // -y  bottom
    [u + d + w + d, v + d, w, h], // +z  back
    [u + d, v + d, w, h], // -z  front
  ];
  faces.forEach(([x, y, fw, fh], face) => {
    const u0 = x / 64;
    const u1 = (x + fw) / 64;
    const v0 = 1 - y / 64;
    const v1 = 1 - (y + fh) / 64;
    // vertex order inside a face: top-left, top-right, bottom-left, bottom-right
    uv.setXY(face * 4, u0, v0);
    uv.setXY(face * 4 + 1, u1, v0);
    uv.setXY(face * 4 + 2, u0, v1);
    uv.setXY(face * 4 + 3, u1, v1);
  });
  uv.needsUpdate = true;
  return geometry;
}

export function createRemoteRig(name: string, skinUrl: string | null, onTexture?: () => void): RemoteRig {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.putImageData(defaultSkin(), 0, 0);
  const texture = new THREE.CanvasTexture(canvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.colorSpace = THREE.SRGBColorSpace;
  if (skinUrl) {
    const img = new Image();
    img.onload = () => {
      ctx.clearRect(0, 0, 64, 64);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(img, 0, 0, 64, 64);
      texture.needsUpdate = true;
      onTexture?.();
    };
    img.src = skinUrl;
  }
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, alphaTest: 0.5 });
  const group = new THREE.Group();

  const mesh = (geometry: THREE.BufferGeometry, mat: THREE.Material = material) => new THREE.Mesh(geometry, mat);

  // torso
  const body = mesh(skinBox(8, 12, 4, 16, 16));
  body.position.set(0, 18 * PX, 0);
  group.add(body);

  // head (pivot at the neck)
  const head = new THREE.Group();
  head.position.set(0, 24 * PX, 0);
  const headMesh = mesh(skinBox(8, 8, 8, 0, 0));
  headMesh.position.set(0, 4 * PX, 0);
  head.add(headMesh);
  group.add(head);

  const limb = (w: number, h: number, d: number, u: number, v: number, x: number, y: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(x * PX, y * PX, 0);
    const m = mesh(skinBox(w, h, d, u, v));
    m.position.set(0, -h * PX * 0.5, 0);
    pivot.add(m);
    group.add(pivot);
    return pivot;
  };
  // model right = +x (the character looks down -z)
  const armR = limb(4, 12, 4, 40, 16, 6, 24);
  const armL = limb(4, 12, 4, 32, 48, -6, 24);
  const legR = limb(4, 12, 4, 0, 16, 2, 12);
  const legL = limb(4, 12, 4, 16, 48, -2, 12);

  // chestplate: slightly larger flat coloured shell around torso and shoulders
  const armorGroup = new THREE.Group();
  armorGroup.visible = false;
  const armorMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const shell = (w: number, h: number, d: number, x: number, y: number, parent: THREE.Object3D) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w * PX, h * PX, d * PX), armorMat);
    m.position.set(x * PX, y * PX, 0);
    parent.add(m);
  };
  shell(8.9, 12.4, 4.9, 0, 18, armorGroup);
  group.add(armorGroup);
  [armR, armL].forEach((arm) => shell(4.8, 5, 4.8, 0, -2.2, arm)); // shoulder pieces move with the arms

  // name tag
  const tagCanvas = document.createElement("canvas");
  tagCanvas.width = 256;
  tagCanvas.height = 48;
  const tctx = tagCanvas.getContext("2d")!;
  tctx.fillStyle = "rgba(0,0,0,0.55)";
  tctx.fillRect(0, 0, 256, 48);
  tctx.fillStyle = "#fff";
  tctx.font = "bold 28px sans-serif";
  tctx.textAlign = "center";
  tctx.fillText(name, 128, 34);
  const tagTexture = new THREE.CanvasTexture(tagCanvas);
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tagTexture, depthTest: false, transparent: true }));
  tag.scale.set(1.4, 0.26, 1);
  tag.position.set(0, 2.15, 0);
  tag.renderOrder = 10;
  group.add(tag);

  const shoulders: THREE.Mesh[] = [];
  armR.children.concat(armL.children).forEach((c) => c instanceof THREE.Mesh && c.material === armorMat && shoulders.push(c));

  return {
    group,
    head,
    limbs: [armR, armL, legR, legL],
    setArmor(id: number) {
      const color = ARMOR_COLOR[id];
      armorGroup.visible = color !== undefined;
      shoulders.forEach((m) => (m.visible = color !== undefined));
      if (color !== undefined) armorMat.color.setHex(color);
    },
    dispose() {
      texture.dispose();
      tagTexture.dispose();
      material.dispose();
      armorMat.dispose();
    },
  };
}

export { skinToCanvas };
