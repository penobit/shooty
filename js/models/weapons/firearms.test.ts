import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildFirearmModel } from './firearms.ts';

vi.mock('../../weapons/definitions.ts', () => ({
  WEAPONS: new Proxy(
    {},
    {
      get: () => ({ presentation: { restPosition: { x: 0, y: 0, z: 0 } } }),
    },
  ),
}));

vi.mock('./weapon-materials.ts', () => {
  const material = new THREE.MeshStandardMaterial();
  return {
    getWeaponMaterials: () => ({
      steel: material,
      blackSteel: material,
      polymer: material,
      polymerLite: material,
      grip: material,
      rubber: material,
      mag: material,
      dark: material,
      skin: material,
      sleeve: material,
    }),
  };
});

describe('pistol frames', () => {
  it.each(['glock', 'usp', 'p228', 'elites', 'fiveseven'] as const)(
    'connects the grip and slide on every %s world model',
    (key) => {
      const model = buildFirearmModel(key, false);
      const frames: THREE.Object3D[] = [];
      model.traverse((part) => {
        if (part.name === 'pistolFrame') frames.push(part);
      });
      expect(frames).toHaveLength(key === 'elites' ? 2 : 1);
      for (const frame of frames) {
        const bounds = new THREE.Box3().setFromObject(frame);
        expect(bounds.max.y).toBeGreaterThan(0);
        expect(bounds.min.y).toBeLessThan(-0.05);
        const receiver = frame.parent?.children.find(
          (child) => child instanceof THREE.Group && child.children.length === 2,
        );
        expect(receiver).toBeDefined();
        const slide = new THREE.Box3().setFromObject(receiver!.children[0]!);
        const rail = new THREE.Box3().setFromObject(receiver!.children[1]!);
        expect(rail.max.y).toBeGreaterThan(slide.min.y);
        expect(rail.max.y - rail.min.y).toBeCloseTo(0.031);
      }
    },
  );
});
