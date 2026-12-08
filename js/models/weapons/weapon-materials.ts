import * as THREE from 'three';

// PBR materials for the weapon and hand viewmodels. Canvas textures are
// generated once and shared; materials are created once. Magazines clone their
// own material (see parts.js) so they can fade out independently.

const SIZE = 256;

export interface WeaponMaterials {
  steel: THREE.MeshStandardMaterial;
  blackSteel: THREE.MeshStandardMaterial;
  polymer: THREE.MeshStandardMaterial;
  polymerLite: THREE.MeshStandardMaterial;
  grip: THREE.MeshStandardMaterial;
  rubber: THREE.MeshStandardMaterial;
  mag: THREE.MeshStandardMaterial;
  dark: THREE.MeshStandardMaterial;
  skin: THREE.MeshStandardMaterial;
  sleeve: THREE.MeshStandardMaterial;
}

let cache: WeaponMaterials | null = null;

function hash(a: number, b: number): number {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

// Fills a SIZE x SIZE grey canvas from fn(x, y) -> 0..1. Used for bump and
// roughness maps (roughness reads the G channel, which equals the grey value).
function paint(fn: (x: number, y: number) => number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  const ctx = c.getContext('2d') as CanvasRenderingContext2D;
  const img = ctx.createImageData(SIZE, SIZE);
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const v = Math.min(1, Math.max(0, fn(x, y))) * 255;
      const p = (y * SIZE + x) * 4;
      img.data[p] = img.data[p + 1] = img.data[p + 2] = v;
      img.data[p + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function tex(canvas: HTMLCanvasElement, repeat = 1): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(canvas);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = 4;
  return t;
}

// One random value per row: horizontal machining streaks (brushed along the slide).
const rowNoise = new Float32Array(SIZE);
for (let i = 0; i < SIZE; i++) rowNoise[i] = hash(i, 3.7);

const brushed = (x: number, y: number): number =>
  0.5 + (rowNoise[y]! - 0.5) * 0.6 + (hash(x, y) - 0.5) * 0.12;
const roughness = (x: number, y: number): number => 0.28 + rowNoise[y]! * 0.12 + hash(x, y) * 0.06;
const skinPores = (x: number, y: number): number => 0.5 + (hash(x, y) - 0.5) * 0.25;
const fabricWeave = (x: number, y: number): number =>
  0.5 + 0.25 * Math.sin((x * Math.PI) / 2) * Math.sin((y * Math.PI) / 2) + (hash(x, y) - 0.5) * 0.1;

// Stipple: a dot per 8px cell on a mid-grey base (grip checkering).
function stipple(x: number, y: number): number {
  const cell = 8;
  const cx = Math.floor(x / cell),
    cy = Math.floor(y / cell);
  const dx = cx * cell + hash(cx, cy) * cell;
  const dy = cy * cell + hash(cy + 9.1, cx + 4.3) * cell;
  return Math.hypot(x - dx, y - dy) < 2.2 ? 0.95 : 0.3 + hash(x, y) * 0.1;
}

export function getWeaponMaterials(): WeaponMaterials {
  if (cache) return cache;

  const brushC = paint(brushed);
  const roughC = paint(roughness);
  const stippleC = paint(stipple);
  const skinC = paint(skinPores);
  const fabricC = paint(fabricWeave);

  const brush = tex(brushC);
  const rough = tex(roughC);
  const skinBump = tex(skinC, 2);
  const fabric = tex(fabricC, 2);
  const stippleGrip = tex(stippleC, 3);
  const stippleSmall = tex(stippleC, 1);

  const std = (o: THREE.MeshStandardMaterialParameters): THREE.MeshStandardMaterial =>
    new THREE.MeshStandardMaterial(o);

  cache = {
    // brushed steel: slides, barrels of the AR upper, charging handle
    steel: std({
      color: 0x7a808a,
      metalness: 0.9,
      roughness: 1,
      roughnessMap: rough,
      bumpMap: brush,
      bumpScale: 0.4,
    }),
    blackSteel: std({
      color: 0x2a2d33,
      metalness: 0.7,
      roughness: 0.5,
      bumpMap: brush,
      bumpScale: 0.2,
    }),
    // polymer frames / lower receivers
    polymer: std({ color: 0x1f2227, metalness: 0, roughness: 0.75 }),
    polymerLite: std({
      color: 0x2c3138,
      metalness: 0.05,
      roughness: 0.6,
      bumpMap: stippleSmall,
      bumpScale: 0.3,
    }),
    // checkered grip and rubber pads
    grip: std({
      color: 0x202328,
      roughness: 0.9,
      metalness: 0,
      bumpMap: stippleGrip,
      bumpScale: 1.5,
    }),
    rubber: std({
      color: 0x101113,
      roughness: 0.95,
      metalness: 0,
      bumpMap: stippleSmall,
      bumpScale: 0.6,
    }),
    mag: std({ color: 0x2a2e34, metalness: 0.3, roughness: 0.55 }),
    dark: std({ color: 0x0c0d0f, roughness: 0.6, metalness: 0.4 }),
    // hands
    skin: std({
      color: 0xd9a77c,
      roughness: 0.55,
      metalness: 0,
      bumpMap: skinBump,
      bumpScale: 0.02,
    }),
    sleeve: std({ color: 0x2d3a2c, roughness: 0.9, metalness: 0, bumpMap: fabric, bumpScale: 0.5 }),
  };
  return cache;
}
