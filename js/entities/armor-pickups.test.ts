import { expect, it } from 'vitest';
import * as THREE from 'three';
import { createArmorPickupMesh } from './armor-pickups.ts';

it('builds a complete plate with front, back, ridges and rim', () => {
  const plate = createArmorPickupMesh();
  expect(plate).toBeInstanceOf(THREE.Group);
  expect(plate.children).toHaveLength(7);
  expect(plate.children[1]?.position.z).toBeGreaterThan(0);
  expect(plate.children[2]?.position.z).toBeLessThan(0);
  expect(plate.children.slice(3, 6).map((child) => child.position.y)).toEqual([-0.07, 0, 0.07]);
});
