import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { LAMPS, setLampRing, setNightLighting } from '../core/lighting.ts';
import { WALL_H } from '../config/constants.ts';
import {
  makeConcreteFloorMaps,
  makePanelWallMaps,
  makeDiamondPlateMaps,
  makeHazardMaps,
  makeStainTexture,
  worldUV,
} from '../utils/textures.ts';
import { applyQuality, setArenaHalf } from '../settings/quality.ts';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { clearGlass, createGlassPane } from '../entities/glass.ts';
import {
  MAPS,
  type MapDefinition,
  type MapKey,
  type PitDef,
  type RailDef,
  type PropDef,
  type RampDef,
  type SlabDef,
  type GroundRect,
  type Wall,
} from '../maps/definitions.ts';
import { getSelectedMapKey } from '../maps/selection.ts';

export type { Wall };

// ---------- materials (procedural, shared) ----------

const floorMat = new THREE.MeshStandardMaterial({
  ...makeConcreteFloorMaps(),
  normalScale: new THREE.Vector2(0.8, 0.8),
  // Double-sided so the underside reads as the basement ceiling.
  side: THREE.DoubleSide,
});
const asphaltMat = new THREE.MeshStandardMaterial({
  ...makeConcreteFloorMaps(),
  color: 0x2f3237,
  roughness: 0.96,
  polygonOffset: true,
  polygonOffsetFactor: -2,
  polygonOffsetUnits: -2,
});
const sidewalkMat = new THREE.MeshStandardMaterial({
  ...makeConcreteFloorMaps(),
  color: 0xa2a5a8,
  roughness: 0.9,
  polygonOffset: true,
  polygonOffsetFactor: -4,
  polygonOffsetUnits: -4,
});
const wallMat = new THREE.MeshStandardMaterial({
  ...makePanelWallMaps(),
  normalScale: new THREE.Vector2(1, 1),
});
const steelMat = new THREE.MeshStandardMaterial({ ...makeDiamondPlateMaps(), metalness: 0.7 });
const hazardMat = new THREE.MeshStandardMaterial({ ...makeHazardMaps() });
const outsideMat = new THREE.MeshStandardMaterial({ color: 0x23262c, roughness: 1 });
const trimMat = new THREE.MeshStandardMaterial({ color: 0x2b2d31, roughness: 0.6, metalness: 0.1 });
const pipeMat = new THREE.MeshStandardMaterial({
  color: 0x4a4f58,
  roughness: 0.45,
  metalness: 0.8,
});
const rustMat = new THREE.MeshStandardMaterial({
  color: 0x6e4428,
  roughness: 0.75,
  metalness: 0.3,
});
const housingMat = new THREE.MeshStandardMaterial({
  color: 0x2a2d33,
  roughness: 0.5,
  metalness: 0.6,
});
const lensMat = new THREE.MeshBasicMaterial({ color: 0xffdcaa });
const ventMat = new THREE.MeshStandardMaterial({ color: 0x3a3e46, roughness: 0.6, metalness: 0.5 });
const slatMat = new THREE.MeshStandardMaterial({ color: 0x0c0d0f, roughness: 1 });
const cableMat = new THREE.MeshStandardMaterial({ color: 0x121214, roughness: 0.8 });

const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3523, roughness: 1 });
const leafMat = new THREE.MeshStandardMaterial({
  color: 0x2f6b2f,
  roughness: 1,
  flatShading: true,
});
const leafDarkMat = new THREE.MeshStandardMaterial({
  color: 0x1f4d24,
  roughness: 1,
  flatShading: true,
});
const bushMat = new THREE.MeshStandardMaterial({
  color: 0x3c7a34,
  roughness: 1,
  flatShading: true,
});
const rockPropMat = new THREE.MeshStandardMaterial({
  color: 0x6b6b5c,
  roughness: 1,
  flatShading: true,
});
const crateMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3e, roughness: 0.9 });
const barrierMat = new THREE.MeshStandardMaterial({ color: 0x5c6068, roughness: 0.8 });
const deskTopMat = new THREE.MeshStandardMaterial({ color: 0x8d6742, roughness: 0.7 });
const deskFrameMat = new THREE.MeshStandardMaterial({
  color: 0x3a3d42,
  roughness: 0.5,
  metalness: 0.6,
});
const chairMat = new THREE.MeshStandardMaterial({ color: 0x3f4d5c, roughness: 0.75 });
const trashMat = new THREE.MeshStandardMaterial({
  color: 0x3b4a3e,
  roughness: 0.7,
  metalness: 0.35,
});
const trashLidMat = new THREE.MeshStandardMaterial({
  color: 0x232b26,
  roughness: 0.6,
  metalness: 0.4,
});
const postMat = new THREE.MeshStandardMaterial({ color: 0x2d3138, roughness: 0.6, metalness: 0.7 });
const lampGlowMat = new THREE.MeshBasicMaterial({ color: 0xffe0a0 });
const snowMat = new THREE.MeshStandardMaterial({ color: 0xe6f3ff, roughness: 1 });
const pineMat = new THREE.MeshStandardMaterial({
  color: 0x174d37,
  roughness: 1,
  flatShading: true,
});
const ornamentMats = [0xe33c42, 0xffce55, 0xba6cdb, 0x83d8c8].map(
  (color) =>
    new THREE.MeshStandardMaterial({
      color,
      metalness: 0.55,
      roughness: 0.24,
      emissive: color,
      emissiveIntensity: 0.15,
    }),
);
const starMat = new THREE.MeshBasicMaterial({ color: 0xffd66b });

const decalMats = [makeStainTexture(3), makeStainTexture(7)].map(
  (map) =>
    new THREE.MeshStandardMaterial({
      map,
      transparent: true,
      depthWrite: false,
      roughness: 0.35,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
);

// Persistent groups: applyMap() clears and rebuilds their children in place, so
// references imported elsewhere (walls, mapColliders) stay valid across maps.
const floorGroup = new THREE.Group();
const platformGroup = new THREE.Group();
export const wallGroup = new THREE.Group();
const decorGroup = new THREE.Group();
scene.add(floorGroup, platformGroup, wallGroup, decorGroup);

// Collision data for the active map. wallGroup.children + platform meshes + ramps.
export const walls: Wall[] = [];
export const mapColliders: THREE.Object3D[] = [];

interface PropBox {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  y0: number;
  y1: number;
  // Guardrails block walking but can't be stood on.
  noTop?: boolean;
}
interface PropCylinder {
  x: number;
  z: number;
  radius: number;
  y0: number;
  y1: number;
}
const propBoxes: PropBox[] = [];
const propCylinders: PropCylinder[] = [];

let activeMap: MapDefinition = MAPS[getSelectedMapKey()] ?? MAPS.foundry;

export function getMapSize(): number {
  return activeMap.size;
}

export function getMapHalf(): number {
  return activeMap.size / 2;
}

export function getActiveMap(): MapDefinition {
  return activeMap;
}

export function getMapDefinition(key: MapKey): MapDefinition {
  return MAPS[key] ?? MAPS.foundry;
}

// ---------- layout queries (used by collision, spawning, AI) ----------

function inSlab(s: SlabDef, x: number, z: number): boolean {
  if (
    x <= s.x - s.width / 2 ||
    x >= s.x + s.width / 2 ||
    z <= s.z - s.depth / 2 ||
    z >= s.z + s.depth / 2
  ) {
    return false;
  }
  return !s.openings?.some((o) => x > o.minX && x < o.maxX && z > o.minZ && z < o.maxZ);
}

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function slabSections(s: SlabDef): Rect[] {
  let sections: Rect[] = [
    {
      minX: s.x - s.width / 2,
      maxX: s.x + s.width / 2,
      minZ: s.z - s.depth / 2,
      maxZ: s.z + s.depth / 2,
    },
  ];
  for (const opening of s.openings ?? []) {
    sections = sections.flatMap((section) => {
      const minX = Math.max(section.minX, opening.minX);
      const maxX = Math.min(section.maxX, opening.maxX);
      const minZ = Math.max(section.minZ, opening.minZ);
      const maxZ = Math.min(section.maxZ, opening.maxZ);
      if (minX >= maxX || minZ >= maxZ) return [section];
      const pieces: Rect[] = [];
      if (section.minZ < minZ) pieces.push({ ...section, maxZ: minZ });
      if (maxZ < section.maxZ) pieces.push({ ...section, minZ: maxZ });
      if (section.minX < minX) pieces.push({ minX: section.minX, maxX: minX, minZ, maxZ });
      if (maxX < section.maxX) pieces.push({ minX: maxX, maxX: section.maxX, minZ, maxZ });
      return pieces;
    });
  }
  return sections;
}

function inRamp(r: RampDef, x: number, z: number): boolean {
  return x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
}

function inPitRect(p: PitDef, x: number, z: number): boolean {
  return x > p.minX && x < p.maxX && z > p.minZ && z < p.maxZ;
}

function rampHeight(r: RampDef, x: number, z: number): number {
  const coordinateT =
    r.axis === 'x' ? (x - r.minX) / (r.maxX - r.minX) : (z - r.minZ) / (r.maxZ - r.minZ);
  const t = r.reverse ? 1 - coordinateT : coordinateT;
  return r.yMin + (r.yMax - r.yMin) * Math.max(0, Math.min(1, t));
}

export function onPlatform(x: number, z: number): boolean {
  return activeMap.slabs.some((s) => s.top > 0.5 && inSlab(s, x, z));
}

export function onRamp(x: number, z: number): boolean {
  return activeMap.ramps.some((r) => inRamp(r, x, z));
}

export function inPit(x: number, z: number): boolean {
  return activeMap.pits.some((p) => inPitRect(p, x, z));
}

// True when a solid slab blocks a body whose feet are at `y`.
export function collidesWithPlatform(x: number, z: number, y: number): boolean {
  const head = y + 1.8;
  for (const s of activeMap.slabs) {
    if (!inSlab(s, x, z)) continue;
    if (y >= s.top - 0.3) continue; // standing on / stepping onto the top
    if (head <= s.base) continue; // walking underneath it
    return true;
  }
  return false;
}

// Stairs/ramps are solid wedges: you can walk up the surface, not through the side.
export function collidesWithStairs(x: number, z: number, radius: number, y: number): boolean {
  const head = y + 1.8;
  for (const r of activeMap.ramps) {
    if (x < r.minX - radius || x > r.maxX + radius || z < r.minZ - radius || z > r.maxZ + radius) {
      continue;
    }
    const surface = rampHeight(r, x, z);
    const base = Math.min(r.yMin, r.yMax) - 0.2;
    if (y >= surface - 0.35 || head <= base) continue;
    return true;
  }
  return false;
}

// Crates and barriers are solid props; other scenery is decorative.
export function collidesWithProp(x: number, z: number, radius: number, y: number): boolean {
  const head = y + 1.8;
  for (const b of propBoxes) {
    // Standing on top of the prop is allowed (and supported by getGroundHeight).
    if (y >= b.y1 - 0.3 || head <= b.y0) continue;
    if (x > b.minX - radius && x < b.maxX + radius && z > b.minZ - radius && z < b.maxZ + radius)
      return true;
  }
  for (const c of propCylinders) {
    if (y >= c.y1 - 0.3 || head <= c.y0) continue;
    const dx = x - c.x;
    const dz = z - c.z;
    const rr = c.radius + radius;
    if (dx * dx + dz * dz < rr * rr) return true;
  }
  return false;
}

function rectPenetration(x: number, z: number, rect: Rect, radius: number): number {
  return Math.max(
    0,
    Math.min(
      x - (rect.minX - radius),
      rect.maxX + radius - x,
      z - (rect.minZ - radius),
      rect.maxZ + radius - z,
    ),
  );
}

// Used when a falling character has entered a solid from above. The amount of
// horizontal overlap lets movement away from that solid remain possible.
export function getMapCollisionPenetration(
  x: number,
  z: number,
  radius: number,
  y: number,
): number {
  const head = y + 1.8;
  let penetration = 0;
  for (const slab of activeMap.slabs) {
    if (y >= slab.top - 0.3 || head <= slab.base) continue;
    for (const section of slabSections(slab)) {
      penetration += rectPenetration(x, z, section, 0);
    }
  }
  for (const ramp of activeMap.ramps) {
    const surface = rampHeight(ramp, x, z);
    const base = Math.min(ramp.yMin, ramp.yMax) - 0.2;
    if (y >= surface - 0.35 || head <= base) continue;
    penetration += rectPenetration(x, z, ramp, radius);
  }
  for (const box of propBoxes) {
    if (y >= box.y1 - 0.3 || head <= box.y0) continue;
    penetration += rectPenetration(x, z, box, radius);
  }
  for (const cylinder of propCylinders) {
    if (y >= cylinder.y1 - 0.3 || head <= cylinder.y0) continue;
    penetration += Math.max(
      0,
      cylinder.radius + radius - Math.hypot(x - cylinder.x, z - cylinder.z),
    );
  }
  return penetration;
}

// Top of the highest guardrail at (x, z) the body at `feetY` would hit, or -Infinity.
// Rails aren't walkable surfaces, but traversal needs their height to vault them.
export function getRailTopAt(x: number, z: number, feetY: number): number {
  let top = -Infinity;
  for (const b of propBoxes) {
    if (!b.noTop || feetY >= b.y1 - 0.05 || feetY + 1.8 <= b.y0) continue;
    if (x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ && b.y1 > top) top = b.y1;
  }
  return top;
}

// Highest walkable surface at (x, z) that is reachable from feet height `yRef`.
export function getGroundHeight(x: number, z: number, yRef: number = 0): number {
  // The default street surface only exists above ground; below it, the basement
  // floor slabs are the walkable surface instead.
  let best = inPit(x, z) || yRef < -0.5 ? -Infinity : 0;
  const reach = yRef + 0.6;
  for (const s of activeMap.slabs) {
    if (s.top <= reach && s.top > best && inSlab(s, x, z)) best = s.top;
  }
  for (const b of propBoxes) {
    if (
      !b.noTop &&
      b.y1 <= reach &&
      b.y1 > best &&
      x > b.minX &&
      x < b.maxX &&
      z > b.minZ &&
      z < b.maxZ
    ) {
      best = b.y1;
    }
  }
  for (const c of propCylinders) {
    const dx = x - c.x;
    const dz = z - c.z;
    if (c.y1 <= reach && c.y1 > best && dx * dx + dz * dz <= c.radius * c.radius) {
      best = c.y1;
    }
  }
  for (const r of activeMap.ramps) {
    if (!inRamp(r, x, z)) continue;
    const h = rampHeight(r, x, z);
    if (h <= reach && h > best) best = h;
  }
  // Wall tops are solid too: players can climb onto them and stand there.
  for (const [wx, wz, w, d, , y1 = WALL_H + 4] of walls) {
    if (y1 <= reach && y1 > best && Math.abs(x - wx) < w / 2 && Math.abs(z - wz) < d / 2) best = y1;
  }
  return best === -Infinity ? 0 : best;
}

// True when the point lies inside solid level geometry or outside the arena. Unlike the
// character queries above this tests a single point, so small projectiles (grenades) can
// pass under ledges and over low cover that would block a full body.
export function isSolidPoint(x: number, y: number, z: number): boolean {
  const limit = getMapHalf() - 1;
  if (Math.abs(x) >= limit || Math.abs(z) >= limit) return true;
  for (const [wx, wz, w, d, y0 = 0, y1 = WALL_H + 4] of walls) {
    if (y < y0 || y > y1) continue;
    if (Math.abs(x - wx) < w / 2 && Math.abs(z - wz) < d / 2) return true;
  }
  for (const s of activeMap.slabs) {
    if (y > s.base && y < s.top && inSlab(s, x, z)) return true;
  }
  for (const r of activeMap.ramps) {
    if (inRamp(r, x, z) && y < rampHeight(r, x, z) && y > Math.min(r.yMin, r.yMax) - 0.2)
      return true;
  }
  for (const b of propBoxes) {
    if (y > b.y0 && y < b.y1 && x > b.minX && x < b.maxX && z > b.minZ && z < b.maxZ) return true;
  }
  for (const c of propCylinders) {
    if (y > c.y0 && y < c.y1 && (x - c.x) ** 2 + (z - c.z) ** 2 < c.radius * c.radius) return true;
  }
  return false;
}

// ---------- builders ----------

function addMesh(
  target: THREE.Group,
  geo: THREE.BufferGeometry,
  mat: THREE.Material | THREE.Material[],
  { decor = false, receiveShadow = false }: { decor?: boolean; receiveShadow?: boolean } = {},
): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  if (decor) m.userData.decor = true;
  m.receiveShadow = receiveShadow;
  target.add(m);
  return m;
}

function clearGroup(group: THREE.Group): void {
  for (const child of [...group.children]) {
    group.remove(child);
    child.traverse((o: THREE.Object3D) => {
      const mesh = o as THREE.Mesh;
      if (mesh.isMesh || (o as THREE.Points).isPoints) mesh.geometry.dispose();
      if (o.userData.snowfall) ((o as THREE.Points).material as THREE.Material).dispose();
    });
  }
}

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

function subtractRect(rect: Rect, pit: PitDef): Rect[] {
  const ix0 = Math.max(rect.minX, pit.minX);
  const ix1 = Math.min(rect.maxX, pit.maxX);
  const iz0 = Math.max(rect.minZ, pit.minZ);
  const iz1 = Math.min(rect.maxZ, pit.maxZ);
  if (ix0 >= ix1 || iz0 >= iz1) return [rect];
  const out: Rect[] = [];
  if (pit.minX > rect.minX)
    out.push({
      minX: rect.minX,
      maxX: Math.min(pit.minX, rect.maxX),
      minZ: rect.minZ,
      maxZ: rect.maxZ,
    });
  if (pit.maxX < rect.maxX)
    out.push({
      minX: Math.max(pit.maxX, rect.minX),
      maxX: rect.maxX,
      minZ: rect.minZ,
      maxZ: rect.maxZ,
    });
  if (pit.minZ > rect.minZ)
    out.push({ minX: ix0, maxX: ix1, minZ: rect.minZ, maxZ: Math.min(pit.minZ, rect.maxZ) });
  if (pit.maxZ < rect.maxZ)
    out.push({ minX: ix0, maxX: ix1, minZ: Math.max(pit.maxZ, rect.minZ), maxZ: rect.maxZ });
  return out;
}

function groundRects(): Rect[] {
  const half = getMapHalf();
  let rects: Rect[] = [{ minX: -half, maxX: half, minZ: -half, maxZ: half }];
  for (const pit of activeMap.pits) rects = rects.flatMap((r) => subtractRect(r, pit));
  return rects;
}

function buildFloor(): void {
  const tile = 6;
  const half = getMapHalf();
  for (const r of groundRects()) {
    const w = r.maxX - r.minX;
    const d = r.maxZ - r.minZ;
    if (w <= 0 || d <= 0) continue;
    const geo = worldUV(new THREE.PlaneGeometry(w, d), tile);
    // Keep the texture continuous across the rectangles cut around pits.
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++)
      uv.setXY(i, uv.getX(i) + r.minX / tile, uv.getY(i) + (half - r.maxZ) / tile);
    uv.needsUpdate = true;
    const ground = new THREE.Mesh(geo, floorMat);
    ground.rotation.x = -Math.PI / 2;
    ground.position.set((r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2);
    ground.receiveShadow = true;
    floorGroup.add(ground);
    mapColliders.push(ground);
  }

  // Dark ground beyond the arena so the open-sky horizon reads correctly.
  const outside = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), outsideMat);
  outside.rotation.x = -Math.PI / 2;
  outside.position.y = activeMap.pits.length > 0 ? -6 : -0.02;
  outside.receiveShadow = true;
  floorGroup.add(outside);
  mapColliders.push(outside);
}

function buildGroundOverlays(): void {
  const tile = 4;
  const half = getMapHalf();
  const add = (rects: GroundRect[] | undefined, mat: THREE.Material, y: number): void => {
    for (const r of rects ?? []) {
      const w = r.maxX - r.minX;
      const d = r.maxZ - r.minZ;
      if (w <= 0 || d <= 0) continue;
      const geo = worldUV(new THREE.PlaneGeometry(w, d), tile);
      const uv = geo.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++)
        uv.setXY(i, uv.getX(i) + r.minX / tile, uv.getY(i) + (half - r.maxZ) / tile);
      uv.needsUpdate = true;
      const mesh = new THREE.Mesh(geo, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((r.minX + r.maxX) / 2, y, (r.minZ + r.maxZ) / 2);
      mesh.receiveShadow = true;
      floorGroup.add(mesh);
    }
  };
  add(activeMap.roads, asphaltMat, 0.012);
  add(activeMap.sidewalks, sidewalkMat, 0.024);
}

function buildPlatforms(): void {
  for (const s of activeMap.slabs) {
    const thickness = s.top - s.base;
    for (const section of slabSections(s)) {
      const width = section.maxX - section.minX;
      const depth = section.maxZ - section.minZ;
      if (width <= 0 || depth <= 0) continue;
      const mesh = new THREE.Mesh(
        worldUV(new THREE.BoxGeometry(width, thickness, depth), [3, 3, 1, 3, 3, 3]),
        [wallMat, wallMat, steelMat, wallMat, wallMat, wallMat],
      );
      mesh.position.set(
        (section.minX + section.maxX) / 2,
        (s.base + s.top) / 2,
        (section.minZ + section.maxZ) / 2,
      );
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      platformGroup.add(mesh);
      mapColliders.push(mesh);
    }
  }

  for (const r of activeMap.ramps) {
    const alongX = r.axis === 'x';
    const spanX = r.maxX - r.minX;
    const spanZ = r.maxZ - r.minZ;
    const length = alongX ? spanX : spanZ;
    const cross = alongX ? spanZ : spanX;

    if (r.steps) {
      // Solid stepped staircase, descending toward the low end.
      const rise = Math.abs(r.yMax - r.yMin);
      const count = Math.max(4, Math.ceil(rise / 0.2));
      const seg = length / count;
      const base = Math.min(r.yMin, r.yMax) - 0.15;
      for (let i = 0; i < count; i++) {
        const t = (i + 1) / count;
        // Step positions run from the low end toward the high end. For a
        // reversed ramp that means moving from max coordinate back to min.
        const top = r.yMin + (r.yMax - r.yMin) * t;
        const h = top - base;
        const mesh = new THREE.Mesh(
          worldUV(
            alongX ? new THREE.BoxGeometry(seg, h, cross) : new THREE.BoxGeometry(cross, h, seg),
            [3, 3, 1, 3, 1, 1],
          ),
          [wallMat, wallMat, steelMat, wallMat, hazardMat, hazardMat],
        );
        mesh.position.set(
          alongX
            ? r.reverse
              ? r.maxX - seg * (i + 0.5)
              : r.minX + seg * (i + 0.5)
            : (r.minX + r.maxX) / 2,
          base + h / 2,
          alongX
            ? (r.minZ + r.maxZ) / 2
            : r.reverse
              ? r.maxZ - seg * (i + 0.5)
              : r.minZ + seg * (i + 0.5),
        );
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        platformGroup.add(mesh);
        mapColliders.push(mesh);
      }
      continue;
    }

    const thickness = 0.4;
    const mesh = new THREE.Mesh(
      worldUV(
        alongX
          ? new THREE.BoxGeometry(length, thickness, cross)
          : new THREE.BoxGeometry(cross, thickness, length),
        [3, 3, 1, 3, 1, 1],
      ),
      [wallMat, wallMat, steelMat, wallMat, hazardMat, hazardMat],
    );
    const angle = Math.atan2(Math.abs(r.yMax - r.yMin), length);
    const midY = (r.yMin + r.yMax) / 2;
    mesh.position.set(
      (r.minX + r.maxX) / 2,
      midY - (Math.cos(angle) * thickness) / 2,
      (r.minZ + r.maxZ) / 2,
    );
    const risingTowardMax = r.yMax >= r.yMin !== Boolean(r.reverse);
    if (alongX) mesh.rotation.z = risingTowardMax ? angle : -angle;
    else mesh.rotation.x = risingTowardMax ? -angle : angle;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    platformGroup.add(mesh);
    mapColliders.push(mesh);
  }
}

function buildWalls(): void {
  for (const [x, z, w, d, y0 = 0, y1 = WALL_H + 4] of walls) {
    const h = y1 - y0;
    if (h <= 0) continue;
    const mesh = new THREE.Mesh(worldUV(new THREE.BoxGeometry(w, h, d), 3), wallMat);
    mesh.position.set(x, (y0 + y1) / 2, z);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    wallGroup.add(mesh);
    mapColliders.push(mesh);
    if (activeMap.style === 'jungle') {
      const cap = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.08, 0.12 + (Math.abs(x + z) % 3) * 0.04, d + 0.08),
        snowMat,
      );
      cap.position.set(x, y1 + 0.04, z);
      decorGroup.add(cap);
    }
  }
}

// ---------- guardrails ----------

const RAIL_HEIGHT = 1.0;
const RAIL_HALF = 0.05; // collision half-thickness
const RAIL_POST_SPACING = 1.5;
const RAIL_BALUSTER_SPACING = 0.18;

function buildRails(): void {
  const rails: RailDef[] = activeMap.rails ?? [];
  if (!rails.length) return;
  const bars: THREE.Matrix4[] = [];
  const posts: THREE.Matrix4[] = [];
  const horizontals: THREE.Matrix4[] = [];
  const up = new THREE.Vector3(0, 1, 0);
  for (const r of rails) {
    const dx = r.x2 - r.x1;
    const dz = r.z2 - r.z1;
    const dy = r.y2 - r.y1;
    const runLen = Math.hypot(dx, dz);
    if (runLen < 0.01) continue;
    const len = Math.hypot(runLen, dy);
    const along = new THREE.Vector3(dx, dy, dz).normalize();
    const at = (t: number): THREE.Vector3 =>
      new THREE.Vector3(r.x1 + dx * t, r.y1 + dy * t, r.z1 + dz * t);

    // Top handrail and a low rail, oriented along the run (box long axis = X).
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), along);
    for (const h of [RAIL_HEIGHT, 0.18]) {
      const mid = at(0.5);
      mid.y += h;
      const thickness = h === RAIL_HEIGHT ? 0.07 : 0.04;
      horizontals.push(
        new THREE.Matrix4().compose(mid, q, new THREE.Vector3(len, thickness, thickness)),
      );
    }

    // Posts at both ends and evenly between.
    const postCount = Math.max(1, Math.ceil(runLen / RAIL_POST_SPACING));
    for (let i = 0; i <= postCount; i++) {
      const p = at(i / postCount);
      p.y += RAIL_HEIGHT / 2;
      posts.push(
        new THREE.Matrix4().compose(
          p,
          new THREE.Quaternion(),
          new THREE.Vector3(0.07, RAIL_HEIGHT + 0.04, 0.07),
        ),
      );
    }

    // Thin vertical balusters between the posts.
    const barCount = Math.max(1, Math.round(runLen / RAIL_BALUSTER_SPACING));
    for (let i = 1; i < barCount; i++) {
      const p = at(i / barCount);
      p.y += RAIL_HEIGHT / 2;
      bars.push(
        new THREE.Matrix4().compose(
          p,
          new THREE.Quaternion().setFromUnitVectors(up, up),
          new THREE.Vector3(0.025, RAIL_HEIGHT, 0.025),
        ),
      );
    }

    // Collision: short axis-aligned boxes that follow the slope.
    const segs = Math.max(1, Math.ceil(runLen / 0.5));
    for (let i = 0; i < segs; i++) {
      const a = at(i / segs);
      const b = at((i + 1) / segs);
      propBoxes.push({
        minX: Math.min(a.x, b.x) - RAIL_HALF,
        maxX: Math.max(a.x, b.x) + RAIL_HALF,
        minZ: Math.min(a.z, b.z) - RAIL_HALF,
        maxZ: Math.max(a.z, b.z) + RAIL_HALF,
        y0: Math.min(a.y, b.y),
        y1: Math.max(a.y, b.y) + RAIL_HEIGHT,
        noTop: true,
      });
    }
  }
  const addInstanced = (mats: THREE.Matrix4[], geo: THREE.BufferGeometry): void => {
    if (!mats.length) return;
    const mesh = new THREE.InstancedMesh(geo, trimMat, mats.length);
    mats.forEach((m, i) => mesh.setMatrixAt(i, m));
    mesh.castShadow = true;
    decorGroup.add(mesh);
  };
  const unit = new THREE.BoxGeometry(1, 1, 1);
  addInstanced(bars, unit);
  addInstanced(posts, unit);
  addInstanced(horizontals, unit);
}

function buildWindows(): void {
  for (const w of activeMap.windows) {
    decorGroup.add(createGlassPane(w));
    // window frames
    const frame = new THREE.Mesh(
      w.axis === 'x'
        ? new THREE.BoxGeometry(w.length + 0.12, 0.08, 0.12)
        : new THREE.BoxGeometry(0.12, 0.08, w.length + 0.12),
      trimMat,
    );
    frame.position.set(w.x, w.y + w.height / 2, w.z);
    decorGroup.add(frame);
    const sill = frame.clone();
    sill.position.y = w.y - w.height / 2;
    decorGroup.add(sill);
  }
}

// ---------- props / scenery ----------

function addRotatedBoxCollider(
  p: PropDef,
  halfWidth: number,
  halfDepth: number,
  height: number,
): void {
  const s = p.scale ?? 1;
  const rot = p.rot ?? 0;
  const hw = halfWidth * s;
  const hd = halfDepth * s;
  const ex = hw * Math.abs(Math.cos(rot)) + hd * Math.abs(Math.sin(rot));
  const ez = hw * Math.abs(Math.sin(rot)) + hd * Math.abs(Math.cos(rot));
  const baseY = p.y ?? 0;
  propBoxes.push({
    minX: p.x - ex,
    maxX: p.x + ex,
    minZ: p.z - ez,
    maxZ: p.z + ez,
    y0: baseY,
    y1: baseY + height * s,
  });
}

function addProp(p: PropDef): void {
  const s = p.scale ?? 1;
  const root = new THREE.Group();
  root.position.set(p.x, p.y ?? 0, p.z);
  root.rotation.y = p.rot ?? 0;
  root.scale.setScalar(s);

  switch (p.kind) {
    case 'tree': {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.26, 2.8, 7), trunkMat);
      trunk.position.y = 1.4;
      root.add(trunk);
      mapColliders.push(trunk);
      if (activeMap.style === 'jungle') {
        for (let tier = 0; tier < 4; tier++) {
          const radius = 1.35 - tier * 0.24;
          const y = 1.65 + tier * 0.65;
          const branches = new THREE.Mesh(new THREE.ConeGeometry(radius, 1.35, 9), pineMat);
          branches.position.y = y;
          root.add(branches);
          mapColliders.push(branches);
          const snow = new THREE.Mesh(
            new THREE.ConeGeometry(
              radius * (0.73 + ((Math.abs(p.x + p.z) + tier) % 3) * 0.05),
              0.55,
              9,
            ),
            snowMat,
          );
          snow.position.y = y + 0.42;
          root.add(snow);
        }
        for (let i = 0; i < 18; i++) {
          const angle = i * 2.4 + p.x;
          const y = 1.25 + i * 0.16;
          const radius = 1.18 - (y - 1.25) * 0.29;
          const bauble = new THREE.Mesh(
            new THREE.SphereGeometry(0.09, 8, 6),
            ornamentMats[i % ornamentMats.length]!,
          );
          bauble.position.set(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
          root.add(bauble);
        }
        const star = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), starMat);
        star.scale.set(1, 1.5, 0.4);
        star.position.y = 4.43;
        root.add(star);
        const baseY = p.y ?? 0;
        propCylinders.push({ x: p.x, z: p.z, radius: 0.35 * s, y0: baseY, y1: baseY + 2.8 * s });
        break;
      }
      const crowns: [number, number, number, number][] = [
        [0, 3.2, 0, 1.25],
        [-0.7, 2.8, 0.3, 0.9],
        [0.6, 2.9, -0.35, 0.85],
      ];
      for (const [x, y, z, r] of crowns) {
        const leaf = new THREE.Mesh(
          new THREE.IcosahedronGeometry(r, 0),
          r > 1 ? leafMat : leafDarkMat,
        );
        leaf.position.set(x, y, z);
        root.add(leaf);
        mapColliders.push(leaf);
      }
      const baseY = p.y ?? 0;
      propCylinders.push({
        x: p.x,
        z: p.z,
        radius: 0.35 * s,
        y0: baseY,
        y1: baseY + 2.8 * s,
      });
      break;
    }
    case 'rock': {
      const rock = new THREE.Mesh(new THREE.IcosahedronGeometry(0.95, 0), rockPropMat);
      rock.scale.set(1.25, 0.75, 1.05);
      rock.position.y = 0.55;
      root.add(rock);
      if (activeMap.style === 'jungle') {
        const snow = new THREE.Mesh(new THREE.IcosahedronGeometry(0.82, 1), snowMat);
        snow.scale.set(1.25, 0.24 + (Math.abs(p.x) % 3) * 0.04, 1.05);
        snow.position.set(0.08, 1.04, -0.05);
        root.add(snow);
      }
      mapColliders.push(rock);
      const baseY = p.y ?? 0;
      propCylinders.push({
        x: p.x,
        z: p.z,
        radius: 1.0 * s,
        y0: baseY,
        y1: baseY + 1.05 * s,
      });
      break;
    }
    case 'bush': {
      const b1 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.55, 0), bushMat);
      b1.scale.set(1.3, 0.8, 1.1);
      b1.position.y = 0.35;
      const b2 = new THREE.Mesh(new THREE.IcosahedronGeometry(0.4, 0), leafMat);
      b2.position.set(0.45, 0.5, 0.2);
      root.add(b1, b2);
      if (activeMap.style === 'jungle') {
        for (const [x, y, z, size] of [
          [-0.1, 0.68, 0, 0.48],
          [0.45, 0.78, 0.2, 0.3],
        ] as [number, number, number, number][]) {
          const snow = new THREE.Mesh(new THREE.IcosahedronGeometry(size, 1), snowMat);
          snow.scale.y = 0.28 + (Math.abs(p.z) % 3) * 0.05;
          snow.position.set(x, y, z);
          root.add(snow);
        }
      }
      mapColliders.push(b1, b2);
      const baseY = p.y ?? 0;
      propCylinders.push({
        x: p.x,
        z: p.z,
        radius: 0.62 * s,
        y0: baseY,
        y1: baseY + 0.85 * s,
      });
      break;
    }
    case 'crate': {
      const box = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), crateMat);
      box.position.y = 0.5;
      box.castShadow = true;
      root.add(box);
      mapColliders.push(box);
      const baseY = p.y ?? 0;
      const half = 0.5 * s;
      propBoxes.push({
        minX: p.x - half,
        maxX: p.x + half,
        minZ: p.z - half,
        maxZ: p.z + half,
        y0: baseY,
        y1: baseY + s,
      });
      break;
    }
    case 'barrier': {
      const bar = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1, 0.45), barrierMat);
      bar.position.y = 0.5;
      bar.castShadow = true;
      const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.3, 0.18, 0.5), hazardMat);
      stripe.position.y = 0.78;
      root.add(bar, stripe);
      mapColliders.push(bar);
      const baseY = p.y ?? 0;
      const rot = p.rot ?? 0;
      const hw = 1.1 * s;
      const hd = 0.225 * s;
      const ex = hw * Math.abs(Math.cos(rot)) + hd * Math.abs(Math.sin(rot));
      const ez = hw * Math.abs(Math.sin(rot)) + hd * Math.abs(Math.cos(rot));
      propBoxes.push({
        minX: p.x - ex,
        maxX: p.x + ex,
        minZ: p.z - ez,
        maxZ: p.z + ez,
        y0: baseY,
        y1: baseY + s,
      });
      break;
    }
    case 'streetlight': {
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.12, 4.4, 8), postMat);
      pole.position.y = 2.2;
      const arm = new THREE.Mesh(new THREE.BoxGeometry(1.1, 0.1, 0.1), postMat);
      arm.position.set(0.45, 4.3, 0);
      const lamp = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.16, 0.3), lampGlowMat);
      lamp.position.set(0.9, 4.2, 0);
      root.add(pole, arm, lamp);
      mapColliders.push(pole, arm, lamp);
      const baseY = p.y ?? 0;
      propCylinders.push({
        x: p.x,
        z: p.z,
        radius: 0.2 * s,
        y0: baseY,
        y1: baseY + 4.4 * s,
      });
      break;
    }
    case 'trashcan': {
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.24, 0.86, 12), trashMat);
      body.position.y = 0.43;
      body.castShadow = true;
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.08, 12), trashLidMat);
      rim.position.y = 0.88;
      const lid = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.33, 0.12, 12), trashLidMat);
      lid.position.y = 0.97;
      lid.castShadow = true;
      root.add(body, rim, lid);
      mapColliders.push(body, rim, lid);
      const baseY = p.y ?? 0;
      propCylinders.push({
        x: p.x,
        z: p.z,
        radius: 0.33 * s,
        y0: baseY,
        y1: baseY + 1.03 * s,
      });
      break;
    }
    case 'desk': {
      const top = new THREE.Mesh(new THREE.BoxGeometry(2, 0.08, 0.9), deskTopMat);
      top.position.y = 0.72;
      top.castShadow = true;
      root.add(top);
      mapColliders.push(top);
      for (const [lx, lz] of [
        [-0.9, -0.38],
        [0.9, -0.38],
        [-0.9, 0.38],
        [0.9, 0.38],
      ] as [number, number][]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.7, 0.08), deskFrameMat);
        leg.position.set(lx, 0.35, lz);
        root.add(leg);
        mapColliders.push(leg);
      }
      const drawer = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.48, 0.78), deskFrameMat);
      drawer.position.set(0.65, 0.4, 0);
      drawer.castShadow = true;
      root.add(drawer);
      mapColliders.push(drawer);
      addRotatedBoxCollider(p, 1.0, 0.45, 0.76);
      break;
    }
    case 'chair': {
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.07, 0.5), chairMat);
      seat.position.y = 0.45;
      seat.castShadow = true;
      const back = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.55, 0.07), chairMat);
      back.position.set(0, 0.73, -0.215);
      back.castShadow = true;
      root.add(seat, back);
      mapColliders.push(seat, back);
      for (const [lx, lz] of [
        [-0.2, -0.2],
        [0.2, -0.2],
        [-0.2, 0.2],
        [0.2, 0.2],
      ] as [number, number][]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.44, 0.05), deskFrameMat);
        leg.position.set(lx, 0.22, lz);
        root.add(leg);
        mapColliders.push(leg);
      }
      addRotatedBoxCollider(p, 0.27, 0.27, 1.0);
      break;
    }
  }

  decorGroup.add(root);
}

function buildProps(): void {
  for (const p of activeMap.props) addProp(p);
}

// ---------- decorative details (no collision, bullets pass through) ----------

function buildDecor(): void {
  const half = getMapHalf();
  const INNER = half - 1; // inner face of the outer border walls
  const style = activeMap.style;

  if (style === 'jungle') {
    const positions = new Float32Array(900 * 3);
    for (let i = 0; i < positions.length; i += 3) {
      positions[i] = Math.random() * half * 2 - half;
      positions[i + 1] = Math.random() * 18;
      positions[i + 2] = Math.random() * half * 2 - half;
    }
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const material = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { time: { value: 0 } },
      vertexShader: `uniform float time; void main() { vec3 p = position; p.y = mod(p.y - time * 1.4, 18.0); p.x += sin(time + position.z) * 0.25; vec4 mv = modelViewMatrix * vec4(p, 1.0); gl_PointSize = clamp(35.0 / -mv.z, 1.5, 5.0); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `void main() { float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(0.9, 0.96, 1.0, smoothstep(0.5, 0.15, d)); }`,
    });
    const snow = new THREE.Points(geometry, material);
    snow.frustumCulled = false;
    snow.onBeforeRender = () => {
      material.uniforms['time']!.value = performance.now() / 1000;
    };
    snow.userData.snowfall = true;
    decorGroup.add(snow);
  }

  if (style !== 'jungle') {
    // Baseboard trim along the base of every wall, on both faces. Merged into one mesh.
    const TRIM_H = 0.14,
      TRIM_T = 0.03;
    const geos: THREE.BufferGeometry[] = [];
    for (const [x, z, w, d, y0 = 0] of walls) {
      if (y0 > 0.2) continue;
      const horizontal = w >= d;
      for (const s of [-1, 1]) {
        if (horizontal) {
          const zz = z + s * (d / 2 + TRIM_T / 2);
          if (Math.abs(zz) < half - 0.1)
            geos.push(new THREE.BoxGeometry(w, TRIM_H, TRIM_T).translate(x, TRIM_H / 2, zz));
        } else {
          const xx = x + s * (w / 2 + TRIM_T / 2);
          if (Math.abs(xx) < half - 0.1)
            geos.push(new THREE.BoxGeometry(TRIM_T, TRIM_H, d).translate(xx, TRIM_H / 2, z));
        }
      }
    }
    if (geos.length > 0)
      addMesh(decorGroup, mergeGeometries(geos), trimMat, { receiveShadow: true });
  }

  if (style === 'factory') {
    // Pipe runs along the four outer walls, with brackets. Merged by material. Decor.
    const greyGeos: THREE.BufferGeometry[] = [],
      rustGeos: THREE.BufferGeometry[] = [],
      bracketGeos: THREE.BufferGeometry[] = [];
    const span = 2 * INNER;
    const greyR = 0.07,
      greyY = 3.5,
      greyIn = 0.13;
    const rustR = 0.04,
      rustY = 3.8,
      rustIn = 0.1;
    const runs = [
      { axis: 'z', c: -INNER + greyIn }, // west
      { axis: 'z', c: INNER - greyIn }, // east
      { axis: 'x', c: -INNER + greyIn }, // north
      { axis: 'x', c: INNER - greyIn }, // south
    ];
    for (const { axis, c } of runs) {
      const along = axis === 'z';
      const g = new THREE.CylinderGeometry(greyR, greyR, span, 10);
      g.rotateX(along ? Math.PI / 2 : 0).rotateZ(along ? 0 : Math.PI / 2);
      greyGeos.push(
        g.translate(...((along ? [c, greyY, 0] : [0, greyY, c]) as [number, number, number])),
      );
      const r = new THREE.CylinderGeometry(rustR, rustR, span, 8);
      r.rotateX(along ? Math.PI / 2 : 0).rotateZ(along ? 0 : Math.PI / 2);
      const rc = c + (c < 0 ? greyIn - rustIn : -(greyIn - rustIn));
      rustGeos.push(
        r.translate(...((along ? [rc, rustY, 0] : [0, rustY, rc]) as [number, number, number])),
      );
      for (let t = -INNER + 2; t <= INNER - 2; t += 6) {
        const b = along
          ? new THREE.BoxGeometry(0.08, 0.3, 0.08).translate(c, greyY - 0.1, t)
          : new THREE.BoxGeometry(0.08, 0.3, 0.08).translate(t, greyY - 0.1, c);
        bracketGeos.push(b);
      }
    }
    addMesh(decorGroup, mergeGeometries(greyGeos), pipeMat, { decor: true, receiveShadow: true });
    addMesh(decorGroup, mergeGeometries(rustGeos), rustMat, { decor: true, receiveShadow: true });
    addMesh(decorGroup, mergeGeometries(bracketGeos), pipeMat, {
      decor: true,
      receiveShadow: true,
    });

    // Wall vents: a frame with a dark grille, merged into two meshes. Decor.
    const frameGeos: THREE.BufferGeometry[] = [],
      grilleGeos: THREE.BufferGeometry[] = [];
    const vents: [number, number, number, number, number][] = [
      [-22.95, 1.4, -12, 1, 0],
      [22.95, 1.4, 12, -1, 0],
      [-12, 1.4, -22.95, 0, 1],
      [12, 1.4, 22.95, 0, -1],
    ];
    for (const [x, y, z, dx, dz] of vents) {
      const xAxis = dx !== 0;
      frameGeos.push(
        (xAxis
          ? new THREE.BoxGeometry(0.05, 0.5, 0.7)
          : new THREE.BoxGeometry(0.7, 0.5, 0.05)
        ).translate(x + dx * 0.025, y, z + dz * 0.025),
      );
      grilleGeos.push(
        (xAxis
          ? new THREE.BoxGeometry(0.02, 0.4, 0.56)
          : new THREE.BoxGeometry(0.56, 0.4, 0.02)
        ).translate(x + dx * 0.05, y, z + dz * 0.05),
      );
    }
    addMesh(decorGroup, mergeGeometries(frameGeos), ventMat, { decor: true });
    addMesh(decorGroup, mergeGeometries(grilleGeos), slatMat, { decor: true });

    // Floor cable runs along the west and south walls. Merged. Decor.
    const a = new THREE.CylinderGeometry(0.025, 0.025, 44, 6)
      .rotateX(Math.PI / 2)
      .translate(-22.6, 0.025, 0);
    const b = new THREE.CylinderGeometry(0.025, 0.025, 44, 6)
      .rotateZ(Math.PI / 2)
      .translate(0, 0.025, 22.6);
    addMesh(decorGroup, mergeGeometries([a, b]), cableMat, { decor: true, receiveShadow: true });
  }

  // Wall lamps: not decor, part of the lit look on every quality level.
  const housingGeos: THREE.BufferGeometry[] = [],
    lensGeos: THREE.BufferGeometry[] = [];
  for (const { mount, dir } of LAMPS) {
    const xAxis = dir[0] !== 0;
    housingGeos.push(
      (xAxis
        ? new THREE.BoxGeometry(0.1, 0.36, 0.8)
        : new THREE.BoxGeometry(0.8, 0.36, 0.1)
      ).translate(mount[0], mount[1], mount[2]),
    );
    lensGeos.push(
      (xAxis
        ? new THREE.BoxGeometry(0.03, 0.26, 0.66)
        : new THREE.BoxGeometry(0.66, 0.26, 0.03)
      ).translate(mount[0] + dir[0] * 0.05, mount[1], mount[2] + dir[2] * 0.05),
    );
  }
  addMesh(decorGroup, mergeGeometries(housingGeos), housingMat);
  addMesh(decorGroup, mergeGeometries(lensGeos), lensMat);

  // Stains only on hard surfaces (factory floor / city concrete).
  if (style !== 'jungle') {
    const spots: [number, number, number][] = [
      [-16, -4, 3.2],
      [-4, 10, 2.6],
      [10, 6, 3.4],
      [-6, -18, 2.2],
      [16, 2, 2.8],
      [-18, 6, 2.4],
    ];
    const geosPerMat: THREE.BufferGeometry[][] = decalMats.map((): THREE.BufferGeometry[] => []);
    spots.forEach(([x, z, size]: [number, number, number], i: number) => {
      const geo = new THREE.PlaneGeometry(size, size)
        .rotateX(-Math.PI / 2)
        .rotateY(i * 1.7)
        .translate(x, 0.004, z);
      geosPerMat[i % decalMats.length]!.push(geo);
    });
    decalMats.forEach((mat, k) =>
      addMesh(decorGroup, mergeGeometries(geosPerMat[k]!), mat, { decor: true }),
    );
  }
}

// ---------- sky / atmosphere ----------

function applyAtmosphere(): void {
  const t = activeMap.theme;
  scene.fog?.color.setHex(t.fog);
  scene.traverse((o: THREE.Object3D) => {
    const mesh = o as THREE.Mesh;
    const mat = mesh.material as THREE.ShaderMaterial | undefined;
    if (!mat || !mat.isShaderMaterial) return;
    const u = mat.uniforms as Record<string, { value: THREE.Color }> | undefined;
    if (!u?.['uHorizon'] || !u['uZenith']) return;
    u['uHorizon'].value.setHex(t.skyHorizon);
    u['uZenith'].value.setHex(t.skyTop);
  });
}

// Build (or rebuild) the arena for `key`. Defaults to the persisted menu selection.
export function applyMap(key: MapKey = getSelectedMapKey()): void {
  activeMap = getMapDefinition(key);
  setNightLighting(activeMap.style === 'jungle');
  const half = getMapHalf();
  setLampRing(half);
  setArenaHalf(half);

  clearGlass();
  clearGroup(floorGroup);
  clearGroup(platformGroup);
  clearGroup(wallGroup);
  clearGroup(decorGroup);
  mapColliders.length = 0;
  walls.length = 0;
  propBoxes.length = 0;
  propCylinders.length = 0;

  for (const w of activeMap.walls) walls.push(w);

  floorMat.color.setHex(activeMap.theme.floor);
  wallMat.color.setHex(activeMap.theme.wall);
  hazardMat.color.setHex(activeMap.theme.accent);

  buildFloor();
  buildGroundOverlays();
  buildPlatforms();
  buildWalls();
  buildWindows();
  buildRails();
  buildDecor();
  buildProps();
  applyAtmosphere();

  // These groups contain only static map geometry. Keep their local transforms fixed while
  // retaining the individual meshes for frustum culling, shadows, and collision raycasts.
  for (const group of [floorGroup, platformGroup, wallGroup]) {
    group.traverse((object) => {
      object.updateMatrix();
      object.matrixAutoUpdate = false;
    });
  }

  applyQuality();
}

// Initial arena. Rebuilt when a solo run or multiplayer match starts.
applyMap(getSelectedMapKey());
