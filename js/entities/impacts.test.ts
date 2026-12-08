import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';
vi.mock('../core/scene.ts', () => ({ scene: new THREE.Scene() }));
import { scene } from '../core/scene.ts';
import { clearImpacts, impacts, spawnImpact } from './impacts.ts';

afterEach(clearImpacts);

it('adds an impact at the hit point and clears it from the scene', () => {
  const point = new THREE.Vector3(1, 2, 3);
  const normal = new THREE.Vector3(0, 1, 0);
  spawnImpact(point, normal);
  expect(impacts).toHaveLength(1);
  expect(impacts[0]?.mesh.position).toEqual(point);
  expect(impacts[0]?.life).toBe(0.3);
  expect(impacts[0]?.normal).toBe(normal);
  expect(scene.children).toContain(impacts[0]?.mesh);
  const mesh = impacts[0]?.mesh;
  clearImpacts();
  expect(impacts).toHaveLength(0);
  expect(scene.children).not.toContain(mesh);
});
