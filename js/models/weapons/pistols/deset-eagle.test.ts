import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildPistol } from './deset-eagle.ts';

vi.mock('../../../weapons/definitions.ts', () => ({
  WEAPONS: { pistol: { presentation: { restPosition: { x: 0, y: 0, z: 0 } } } },
}));

vi.mock('../weapon-materials.ts', () => {
  const material = new THREE.MeshStandardMaterial();
  return {
    getWeaponMaterials: () => ({
      steel: material,
      blackSteel: material,
      polymer: material,
      grip: material,
      mag: material,
      dark: material,
      skin: material,
      sleeve: material,
    }),
  };
});

it('seats both magazines flush with the grip', () => {
  const pistol = buildPistol();
  const grip = pistol.getObjectByName('pistolGrip');
  expect(grip).toBeDefined();
  const gripBottom = new THREE.Box3().setFromObject(grip!).min.y;
  for (const magazine of [pistol.userData.mag, pistol.userData.newMag] as THREE.Object3D[]) {
    const bottom = new THREE.Box3().setFromObject(magazine).min.y;
    expect(Math.abs(bottom - gripBottom)).toBeLessThan(0.015);
  }
});
