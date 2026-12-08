import * as THREE from 'three';
import type { WindowDef } from '../maps/types.ts';

// Breakable window panes. Bullets crack the glass on the first hits and shatter
// it into falling shards on the last one. Panes are hit targets but not world
// colliders, so movement, AI sight and bullets keep passing through windows.

interface Crack {
  u: number;
  v: number;
}

interface Shard {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  velocity: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
  groundY: number;
}

interface GlassPane {
  def: WindowDef;
  group: THREE.Group;
  pane: THREE.Mesh;
  overlay: THREE.Mesh | null;
  overlayMat: THREE.MeshBasicMaterial | null;
  texture: THREE.CanvasTexture | null;
  canvas: HTMLCanvasElement | null;
  hits: number;
  broken: boolean;
  shards: Shard[];
}

const MAX_HITS = 4;
const CRACK_SIZE = 256;
const SHARD_LIFE = 4.2;
const SHARD_FADE = 1.3;

const paneMat = new THREE.MeshStandardMaterial({
  color: 0x9fd4e8,
  roughness: 0.12,
  metalness: 0.35,
  transparent: true,
  opacity: 0.32,
  depthWrite: false,
  emissive: 0x223a4a,
  emissiveIntensity: 0.35,
  side: THREE.DoubleSide,
});

export const glassTargets: THREE.Object3D[] = [];
const panes: GlassPane[] = [];

function makeCrackCanvas(): {
  canvas: HTMLCanvasElement | null;
  texture: THREE.CanvasTexture | null;
} {
  if (typeof document === 'undefined') return { canvas: null, texture: null };
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = CRACK_SIZE;
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return { canvas, texture };
}

export function createGlassPane(def: WindowDef): THREE.Group {
  const group = new THREE.Group();
  group.position.set(def.x, def.y, def.z);
  if (def.axis === 'z') group.rotation.y = Math.PI / 2;

  const pane = new THREE.Mesh(new THREE.PlaneGeometry(def.length, def.height), paneMat);
  group.add(pane);

  const state: GlassPane = {
    def,
    group,
    pane,
    overlay: null,
    overlayMat: null,
    texture: null,
    canvas: null,
    hits: 0,
    broken: false,
    shards: [],
  };
  pane.userData.glassPane = state;
  panes.push(state);
  glassTargets.push(pane);
  return group;
}

function ensureCrackOverlay(glass: GlassPane): boolean {
  if (glass.canvas) return true;
  const { canvas, texture } = makeCrackCanvas();
  if (!canvas || !texture) return false;
  const overlayMat = new THREE.MeshBasicMaterial({
    map: texture,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -3,
  });
  const overlay = new THREE.Mesh(
    new THREE.PlaneGeometry(glass.def.length, glass.def.height),
    overlayMat,
  );
  overlay.position.z = 0.04;
  overlay.renderOrder = 2;
  glass.group.add(overlay);
  glass.canvas = canvas;
  glass.texture = texture;
  glass.overlayMat = overlayMat;
  glass.overlay = overlay;
  return true;
}

function drawCrack(glass: GlassPane, crack: Crack): void {
  if (!glass.canvas || !glass.texture) return;
  const ctx = glass.canvas.getContext('2d');
  if (!ctx) return;
  const cx = crack.u * CRACK_SIZE;
  const cy = crack.v * CRACK_SIZE;

  ctx.lineCap = 'round';
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = 'rgba(236, 248, 255, 0.9)';
  for (let i = 0; i < 9; i++) {
    let angle = (i / 9) * Math.PI * 2 + Math.random() * 0.35;
    let x = cx;
    let y = cy;
    ctx.beginPath();
    ctx.moveTo(x, y);
    const segments = 3 + Math.floor(Math.random() * 3);
    for (let s = 0; s < segments; s++) {
      const length = (7 + Math.random() * 22) * (1 - s * 0.16);
      x += Math.cos(angle) * length;
      y += Math.sin(angle) * length;
      angle += (Math.random() - 0.5) * 0.7;
      ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.95)';
  ctx.beginPath();
  ctx.arc(cx, cy, 2.4, 0, Math.PI * 2);
  ctx.fill();
  glass.texture.needsUpdate = true;
}

function removePaneFromTargets(pane: THREE.Mesh): void {
  const index = glassTargets.indexOf(pane);
  if (index !== -1) glassTargets.splice(index, 1);
}

function makeShardMaterial(): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: 0xbfe6f2,
    roughness: 0.1,
    metalness: 0.3,
    transparent: true,
    opacity: 0.8,
    side: THREE.DoubleSide,
    emissive: 0x223a4a,
    emissiveIntensity: 0.25,
  });
}

function addShard(glass: GlassPane, vertices: THREE.Vector3[], hitU: number): void {
  const geometry = new THREE.BufferGeometry().setFromPoints(vertices);
  geometry.computeVertexNormals();
  const material = makeShardMaterial();
  const mesh = new THREE.Mesh(geometry, material);
  const center = new THREE.Vector3();
  for (const v of vertices) center.add(v);
  center.multiplyScalar(1 / vertices.length);
  mesh.position.copy(center);
  positionShardVertices(geometry, center);
  const { length } = glass.def;
  const shard: Shard = {
    mesh,
    velocity: new THREE.Vector3(
      ((center.x / length - (hitU - 0.5)) * 1.8 + (Math.random() - 0.5) * 0.4) * 0.7,
      0.15 + Math.random() * 0.7,
      (Math.random() < 0.5 ? -1 : 1) * (0.2 + Math.random() * 0.45),
    ),
    spin: new THREE.Vector3(
      (Math.random() - 0.5) * 5,
      (Math.random() - 0.5) * 5,
      (Math.random() - 0.5) * 5,
    ),
    life: SHARD_LIFE + Math.random() * 1.6,
    groundY: -glass.def.y + 0.03,
  };
  glass.group.add(mesh);
  glass.shards.push(shard);
}

function positionShardVertices(geometry: THREE.BufferGeometry, center: THREE.Vector3): void {
  const position = geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < position.count; i++)
    position.setXYZ(
      i,
      position.getX(i) - center.x,
      position.getY(i) - center.y,
      position.getZ(i) - center.z,
    );
  position.needsUpdate = true;
  geometry.computeBoundingSphere();
}

function shatter(glass: GlassPane, hitU: number): void {
  glass.broken = true;
  removePaneFromTargets(glass.pane);
  glass.group.remove(glass.pane);
  glass.pane.geometry.dispose();
  // Clear the geometry so pellets from the same shot pass through the opening.
  glass.pane.geometry = new THREE.BufferGeometry();
  if (glass.overlay && glass.overlayMat) {
    glass.group.remove(glass.overlay);
    glass.overlay.geometry.dispose();
    glass.overlayMat.dispose();
    glass.texture?.dispose();
  }

  // Crack the pane into a rough grid of triangles before it falls apart.
  const cols = 4;
  const rows = 3;
  const { length, height } = glass.def;
  const stepX = length / cols;
  const stepY = height / rows;
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const x0 = -length / 2 + col * stepX;
      const x1 = x0 + stepX;
      const y0 = -height / 2 + row * stepY;
      const y1 = y0 + stepY;
      const j = () => (Math.random() - 0.5) * 0.22;
      const a = new THREE.Vector3(x0 + j(), y0 + j(), j() * 0.05);
      const b = new THREE.Vector3(x1 + j(), y0 + j(), j() * 0.05);
      const c = new THREE.Vector3(x1 + j(), y1 + j(), j() * 0.05);
      const d = new THREE.Vector3(x0 + j(), y1 + j(), j() * 0.05);
      addShard(glass, [a, b, c], hitU);
      addShard(glass, [a, c, d], hitU);
    }
  }
}

// Returns true when the shot hit a glass pane (and was consumed by it).
export function damageGlass(object: THREE.Object3D, point: THREE.Vector3): boolean {
  const glass = object.userData.glassPane as GlassPane | undefined;
  if (!glass || glass.broken) return false;
  glass.group.updateWorldMatrix(true, false);
  const local = glass.group.worldToLocal(point.clone());
  // Plane local +x maps to world -z when the facade runs along z.
  const across = glass.def.axis === 'z' ? -local.x : local.x;
  const u = Math.max(0, Math.min(1, across / glass.def.length + 0.5));
  const v = Math.max(0, Math.min(1, 0.5 - local.y / glass.def.height));
  glass.hits++;
  if (glass.hits < MAX_HITS) {
    if (ensureCrackOverlay(glass)) drawCrack(glass, { u, v });
    return true;
  }
  shatter(glass, u);
  return true;
}

export function updateGlass(dt: number): void {
  for (let i = panes.length - 1; i >= 0; i--) {
    const glass = panes[i]!;
    for (let s = glass.shards.length - 1; s >= 0; s--) {
      const shard = glass.shards[s]!;
      shard.life -= dt;
      if (shard.life <= 0) {
        glass.group.remove(shard.mesh);
        shard.mesh.geometry.dispose();
        shard.mesh.material.dispose();
        glass.shards.splice(s, 1);
        continue;
      }
      shard.velocity.y -= 9.8 * dt;
      shard.mesh.position.addScaledVector(shard.velocity, dt);
      if (shard.mesh.position.y <= shard.groundY) {
        shard.mesh.position.y = shard.groundY;
        shard.velocity.set(0, 0, 0);
        shard.spin.set(0, 0, 0);
      }
      shard.mesh.rotation.x += shard.spin.x * dt;
      shard.mesh.rotation.y += shard.spin.y * dt;
      shard.mesh.rotation.z += shard.spin.z * dt;
      shard.mesh.material.opacity = 0.8 * Math.max(0, Math.min(1, shard.life / SHARD_FADE));
    }

    if (glass.broken && glass.shards.length === 0) {
      glass.group.parent?.remove(glass.group);
      panes.splice(i, 1);
    }
  }
}

export function clearGlass(): void {
  for (const glass of panes) {
    glass.group.parent?.remove(glass.group);
    glass.pane.geometry.dispose();
    if (glass.overlay && glass.overlayMat) {
      glass.overlay.geometry.dispose();
      glass.overlayMat.dispose();
      glass.texture?.dispose();
    }
    for (const shard of glass.shards) {
      shard.mesh.geometry.dispose();
      shard.mesh.material.dispose();
    }
  }
  panes.length = 0;
  glassTargets.length = 0;
}
