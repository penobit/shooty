import * as THREE from 'three';
import { afterEach, expect, it, vi } from 'vitest';

const floor = vi.hoisted(() => ({ height: 0 }));
vi.mock('../world/collision.ts', () => ({ getGroundHeight: () => floor.height }));
vi.mock('../core/scene.ts', () => ({ scene: { add: vi.fn(), remove: vi.fn() } }));
// The suite runs with isolate:false, so another file may already have loaded glass.ts
// against its own collision mock. Reload it so it binds to the floor mock above.
vi.resetModules();
const {
  buildFragments,
  blastGlass,
  clearGlass,
  createGlassPane,
  damageGlass,
  glassTargets,
  shatterGlassAt,
  updateGlass,
} = await import('./glass.ts');
import type { WindowDef } from '../maps/types.ts';

const windowDef: WindowDef = { x: 2, z: -4, length: 2, height: 1.2, y: 1.5, axis: 'x' };

it('explosions break nearby panes but not panes beyond their radius', () => {
  const near = createGlassPane(windowDef);
  const far = createGlassPane({ ...windowDef, x: 30 });
  const nearPane = near.children[0] as THREE.Mesh;
  const farPane = far.children[0] as THREE.Mesh;
  blastGlass(new THREE.Vector3(2, 1.5, -4), 8);
  expect(glassTargets).not.toContain(nearPane);
  expect(glassTargets).toContain(farPane);
});

it('does not break panes shielded from the blast by a floor or wall', () => {
  const visible = createGlassPane(windowDef);
  const blocked = createGlassPane({ ...windowDef, y: 5 });
  const visiblePane = visible.children[0] as THREE.Mesh;
  const blockedPane = blocked.children[0] as THREE.Mesh;
  blastGlass(new THREE.Vector3(2, 1.5, -4), 12, (_from, to) => to.y < 3);
  expect(glassTargets).not.toContain(visiblePane);
  expect(glassTargets).toContain(blockedPane);
});

it('breaks a window when its nearest edge is blocked but its center is visible', () => {
  const group = createGlassPane(windowDef);
  const pane = group.children[0] as THREE.Mesh;
  blastGlass(new THREE.Vector3(2, 0, -4), 12, (_from, to) => to.y > 1.4);
  expect(glassTargets).not.toContain(pane);
});

afterEach(() => {
  clearGlass();
  floor.height = 0;
});

it('shatters only the cells around a hit and keeps the rest of the pane', () => {
  const group = createGlassPane(windowDef);
  const pane = group.children[0] as THREE.Mesh;
  const point = new THREE.Vector3(windowDef.x, windowDef.y, windowDef.z);
  const vertexCount = () => pane.geometry.getAttribute('position').count;
  const before = vertexCount();

  expect(glassTargets).toContain(pane);
  expect(damageGlass(pane, point)).toBe(true);
  expect(damageGlass(pane, point)).toBe(true);
  expect(group.children).toContain(pane);
  expect(glassTargets).toContain(pane);
  expect(vertexCount()).toBeLessThan(before);
  expect(vertexCount()).toBeGreaterThan(0);
  expect(group.children.length).toBeGreaterThan(1);
});

it('shatters the whole pane once every part has been shot', () => {
  const group = createGlassPane(windowDef);
  const pane = group.children[0] as THREE.Mesh;
  for (let x = -0.95; x <= 0.95; x += 0.2)
    for (let y = -0.55; y <= 0.55; y += 0.2)
      damageGlass(pane, new THREE.Vector3(windowDef.x + x, windowDef.y + y, windowDef.z));
  expect(group.children).not.toContain(pane);
  expect(glassTargets).not.toContain(pane);
  expect(group.children.length).toBeGreaterThan(0);
});

it('drops the shards and removes them after a few seconds', () => {
  const scene = new THREE.Scene();
  const group = createGlassPane(windowDef);
  scene.add(group);
  const point = new THREE.Vector3(windowDef.x, windowDef.y, windowDef.z);
  shatterGlassAt(point.x, point.y, point.z);

  const shard = shardsOf(group)[0] as THREE.Mesh;
  const startY = shard.position.y;
  stepGlass(0.6);
  expect(shard.position.y).toBeLessThan(startY);

  updateGlass(10);
  expect(group.children).toHaveLength(0);
  expect(group.parent).toBeNull();
});

it('ignores objects that are not glass panes', () => {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  expect(damageGlass(mesh, new THREE.Vector3())).toBe(false);
});

function shatterPane(def: WindowDef, dir?: THREE.Vector3, at?: THREE.Vector3) {
  const scene = new THREE.Scene();
  const group = createGlassPane(def);
  scene.add(group);
  group.updateMatrixWorld(true);
  const point = at ?? new THREE.Vector3(def.x, def.y, def.z);
  shatterGlassAt(point.x, point.y, point.z, dir);
  return { group, scene };
}

function stepGlass(seconds: number): void {
  for (let t = 0; t < seconds; t += 0.02) updateGlass(0.02);
}

function shardsOf(group: THREE.Group): THREE.Object3D[] {
  return group.children.filter((c) => !glassTargets.includes(c as THREE.Mesh));
}

function worldCenter(group: THREE.Group, mesh: THREE.Object3D): THREE.Vector3 {
  return group.localToWorld(mesh.position.clone());
}

it('builds an irregular mosaic that covers the pane', () => {
  const fragments = buildFragments(2, 1.2);
  const area = (c: [number, number][]) => {
    let a = 0;
    for (let i = 0; i < c.length; i++) {
      const p = c[i]!;
      const q = c[(i + 1) % c.length]!;
      a += p[0] * q[1] - q[0] * p[1];
    }
    return Math.abs(a) / 2;
  };
  expect(fragments.reduce((sum, f) => sum + area(f), 0)).toBeCloseTo(2 * 1.2, 5);
  expect(fragments.every((f) => f.length === 3)).toBe(true);
  expect(new Set(fragments.map(area)).size).toBeGreaterThan(fragments.length / 2);
});

it('throws shards along the bullet direction, fastest near the impact', () => {
  const dir = new THREE.Vector3(0, 0, -1);
  const { group } = shatterPane(windowDef, dir);
  const before = shardsOf(group).map((c) => worldCenter(group, c));
  stepGlass(0.6);
  const moved = shardsOf(group).map((c, i) => worldCenter(group, c).sub(before[i]!));
  const forward = moved.filter((m) => m.z < -0.01).length;
  expect(forward).toBeGreaterThan(moved.length * 0.4);
  expect(moved.some((m) => m.z > 0.02)).toBe(false);
});

it('works for panes along z and still throws shards with the bullet', () => {
  const def: WindowDef = { ...windowDef, axis: 'z' };
  const { group } = shatterPane(def, new THREE.Vector3(1, 0, 0));
  const before = shardsOf(group).map((c) => worldCenter(group, c));
  stepGlass(0.6);
  const dx = shardsOf(group).map((c, i) => worldCenter(group, c).x - before[i]!.x);
  expect(dx.filter((x) => x > 0.01).length).toBeGreaterThan(dx.length * 0.4);
});

it('bounces shards on the real floor height and leaves them lying flat', () => {
  floor.height = 0.8;
  const def: WindowDef = { ...windowDef, y: 1.5 };
  const { group } = shatterPane(def, new THREE.Vector3(0, 0, -1));
  let lowest = Infinity;
  for (let t = 0; t < 100; t++) {
    updateGlass(0.02);
    for (const c of shardsOf(group)) lowest = Math.min(lowest, worldCenter(group, c).y);
  }
  expect(lowest).toBeGreaterThanOrEqual(0.8);
  expect(group.children.length).toBeGreaterThan(0);
  for (const c of shardsOf(group)) {
    const p = worldCenter(group, c);
    expect(p.y).toBeLessThan(0.8 + 0.08);
    const normal = new THREE.Vector3(0, 0, 1).applyQuaternion(
      c.getWorldQuaternion(new THREE.Quaternion()),
    );
    expect(Math.abs(normal.y)).toBeGreaterThan(0.98);
  }
});

it('shatters the pane containing a point and pushes the shards along dir', () => {
  const group = createGlassPane(windowDef);
  const pane = group.children[0] as THREE.Mesh;
  const dir = new THREE.Vector3(0, 0, -1);

  expect(shatterGlassAt(windowDef.x, windowDef.y, windowDef.z, dir)).toBe(true);
  expect(group.children).not.toContain(pane);
  expect(glassTargets).not.toContain(pane);
  expect(group.children.length).toBeGreaterThan(0);
  expect(shatterGlassAt(windowDef.x, windowDef.y, windowDef.z, dir)).toBe(false);
});

it('ignores points outside the window opening or far from the pane plane', () => {
  const group = createGlassPane(windowDef);
  const pane = group.children[0] as THREE.Mesh;

  expect(shatterGlassAt(windowDef.x + 1.5, windowDef.y, windowDef.z)).toBe(false);
  expect(shatterGlassAt(windowDef.x, windowDef.y + 1, windowDef.z)).toBe(false);
  expect(shatterGlassAt(windowDef.x, windowDef.y, windowDef.z + 1)).toBe(false);
  expect(group.children).toContain(pane);
});

it('matches panes on z-axis facades', () => {
  const def: WindowDef = { x: -3, z: 5, length: 2, height: 1, y: 1.5, axis: 'z' };
  const group = createGlassPane(def);
  expect(shatterGlassAt(def.x + 0.2, def.y, def.z + 0.8)).toBe(true);
  expect(group.children).not.toContain(group.children.find((c) => glassTargets.includes(c)));
});
