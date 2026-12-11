import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
vi.mock('../core/scene.ts', () => ({ scene: new THREE.Scene() }));
import { scene } from '../core/scene.ts';
import {
  clearImpacts,
  DECAL_CAP,
  decals,
  impacts,
  PARTICLE_POOL_SIZE,
  reflectedVelocity,
  spawnImpact,
} from './impacts.ts';

afterEach(clearImpacts);

const up = new THREE.Vector3(0, 1, 0);

describe('impacts', () => {
  it('spawns flash, sparks and dust plus a decal for a world hit, and clears them', () => {
    spawnImpact(new THREE.Vector3(1, 2, 3), up);
    const kinds = impacts.map((i) => i.kind);
    expect(kinds).toContain('flash');
    expect(kinds.filter((k) => k === 'spark').length).toBeGreaterThanOrEqual(2);
    expect(kinds).toContain('dust');
    expect(decals).toHaveLength(1);
    expect(decals[0]!.mesh.position.y).toBeCloseTo(2.01);
    const meshes = [...impacts.map((i) => i.mesh), decals[0]!.mesh];
    // isolate:false can hand this module another file's scene mock, so check parents.
    for (const m of meshes) expect(m.parent).not.toBeNull();
    clearImpacts();
    expect(impacts).toHaveLength(0);
    expect(decals).toHaveLength(0);
    for (const m of meshes) expect(m.parent).toBeNull();
  });

  it('reflects sparks around the surface normal', () => {
    const out = new THREE.Vector3();
    const dir = new THREE.Vector3(1, -1, 0).normalize();
    for (let i = 0; i < 20; i++) {
      reflectedVelocity(dir, up, 5, 0, out);
      expect(out.y).toBeGreaterThan(0);
      expect(out.x).toBeGreaterThan(0);
      expect(out.length()).toBeCloseTo(5);
    }
  });

  it('flesh hits make blood without a decal; glass hits make glints', () => {
    spawnImpact(new THREE.Vector3(), up, { kind: 'flesh', dir: new THREE.Vector3(0, 0, -1) });
    expect(impacts.length).toBeGreaterThanOrEqual(4);
    expect(impacts.every((i) => i.kind === 'blood')).toBe(true);
    expect(decals).toHaveLength(0);
    clearImpacts();
    spawnImpact(new THREE.Vector3(), up, { kind: 'glass' });
    expect(impacts.every((i) => i.kind === 'glass')).toBe(true);
    expect(decals).toHaveLength(0);
  });

  it('keeps the particle pool and decals within their caps and recycles the oldest', () => {
    const first = (spawnImpact(new THREE.Vector3(), up), decals[0]!);
    for (let i = 1; i < 400; i++) spawnImpact(new THREE.Vector3(i, 0, 0), up);
    expect(impacts.length).toBeLessThanOrEqual(PARTICLE_POOL_SIZE);
    expect(decals).toHaveLength(DECAL_CAP);
    // the oldest decal object was reused for a newer hit
    expect(first.mesh.position.x).toBeGreaterThan(0);
    const children = scene.children.length;
    for (let i = 0; i < 100; i++) spawnImpact(new THREE.Vector3(), up);
    expect(scene.children.length).toBe(children);
  });
});
