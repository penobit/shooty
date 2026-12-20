import { beforeEach, expect, test, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../js/core/scene.ts', () => ({ scene: new THREE.Scene() }));
vi.mock('../js/core/lighting.ts', () => ({
  LAMPS: [],
  setLampRing: () => {},
  setNightLighting: () => {},
}));
vi.mock('../js/settings/quality.ts', () => ({ applyQuality: () => {}, setArenaHalf: () => {} }));
vi.mock('../js/maps/selection.ts', () => ({ getSelectedMapKey: () => 'downtown' }));
vi.mock('three/examples/jsm/utils/BufferGeometryUtils.js', () => ({
  mergeGeometries: (geometries: THREE.BufferGeometry[]) =>
    geometries[0] ?? new THREE.BufferGeometry(),
}));
vi.mock('../js/utils/textures.ts', () => ({
  makeConcreteFloorMaps: () => ({}),
  makePanelWallMaps: () => ({}),
  makeDiamondPlateMaps: () => ({}),
  makeHazardMaps: () => ({}),
  makeStainTexture: () => null,
  worldUV: (geometry: THREE.BufferGeometry) => geometry,
}));

const { blocksWorldMove, collidesWithWall, getGroundHeight } =
  await import('../js/world/collision.ts');
const { applyMap } = await import('../js/world/map.ts');

// The map module is shared across the suite (isolate: false), so make each test
// start from the downtown arena these coordinates were authored against.
beforeEach(() => applyMap('downtown'));

test('a fall into a rooftop parapet allows movement out but blocks movement deeper in', () => {
  const y = 10.4;
  expect(collidesWithWall(24, -32.2, 0.4, y)).toBe(true);
  expect(blocksWorldMove(24, -32.2, 24, -32.3, 0.4, y)).toBe(false);
  expect(blocksWorldMove(24, -32.2, 24, -32.1, 0.4, y)).toBe(true);
  expect(blocksWorldMove(24, -32.72, 24, -32.69, 0.4, y)).toBe(true);
});

test('a fall into a crate allows movement away from it', () => {
  expect(collidesWithWall(12.7, 8, 0.4, 0.5)).toBe(true);
  expect(blocksWorldMove(12.7, 8, 12.8, 8, 0.4, 0.5)).toBe(false);
  expect(blocksWorldMove(12.7, 8, 12.6, 8, 0.4, 0.5)).toBe(true);
});

test('a fast fall can still find the rooftop surface from its previous feet height', () => {
  expect(getGroundHeight(24, -22, 9.7)).toBeCloseTo(9.6);
  expect(getGroundHeight(24, -22, 8.8)).toBeCloseTo(6.4);
});
