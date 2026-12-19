// Server-only counterpart of the map's collision and drop geometry. Each instance owns
// its map and raycast meshes; it never imports or mutates the browser's active map.
import * as THREE from 'three';
import { WALL_H } from '../js/config/constants.ts';
import { getPoseEyeY } from '../js/net/host-drop-geometry.ts';
import type { HostOptions } from '../js/net/host.ts';
import type { MapDefinition, PropDef, RampDef, SlabDef } from '../js/maps/definitions.ts';
import type { TeamId } from '../js/net/protocol.ts';

interface Rect {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}
interface Box extends Rect {
  y0: number;
  y1: number;
  noTop?: boolean;
}
interface Cylinder {
  x: number;
  z: number;
  radius: number;
  y0: number;
  y1: number;
}
const inside = (r: Rect, x: number, z: number): boolean =>
  x > r.minX && x < r.maxX && z > r.minZ && z < r.maxZ;
function subtract(r: Rect, o: Rect): Rect[] {
  const x0 = Math.max(r.minX, o.minX),
    x1 = Math.min(r.maxX, o.maxX);
  const z0 = Math.max(r.minZ, o.minZ),
    z1 = Math.min(r.maxZ, o.maxZ);
  if (x0 >= x1 || z0 >= z1) return [r];
  const result: Rect[] = [];
  if (r.minZ < z0) result.push({ ...r, maxZ: z0 });
  if (z1 < r.maxZ) result.push({ ...r, minZ: z1 });
  if (r.minX < x0) result.push({ minX: r.minX, maxX: x0, minZ: z0, maxZ: z1 });
  if (x1 < r.maxX) result.push({ minX: x1, maxX: r.maxX, minZ: z0, maxZ: z1 });
  return result;
}
function sections(s: SlabDef): Rect[] {
  let result: Rect[] = [
    {
      minX: s.x - s.width / 2,
      maxX: s.x + s.width / 2,
      minZ: s.z - s.depth / 2,
      maxZ: s.z + s.depth / 2,
    },
  ];
  for (const opening of s.openings ?? []) result = result.flatMap((r) => subtract(r, opening));
  return result;
}
function inSlab(s: SlabDef, x: number, z: number): boolean {
  return (
    inside(
      {
        minX: s.x - s.width / 2,
        maxX: s.x + s.width / 2,
        minZ: s.z - s.depth / 2,
        maxZ: s.z + s.depth / 2,
      },
      x,
      z,
    ) && !s.openings?.some((o) => inside(o, x, z))
  );
}
function rampHeight(r: RampDef, x: number, z: number): number {
  const t = r.axis === 'x' ? (x - r.minX) / (r.maxX - r.minX) : (z - r.minZ) / (r.maxZ - r.minZ);
  return r.yMin + (r.yMax - r.yMin) * Math.max(0, Math.min(1, r.reverse ? 1 - t : t));
}

export class RoomGeometry {
  private readonly boxes: Box[] = [];
  private readonly cylinders: Cylinder[] = [];
  private readonly meshes: THREE.Mesh[] = [];
  private readonly material = new THREE.MeshBasicMaterial();
  private readonly floorMaterial = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  constructor(private readonly map: MapDefinition) {
    for (const p of map.props) this.addProp(p);
    for (const r of map.rails ?? []) {
      const dx = r.x2 - r.x1,
        dz = r.z2 - r.z1,
        dy = r.y2 - r.y1;
      const length = Math.hypot(dx, dz);
      if (length < 0.01) continue;
      const count = Math.max(1, Math.ceil(length / 0.5));
      for (let i = 0; i < count; i++) {
        const a = i / count,
          b = (i + 1) / count;
        this.boxes.push({
          minX: Math.min(r.x1 + dx * a, r.x1 + dx * b) - 0.05,
          maxX: Math.max(r.x1 + dx * a, r.x1 + dx * b) + 0.05,
          minZ: Math.min(r.z1 + dz * a, r.z1 + dz * b) - 0.05,
          maxZ: Math.max(r.z1 + dz * a, r.z1 + dz * b) + 0.05,
          y0: Math.min(r.y1 + dy * a, r.y1 + dy * b),
          y1: Math.max(r.y1 + dy * a, r.y1 + dy * b) + 1,
          noTop: true,
        });
      }
    }
    for (const [x, z, w, d, y0 = 0, y1 = WALL_H + 4] of map.walls)
      if (y1 > y0) this.meshBox(x, (y0 + y1) / 2, z, w, y1 - y0, d);
    for (const s of map.slabs)
      for (const r of sections(s))
        this.meshBox(
          (r.minX + r.maxX) / 2,
          (s.base + s.top) / 2,
          (r.minZ + r.maxZ) / 2,
          r.maxX - r.minX,
          s.top - s.base,
          r.maxZ - r.minZ,
        );
    for (const r of map.ramps) this.addRampMeshes(r);
    const half = map.size / 2;
    let ground: Rect[] = [{ minX: -half, maxX: half, minZ: -half, maxZ: half }];
    for (const pit of map.pits) ground = ground.flatMap((r) => subtract(r, pit));
    for (const r of ground) {
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(r.maxX - r.minX, r.maxZ - r.minZ),
        this.floorMaterial,
      );
      mesh.rotation.x = -Math.PI / 2;
      mesh.position.set((r.minX + r.maxX) / 2, 0, (r.minZ + r.maxZ) / 2);
      mesh.updateMatrixWorld();
      this.meshes.push(mesh);
    }
    const outside = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), this.material);
    outside.rotation.x = -Math.PI / 2;
    outside.position.y = map.pits.length > 0 ? -6 : -0.02;
    outside.updateMatrixWorld();
    this.meshes.push(outside);
  }
  private meshBox(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    rotation = 0,
  ): void {
    if (w <= 0 || h <= 0 || d <= 0) return;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), this.material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = rotation;
    mesh.updateMatrixWorld();
    this.meshes.push(mesh);
  }
  private addProp(p: PropDef): void {
    const s = p.scale ?? 1,
      y = p.y ?? 0,
      rot = p.rot ?? 0;
    const sizes: Partial<Record<PropDef['kind'], [number, number]>> = {
      tree: [0.35, 2.8],
      rock: [1, 1.05],
      bush: [0.62, 0.85],
      streetlight: [0.2, 4.4],
      trashcan: [0.33, 1.03],
    };
    const cylinder = sizes[p.kind];
    if (cylinder)
      this.cylinders.push({
        x: p.x,
        z: p.z,
        radius: cylinder[0] * s,
        y0: y,
        y1: y + cylinder[1] * s,
      });
    const dims: Partial<Record<PropDef['kind'], [number, number, number]>> = {
      crate: [0.5, 0.5, 1],
      barrier: [1.1, 0.225, 1],
      desk: [1, 0.45, 0.76],
      chair: [0.27, 0.27, 1],
    };
    const box = dims[p.kind];
    if (box) {
      const angle = p.kind === 'crate' ? 0 : rot;
      const ex = (box[0] * Math.abs(Math.cos(angle)) + box[1] * Math.abs(Math.sin(angle))) * s;
      const ez = (box[0] * Math.abs(Math.sin(angle)) + box[1] * Math.abs(Math.cos(angle))) * s;
      this.boxes.push({
        minX: p.x - ex,
        maxX: p.x + ex,
        minZ: p.z - ez,
        maxZ: p.z + ez,
        y0: y,
        y1: y + box[2] * s,
      });
    }
    // Visibility is based on the renderer's actual prop meshes, not movement colliders.
    const root = new THREE.Group();
    root.position.set(p.x, y, p.z);
    root.rotation.y = rot;
    root.scale.setScalar(s);
    const add = (
      geometry: THREE.BufferGeometry,
      x: number,
      py: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1,
    ): void => {
      const mesh = new THREE.Mesh(geometry, this.material);
      mesh.position.set(x, py, z);
      mesh.scale.set(sx, sy, sz);
      root.add(mesh);
      this.meshes.push(mesh);
    };
    const b = (w: number, h: number, d: number, x: number, py: number, z: number): void =>
      add(new THREE.BoxGeometry(w, h, d), x, py, z);
    const c = (top: number, bottom: number, h: number, segments: number, py: number): void =>
      add(new THREE.CylinderGeometry(top, bottom, h, segments), 0, py, 0);
    switch (p.kind) {
      case 'tree':
        c(0.16, 0.26, 2.8, 7, 1.4);
        for (const [x, py, z, r] of [
          [0, 3.2, 0, 1.25],
          [-0.7, 2.8, 0.3, 0.9],
          [0.6, 2.9, -0.35, 0.85],
        ])
          add(new THREE.IcosahedronGeometry(r!, 0), x!, py!, z!);
        break;
      case 'rock':
        add(new THREE.IcosahedronGeometry(0.95, 0), 0, 0.55, 0, 1.25, 0.75, 1.05);
        break;
      case 'bush':
        add(new THREE.IcosahedronGeometry(0.55, 0), 0, 0.35, 0, 1.3, 0.8, 1.1);
        add(new THREE.IcosahedronGeometry(0.4, 0), 0.45, 0.5, 0.2);
        break;
      case 'crate':
        b(1, 1, 1, 0, 0.5, 0);
        break;
      case 'barrier':
        b(2.2, 1, 0.45, 0, 0.5, 0);
        break;
      case 'streetlight':
        c(0.08, 0.12, 4.4, 8, 2.2);
        b(1.1, 0.1, 0.1, 0.45, 4.3, 0);
        b(0.5, 0.16, 0.3, 0.9, 4.2, 0);
        break;
      case 'trashcan':
        c(0.3, 0.24, 0.86, 12, 0.43);
        c(0.33, 0.33, 0.08, 12, 0.88);
        c(0.26, 0.33, 0.12, 12, 0.97);
        break;
      case 'desk':
        b(2, 0.08, 0.9, 0, 0.72, 0);
        for (const x of [-0.9, 0.9]) for (const z of [-0.38, 0.38]) b(0.08, 0.7, 0.08, x, 0.35, z);
        b(0.55, 0.48, 0.78, 0.65, 0.4, 0);
        break;
      case 'chair':
        b(0.5, 0.07, 0.5, 0, 0.45, 0);
        b(0.5, 0.55, 0.07, 0, 0.73, -0.215);
        for (const x of [-0.2, 0.2]) for (const z of [-0.2, 0.2]) b(0.05, 0.44, 0.05, x, 0.22, z);
        break;
    }
    root.updateMatrixWorld(true);
  }
  private addRampMeshes(r: RampDef): void {
    const along = r.axis === 'x',
      length = along ? r.maxX - r.minX : r.maxZ - r.minZ,
      cross = along ? r.maxZ - r.minZ : r.maxX - r.minX;
    if (r.steps) {
      const count = Math.max(4, Math.ceil(Math.abs(r.yMax - r.yMin) / 0.2)),
        seg = length / count,
        base = Math.min(r.yMin, r.yMax) - 0.15;
      for (let i = 0; i < count; i++) {
        const top = r.yMin + ((r.yMax - r.yMin) * (i + 1)) / count;
        const coord = r.reverse
          ? (along ? r.maxX : r.maxZ) - seg * (i + 0.5)
          : (along ? r.minX : r.minZ) + seg * (i + 0.5);
        this.meshBox(
          along ? coord : (r.minX + r.maxX) / 2,
          (base + top) / 2,
          along ? (r.minZ + r.maxZ) / 2 : coord,
          along ? seg : cross,
          top - base,
          along ? cross : seg,
        );
      }
    } else {
      const angle = Math.atan2(Math.abs(r.yMax - r.yMin), length),
        thickness = 0.4;
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(along ? length : cross, thickness, along ? cross : length),
        this.material,
      );
      mesh.position.set(
        (r.minX + r.maxX) / 2,
        (r.yMin + r.yMax) / 2 - (Math.cos(angle) * thickness) / 2,
        (r.minZ + r.maxZ) / 2,
      );
      const rising = r.yMax >= r.yMin !== Boolean(r.reverse);
      if (along) mesh.rotation.z = rising ? angle : -angle;
      else mesh.rotation.x = rising ? -angle : angle;
      mesh.updateMatrixWorld();
      this.meshes.push(mesh);
    }
  }
  blocked(x: number, y: number, z: number, radius = 0.35): boolean {
    const head = y + 1.8;
    if (this.map.slabs.some((s) => inSlab(s, x, z) && y < s.top - 0.3 && head > s.base))
      return true;
    if (
      this.map.ramps.some(
        (r) =>
          x >= r.minX - radius &&
          x <= r.maxX + radius &&
          z >= r.minZ - radius &&
          z <= r.maxZ + radius &&
          y < rampHeight(r, x, z) - 0.35 &&
          head > Math.min(r.yMin, r.yMax) - 0.2,
      )
    )
      return true;
    if (
      this.boxes.some(
        (b) =>
          y < b.y1 - 0.3 &&
          head > b.y0 &&
          x > b.minX - radius &&
          x < b.maxX + radius &&
          z > b.minZ - radius &&
          z < b.maxZ + radius,
      )
    )
      return true;
    if (
      this.cylinders.some(
        (c) => y < c.y1 - 0.3 && head > c.y0 && Math.hypot(x - c.x, z - c.z) < c.radius + radius,
      )
    )
      return true;
    return this.map.walls.some(
      ([wx, wz, w, d, y0 = 0, y1 = WALL_H + 4]) =>
        y < y1 - 0.05 &&
        head > y0 &&
        Math.abs(x - wx) < w / 2 + radius &&
        Math.abs(z - wz) < d / 2 + radius,
    );
  }
  ground(x: number, z: number, y: number): number {
    let best = this.map.pits.some((p) => inside(p, x, z)) || y < -0.5 ? -Infinity : 0;
    const reach = y + 0.6;
    for (const s of this.map.slabs)
      if (s.top <= reach && s.top > best && inSlab(s, x, z)) best = s.top;
    for (const b of this.boxes)
      if (!b.noTop && b.y1 <= reach && b.y1 > best && inside(b, x, z)) best = b.y1;
    for (const c of this.cylinders)
      if (c.y1 <= reach && c.y1 > best && Math.hypot(x - c.x, z - c.z) <= c.radius) best = c.y1;
    for (const r of this.map.ramps)
      if (inside(r, x, z)) {
        const h = rampHeight(r, x, z);
        if (h <= reach && h > best) best = h;
      }
    for (const [wx, wz, w, d, , top = WALL_H + 4] of this.map.walls)
      if (top <= reach && top > best && Math.abs(x - wx) < w / 2 && Math.abs(z - wz) < d / 2)
        best = top;
    return best === -Infinity ? 0 : best;
  }
  options(): HostOptions {
    return {
      botBlocked: (x, y, z) => this.blocked(x, y, z),
      botGround: (x, z, y) => this.ground(x, z, y),
      teamSpawnFinder: (team: TeamId, random, index) => {
        const spots = this.map.teamSpawns?.[team];
        if (!spots?.length) return null;
        const start = Number.isFinite(index) ? Math.abs(Math.floor(index)) : 0,
          spread = start >= spots.length ? 1.2 : 0;
        for (let i = 0; i < spots.length; i++) {
          const p = spots[(start + i) % spots.length];
          if (!p) continue;
          const x = p.x + (spread ? (random() * 2 - 1) * spread : 0),
            z = p.z + (spread ? (random() * 2 - 1) * spread : 0);
          if (!this.blocked(x, 0, z, 0.6)) return { x, y: 0, z, yaw: p.yaw };
          const top = this.ground(x, z, 0);
          if (top > 0 && !this.blocked(x, top, z, 0.6)) return { x, y: top, z, yaw: p.yaw };
        }
        return null;
      },
      spawnFinder: (random) => {
        const span = this.map.size / 2 - 1.8;
        for (let i = 0; i < 200; i++) {
          const x = (random() * 2 - 1) * span,
            z = (random() * 2 - 1) * span;
          if (
            this.blocked(x, 0, z, 0.8) ||
            this.map.slabs.some((s) => s.top > 0.5 && inSlab(s, x, z)) ||
            this.map.ramps.some((r) => inside(r, x, z)) ||
            this.map.pits.some((p) => inside(p, x, z))
          )
            continue;
          return { x, y: 0, z, yaw: random() * Math.PI * 2 };
        }
        return null;
      },
      placeWeaponDrop: (pose, forward) => {
        let { x, z } = pose;
        if (forward) {
          const bound = this.map.size / 2 - 0.45;
          for (const distance of [0.35, 0.7, 1.05]) {
            const nx = Math.max(-bound, Math.min(bound, pose.x - Math.sin(pose.yaw) * distance)),
              nz = Math.max(-bound, Math.min(bound, pose.z - Math.cos(pose.yaw) * distance));
            if (this.blocked(nx, pose.y, nz, 0.22)) break;
            x = nx;
            z = nz;
          }
        }
        return { x, y: this.ground(x, z, pose.y) + 0.1, z, yaw: pose.yaw };
      },
      isWeaponDropVisible: (pose, drop) => {
        const origin = new THREE.Vector3(pose.x, getPoseEyeY(pose), pose.z),
          direction = new THREE.Vector3(drop.x, drop.y, drop.z).sub(origin),
          distance = direction.length();
        if (distance <= 0.025) return true;
        const ray = new THREE.Raycaster(origin, direction.normalize(), 0, distance - 0.025);
        return ray.intersectObjects(this.meshes, false).length === 0;
      },
    };
  }
}
