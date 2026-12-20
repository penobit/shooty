import { beforeEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../core/scene.ts', () => ({ scene: new THREE.Scene() }));
vi.mock('../core/lighting.ts', () => ({
  LAMPS: [],
  setLampRing: () => undefined,
  setNightLighting: () => undefined,
}));
vi.mock('../settings/quality.ts', () => ({
  applyQuality: () => undefined,
  setArenaHalf: () => undefined,
}));
vi.mock('../maps/selection.ts', () => ({ getSelectedMapKey: () => 'downtown' }));
vi.mock('three/examples/jsm/utils/BufferGeometryUtils.js', () => ({
  mergeGeometries: () => new THREE.BoxGeometry(),
}));
vi.mock('../utils/textures.ts', () => ({
  makeConcreteFloorMaps: () => ({}),
  makePanelWallMaps: () => ({}),
  makeDiamondPlateMaps: () => ({}),
  makeHazardMaps: () => ({}),
  makeStainTexture: () => null,
  worldUV: (geometry: THREE.BufferGeometry) => geometry,
}));

import { blocksWorldMove, collidesWithWall, getGroundHeight } from './collision.ts';
import { applyMap } from './map.ts';

// The map module is shared across the suite (isolate: false), so make each test
// start from the downtown arena these coordinates were authored against.
beforeEach(() => applyMap('downtown'));

it('allows recovery from wall and prop overlap while blocking deeper movement', () => {
  expect(collidesWithWall(24, -32.2, 0.4, 10.4)).toBe(true);
  expect(blocksWorldMove(24, -32.2, 24, -32.3, 0.4, 10.4)).toBe(false);
  expect(blocksWorldMove(24, -32.2, 24, -32.1, 0.4, 10.4)).toBe(true);
  expect(collidesWithWall(12.7, 8, 0.4, 0.5)).toBe(true);
});

it('finds the rooftop surface after a fast fall', () => {
  expect(getGroundHeight(24, -22, 9.7)).toBeCloseTo(9.6);
  expect(getGroundHeight(24, -22, 8.8)).toBeCloseTo(6.4);
});

it('allows movement through open space', () => {
  expect(collidesWithWall(0, 0, 0.4, 20)).toBe(false);
  expect(blocksWorldMove(0, 0, 1, 1, 0.4, 20)).toBe(false);
});

it('blocks walkers who run into stair wedges', () => {
  applyMap('foundry');
  expect(collidesWithWall(4, -12, 0.4, 0)).toBe(true);
  applyMap('downtown');
  expect(collidesWithWall(-31, -34, 0.4, 0)).toBe(true);
  // Above or underneath the wedge's vertical span it is not solid.
  expect(collidesWithWall(-31, -34, 0.4, 3.2)).toBe(false);
  expect(collidesWithWall(-31, -34, 0.4, -3)).toBe(false);
});

it('allows moving from open space into a wall face', () => {
  applyMap('foundry');
  expect(blocksWorldMove(0, 0, 0, -23.4, 0.4, 0)).toBe(true);
});
