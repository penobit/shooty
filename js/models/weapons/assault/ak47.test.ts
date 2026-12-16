import { expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { buildAK47 } from './ak47.ts';

vi.mock('../../../weapons/definitions.ts', () => ({
  WEAPONS: { ak47: { presentation: { restPosition: { y: -0.2 } } } },
}));
vi.mock('../weapon-materials.ts', () => {
  const material = new THREE.MeshStandardMaterial();
  return {
    getWeaponMaterials: () => ({
      blackSteel: material,
      steel: material,
      mag: material,
      skin: material,
      sleeve: material,
    }),
  };
});

it('builds the distinctive AK furniture, sights and curved magazines', () => {
  const gun = buildAK47(true);
  for (const name of [
    'akStock',
    'akLowerHandguard',
    'akUpperHandguard',
    'akFrontSightPost',
    'akReceiver',
  ]) {
    expect(gun.getObjectByName(name)).toBeDefined();
  }
  const mag = gun.userData.mag as THREE.Group;
  const spare = gun.userData.newMag as THREE.Group;
  expect(mag.children).toHaveLength(6);
  expect(mag.children[4]!.position.z).toBeLessThan(mag.children[0]!.position.z);
  expect(spare.visible).toBe(false);
  expect(spare.position.equals(mag.position)).toBe(true);
  expect(gun.userData.muzzle).toBeInstanceOf(THREE.Object3D);
  expect(gun.userData.adsOffset.y).toBeCloseTo(0.06);
});

it('builds a world model without viewmodel-only parts', () => {
  const gun = buildAK47(false);
  expect(gun.getObjectByName('akMagazine')).toBeDefined();
  expect(gun.getObjectByName('rightMuzzle')).toBeDefined();
  expect(gun.userData.newMag).toBeUndefined();
});

it('uses a solid tapered stock with a deeper, dropped butt', () => {
  const gun = buildAK47(false);
  const stock = gun.getObjectByName('akStock');
  expect(stock).toBeInstanceOf(THREE.Mesh);
  const geometry = (stock as THREE.Mesh).geometry;
  expect(geometry).toBeInstanceOf(THREE.ExtrudeGeometry);
  const profile = (geometry as THREE.ExtrudeGeometry).parameters.shapes;
  expect(profile).toBeInstanceOf(THREE.Shape);
  const points = (profile as THREE.Shape).getPoints();
  const wrist = points.filter((point) => point.x > -0.11);
  const butt = points.filter((point) => point.x <= -0.42);
  expect(Math.min(...butt.map((point) => point.y))).toBeLessThan(
    Math.min(...wrist.map((point) => point.y)) - 0.07,
  );
});
