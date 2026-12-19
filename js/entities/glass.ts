import * as THREE from 'three';
import type { WindowDef } from '../maps/types.ts';
import { getGroundHeight } from '../world/collision.ts';
import { spawnImpact } from './impacts.ts';

// Breakable window panes. A pane is a mosaic of irregular glass fragments; a bullet
// shatters only the fragments around the impact into falling shards and the rest stays
// in place until it is shot too. Panes are hit targets but not world colliders, so movement, AI sight and
// bullets keep passing through windows.

interface Shard {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  // World-space state; the mesh (a child of the pane group) is derived from it each frame.
  pos: THREE.Vector3;
  velocity: THREE.Vector3;
  quat: THREE.Quaternion;
  spin: THREE.Vector3;
  radius: number;
  delay: number;
  life: number;
  grounded: boolean;
  resting: boolean;
}

interface GlassPane {
  def: WindowDef;
  group: THREE.Group;
  pane: THREE.Mesh;
  fragments: Point2[][];
  alive: boolean[];
  broken: boolean;
  shards: Shard[];
}

const FRAGMENT_SIZE = 0.28;
// Fragments whose center is closer than this (with a random ragged edge) to the impact shatter.
const BREAK_RADIUS = 0.32;
const SHARD_LIFE = 4.2;
const SHARD_FADE = 1.3;
export const GLASS_GRAVITY = 18;
const RESTITUTION = 0.25;
const SHARD_REST_OFFSET = 0.012;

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

export function createGlassPane(def: WindowDef): THREE.Group {
  const group = new THREE.Group();
  group.position.set(def.x, def.y, def.z);
  if (def.axis === 'z') group.rotation.y = Math.PI / 2;

  const fragments = buildFragments(def.length, def.height);
  const pane = new THREE.Mesh(new THREE.BufferGeometry(), paneMat);
  group.add(pane);

  const state: GlassPane = {
    def,
    group,
    pane,
    fragments,
    alive: new Array<boolean>(fragments.length).fill(true),
    broken: false,
    shards: [],
  };
  rebuildPaneGeometry(state);
  pane.userData.glassPane = state;
  panes.push(state);
  glassTargets.push(pane);
  return group;
}

/**
 * Irregular mosaic covering the pane: a jittered vertex grid whose cells are split into
 * triangles along a random diagonal, so no fragment is an axis-aligned rectangle.
 */
export function buildFragments(length: number, height: number): Point2[][] {
  const cols = Math.max(1, Math.round(length / FRAGMENT_SIZE));
  const rows = Math.max(1, Math.round(height / FRAGMENT_SIZE));
  const cw = length / cols;
  const ch = height / rows;
  const grid: Point2[][] = [];
  for (let r = 0; r <= rows; r++) {
    const line: Point2[] = [];
    for (let c = 0; c <= cols; c++) {
      let x = -length / 2 + c * cw;
      let y = -height / 2 + r * ch;
      // the outline stays on the frame; inner vertices wander
      if (c > 0 && c < cols) x += (Math.random() - 0.5) * cw * 0.7;
      if (r > 0 && r < rows) y += (Math.random() - 0.5) * ch * 0.7;
      line.push([x, y]);
    }
    grid.push(line);
  }
  const out: Point2[][] = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = grid[r]![c]!;
      const b = grid[r]![c + 1]!;
      const d = grid[r + 1]![c + 1]!;
      const e = grid[r + 1]![c]!;
      if (Math.random() < 0.5) out.push([a, b, d], [a, d, e]);
      else out.push([a, b, e], [b, d, e]);
    }
  }
  return out;
}

function rebuildPaneGeometry(glass: GlassPane): void {
  const positions: number[] = [];
  glass.alive.forEach((alive, index) => {
    if (!alive) return;
    for (const p of glass.fragments[index]!) positions.push(p[0], p[1], 0);
  });
  glass.pane.geometry.dispose();
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(
      Array.from({ length: positions.length }, (_, i) => (i % 3 === 2 ? 1 : 0)),
      3,
    ),
  );
  glass.pane.geometry = geometry;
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

const UP = new THREE.Vector3(0, 1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();

type Point2 = [number, number];

function polygonPoints(points: Point2[]): THREE.Vector3[] {
  // fan triangulation
  const out: THREE.Vector3[] = [];
  for (let i = 1; i < points.length - 1; i++) {
    for (const p of [points[0]!, points[i]!, points[i + 1]!])
      out.push(new THREE.Vector3(p[0], p[1], 0));
  }
  return out;
}

function addShard(
  glass: GlassPane,
  cell: Point2[],
  hit: THREE.Vector3,
  dir: THREE.Vector3,
  maxDist: number,
): void {
  const vertices = polygonPoints(cell);
  const center = new THREE.Vector3();
  for (const p of cell) {
    center.x += p[0] / cell.length;
    center.y += p[1] / cell.length;
  }
  let radius = 0;
  for (const v of vertices) {
    v.sub(center);
    radius = Math.max(radius, Math.hypot(v.x, v.y));
  }
  const geometry = new THREE.BufferGeometry().setFromPoints(vertices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh = new THREE.Mesh(geometry, makeShardMaterial());
  mesh.position.copy(center);

  glass.group.updateWorldMatrix(true, false);
  const pos = glass.group.localToWorld(center.clone());
  const groupQuat = glass.group.getWorldQuaternion(new THREE.Quaternion());
  const hitLocal = new THREE.Vector3(hit.x, hit.y, 0);
  const dist = Math.hypot(center.x - hitLocal.x, center.y - hitLocal.y);
  const d = Math.min(1, dist / maxDist);

  // away from the impact within the pane plane, in world space
  const radial = tmpA.set(center.x - hitLocal.x, center.y - hitLocal.y, 0).normalize();
  radial.applyQuaternion(groupQuat);
  const speed = 0.4 + 6.5 * Math.pow(1 - d, 2);
  const velocity = dir.clone().multiplyScalar(speed);
  velocity.addScaledVector(radial, (0.15 + 0.6 * (1 - d)) * (0.5 + Math.random()));
  velocity.x += (Math.random() - 0.5) * 0.3;
  velocity.y += (Math.random() - 0.5) * 0.3;
  velocity.z += (Math.random() - 0.5) * 0.3;

  const spinMag = 1 + speed * 1.1;
  const spin = new THREE.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5)
    .normalize()
    .multiplyScalar(spinMag);

  // outer shards stay in the frame a moment, so the pane collapses progressively
  const delay = d > 0.4 ? Math.random() * 0.5 * d : 0;
  glass.group.add(mesh);
  glass.shards.push({
    mesh,
    pos,
    velocity,
    quat: groupQuat,
    spin,
    radius: Math.min(radius, 0.3),
    delay,
    life: SHARD_LIFE + Math.random() * 1.6,
    grounded: false,
    resting: false,
  });
}

function shatter(
  glass: GlassPane,
  hitLocal: THREE.Vector3,
  dir: THREE.Vector3 | undefined,
  radius: number,
): void {
  const { length, height } = glass.def;
  const hx = Math.max(-length / 2, Math.min(length / 2, hitLocal.x));
  const hy = Math.max(-height / 2, Math.min(height / 2, hitLocal.y));

  const broken: number[] = [];
  glass.alive.forEach((alive, index) => {
    if (!alive) return;
    const frag = glass.fragments[index]!;
    const cx = (frag[0]![0] + frag[1]![0] + frag[2]![0]) / 3;
    const cy = (frag[0]![1] + frag[1]![1] + frag[2]![1]) / 3;
    const reach = Number.isFinite(radius) ? radius * (0.55 + Math.random() * 0.7) : radius;
    if (Math.hypot(cx - hx, cy - hy) <= reach) broken.push(index);
  });
  if (broken.length === 0) return;
  for (const index of broken) glass.alive[index] = false;

  if (!glass.alive.some(Boolean)) {
    glass.broken = true;
    removePaneFromTargets(glass.pane);
    glass.group.remove(glass.pane);
    glass.pane.geometry.dispose();
    // Clear the geometry so pellets from the same shot pass through the opening.
    glass.pane.geometry = new THREE.BufferGeometry();
  } else {
    rebuildPaneGeometry(glass);
  }

  glass.group.updateWorldMatrix(true, false);
  const groupQuat = glass.group.getWorldQuaternion(new THREE.Quaternion());
  const paneNormal = new THREE.Vector3(0, 0, 1).applyQuaternion(groupQuat);
  // shards travel toward the side the bullet is heading to
  const travel = dir
    ? dir.clone().normalize()
    : paneNormal.clone().multiplyScalar(Math.random() < 0.5 ? -1 : 1);
  const side = Math.sign(travel.dot(paneNormal)) || 1;
  if (Math.abs(travel.dot(paneNormal)) < 0.4)
    travel.addScaledVector(paneNormal, side * 0.4).normalize();

  const hit = new THREE.Vector3(hx, hy, 0);
  const maxDist = Number.isFinite(radius)
    ? Math.max(radius * 2, 0.5)
    : Math.max(Math.hypot(length, height) * 0.5, 0.5);
  const cells: Point2[][] = [];
  for (const index of broken) {
    const frag = glass.fragments[index]!;
    const cx = (frag[0]![0] + frag[1]![0] + frag[2]![0]) / 3;
    const cy = (frag[0]![1] + frag[1]![1] + frag[2]![1]) / 3;
    if (Number.isFinite(radius) && Math.hypot(cx - hx, cy - hy) < radius * 0.5) {
      // near the impact the glass pulverizes into smaller splinters
      const m: Point2 = [cx, cy];
      cells.push([frag[0]!, frag[1]!, m], [frag[1]!, frag[2]!, m], [frag[2]!, frag[0]!, m]);
    } else cells.push(frag);
  }
  for (const cell of cells) addShard(glass, cell, hit, travel, maxDist);

  const hitWorld = glass.group.localToWorld(hit.clone());
  spawnImpact(hitWorld, paneNormal.clone().multiplyScalar(-side), { kind: 'glass', dir: travel });
  spawnImpact(hitWorld, paneNormal.clone().multiplyScalar(-side), { kind: 'glass', dir: travel });
}

// Returns true when the shot hit a glass pane (and was consumed by it).
export function damageGlass(
  object: THREE.Object3D,
  point: THREE.Vector3,
  dir?: THREE.Vector3,
): boolean {
  const glass = object.userData.glassPane as GlassPane | undefined;
  if (!glass || glass.broken) return false;
  glass.group.updateWorldMatrix(true, false);
  shatter(glass, glass.group.worldToLocal(point.clone()), dir, BREAK_RADIUS);
  return true;
}

/** Shatter each pane intersecting a spherical blast, leaving distant panes untouched. */
export function blastGlass(
  center: THREE.Vector3,
  radius: number,
  visible: (from: THREE.Vector3, to: THREE.Vector3) => boolean = () => true,
): void {
  if (!(radius > 0)) return;
  for (const glass of panes) {
    if (glass.broken) continue;
    glass.group.updateWorldMatrix(true, false);
    const local = glass.group.worldToLocal(center.clone());
    const closestX = THREE.MathUtils.clamp(local.x, -glass.def.length / 2, glass.def.length / 2);
    const closestY = THREE.MathUtils.clamp(local.y, -glass.def.height / 2, glass.def.height / 2);
    const distance = Math.hypot(local.x - closestX, local.y - closestY, local.z);
    if (distance > radius) continue;
    const planarRadius = Math.sqrt(Math.max(0, radius * radius - local.z * local.z));
    const candidates = [
      new THREE.Vector3(closestX, closestY, 0),
      new THREE.Vector3(0, 0, 0),
      new THREE.Vector3(-glass.def.length * 0.3, 0, 0),
      new THREE.Vector3(glass.def.length * 0.3, 0, 0),
      new THREE.Vector3(0, -glass.def.height * 0.3, 0),
      new THREE.Vector3(0, glass.def.height * 0.3, 0),
    ];
    const hit = candidates.find((candidate) => {
      const worldPoint = glass.group.localToWorld(candidate.clone());
      return center.distanceTo(worldPoint) <= radius && visible(center, worldPoint);
    });
    if (!hit) continue;
    const worldHit = glass.group.localToWorld(hit.clone());
    shatter(glass, hit, worldHit.sub(center).normalize(), planarRadius);
  }
}

function stepShard(shard: Shard, dt: number): void {
  if (shard.delay > 0) {
    shard.delay -= dt;
    return;
  }
  if (shard.resting) return;
  const { pos, velocity, quat, spin } = shard;

  if (!shard.grounded) {
    velocity.y -= GLASS_GRAVITY * dt;
    pos.addScaledVector(velocity, dt);
    const w = spin.length();
    if (w > 1e-4) {
      tmpQ.setFromAxisAngle(tmpB.copy(spin).divideScalar(w), w * dt);
      quat.premultiply(tmpQ).normalize();
    }
    spin.multiplyScalar(Math.exp(-0.3 * dt));
  } else {
    pos.addScaledVector(velocity, dt);
  }

  const normalY = tmpA.set(0, 0, 1).applyQuaternion(quat).y;
  const offset = SHARD_REST_OFFSET + shard.radius * Math.sqrt(Math.max(0, 1 - normalY * normalY));
  const ground = getGroundHeight(pos.x, pos.z, pos.y) + offset;
  if (pos.y <= ground) {
    pos.y = ground;
    if (!shard.grounded && velocity.y < -0.8) {
      velocity.y *= -RESTITUTION;
      velocity.x *= 0.6;
      velocity.z *= 0.6;
      spin.multiplyScalar(0.6);
      spin.x += (Math.random() - 0.5) * 2;
      spin.z += (Math.random() - 0.5) * 2;
    } else {
      shard.grounded = true;
      velocity.y = 0;
    }
  } else if (shard.grounded) {
    // slid off an edge
    shard.grounded = false;
  }

  if (shard.grounded) {
    // friction slides it to a stop, then it lies flat
    const speed = Math.hypot(velocity.x, velocity.z);
    const slow = Math.min(speed, 7 * dt);
    if (speed > 1e-4) {
      velocity.x -= (velocity.x / speed) * slow;
      velocity.z -= (velocity.z / speed) * slow;
    }
    spin.multiplyScalar(Math.exp(-8 * dt));
    const n = tmpA.set(0, 0, 1).applyQuaternion(quat);
    const target = UP.clone().multiplyScalar(n.y >= 0 ? 1 : -1);
    tmpQ.setFromUnitVectors(n, target).multiply(quat);
    quat.slerp(tmpQ, 1 - Math.exp(-10 * dt));
    if (speed < 0.03 && Math.abs(1 - Math.abs(n.y)) < 1e-3) {
      velocity.set(0, 0, 0);
      shard.resting = true;
    }
  }
}

function syncShardMesh(glass: GlassPane, shard: Shard, parentInverse: THREE.Quaternion): void {
  shard.mesh.position.copy(shard.pos);
  glass.group.worldToLocal(shard.mesh.position);
  shard.mesh.quaternion.copy(parentInverse).multiply(shard.quat);
}

/**
 * Shatter the intact pane (if any) whose window opening contains the point,
 * e.g. when a player climbs through it. `dir` is the travel direction used to
 * push the shards. Returns true when a pane was shattered.
 */
export function shatterGlassAt(x: number, y: number, z: number, dir?: THREE.Vector3): boolean {
  for (const glass of panes) {
    if (glass.broken) continue;
    glass.group.updateWorldMatrix(true, false);
    const local = glass.group.worldToLocal(new THREE.Vector3(x, y, z));
    if (
      Math.abs(local.x) > glass.def.length / 2 ||
      Math.abs(local.y) > glass.def.height / 2 ||
      Math.abs(local.z) > 0.6
    )
      continue;
    local.z = 0;
    shatter(glass, local, dir, Infinity);
    return true;
  }
  return false;
}

export function updateGlass(dt: number): void {
  const inverse = new THREE.Quaternion();
  for (let i = panes.length - 1; i >= 0; i--) {
    const glass = panes[i]!;
    if (glass.shards.length > 0) {
      glass.group.updateWorldMatrix(true, false);
      glass.group.getWorldQuaternion(inverse).invert();
    }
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
      stepShard(shard, dt);
      syncShardMesh(glass, shard, inverse);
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
    for (const shard of glass.shards) {
      shard.mesh.geometry.dispose();
      shard.mesh.material.dispose();
    }
  }
  panes.length = 0;
  glassTargets.length = 0;
}
