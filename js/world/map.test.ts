import { expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../core/scene.ts', () => ({ scene: new THREE.Scene() }));
vi.mock('../core/lighting.ts', () => ({
  LAMPS: [
    { mount: [0, 2, 0], dir: [1, 0, 0] },
    { mount: [0, 2, 0], dir: [0, 0, 1] },
  ],
  setLampRing: vi.fn(),
  setNightLighting: vi.fn(),
}));
vi.mock('../settings/quality.ts', () => ({ applyQuality: vi.fn(), setArenaHalf: vi.fn() }));
vi.mock('../maps/selection.ts', () => ({ getSelectedMapKey: () => 'foundry' }));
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

import { MAP_KEYS, MAPS, type MapDefinition } from '../maps/definitions.ts';
import { scene } from '../core/scene.ts';
import { setNightLighting } from '../core/lighting.ts';
import {
  applyMap,
  collidesWithPlatform,
  collidesWithProp,
  collidesWithStairs,
  getActiveMap,
  getGroundHeight,
  getMapCollisionPenetration,
  getMapDefinition,
  getMapHalf,
  getMapSize,
  inPit,
  mapColliders,
  onPlatform,
  onRamp,
  wallGroup,
  walls,
} from './map.ts';

it('rebuilds each arena and its collision geometry', () => {
  scene.fog = new THREE.Fog(0xffffff);
  const skyMaterial = new THREE.ShaderMaterial({
    uniforms: {
      uHorizon: { value: new THREE.Color() },
      uZenith: { value: new THREE.Color() },
    },
  });
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), skyMaterial));
  for (const key of MAP_KEYS) {
    applyMap(key);
    expect(getActiveMap()).toBe(getMapDefinition(key));
    expect(getMapSize()).toBeGreaterThan(0);
    expect(getMapHalf()).toBe(getMapSize() / 2);
    expect(walls).toHaveLength(getActiveMap().walls.length);
    expect(wallGroup.children.length).toBeGreaterThan(0);
    expect(mapColliders.length).toBeGreaterThan(0);
    expect(getGroundHeight(0, 0)).toBeGreaterThanOrEqual(0);
    expect(getMapCollisionPenetration(0, 0, 0.4, 0)).toBeGreaterThanOrEqual(0);
    expect(typeof onPlatform(0, 0)).toBe('boolean');
    expect(typeof onRamp(0, 0)).toBe('boolean');
    expect(typeof inPit(0, 0)).toBe('boolean');
    expect(typeof collidesWithPlatform(0, 0, 0)).toBe('boolean');
    expect(typeof collidesWithStairs(0, 0, 0.4, 0)).toBe('boolean');
    expect(typeof collidesWithProp(0, 0, 0.4, 0)).toBe('boolean');
    expect(skyMaterial.uniforms.uHorizon?.value.getHex()).toBe(getActiveMap().theme.skyHorizon);
  }
});

it('falls back to the foundry definition for unknown keys', () => {
  expect(getMapDefinition('missing' as never)).toBe(MAPS.foundry);
});

it('adds snowfall and night lighting only for the jungle and cleans them up on switching maps', () => {
  applyMap('jungle');
  let snowfall: THREE.Object3D | undefined;
  scene.traverse((object) => {
    if (object.userData.snowfall) snowfall = object;
  });
  expect(snowfall).toBeDefined();
  expect(setNightLighting).toHaveBeenLastCalledWith(true);
  applyMap('foundry');
  expect(snowfall?.parent).toBeNull();
  expect(setNightLighting).toHaveBeenLastCalledWith(false);
});

it('keeps static wall transforms and raycasts correct after rebuilding maps', () => {
  for (const key of MAP_KEYS) {
    applyMap(key);
    scene.updateMatrixWorld(true);
    const wall = wallGroup.children[0] as THREE.Mesh;
    expect(wall.matrixAutoUpdate).toBe(false);
    const position = new THREE.Vector3().setFromMatrixPosition(wall.matrixWorld);
    expect(position.distanceTo(wall.position)).toBeLessThan(1e-8);
    const bounds = new THREE.Box3().setFromObject(wall);
    const center = bounds.getCenter(new THREE.Vector3());
    const ray = new THREE.Raycaster(
      new THREE.Vector3(center.x, bounds.max.y + 10, center.z),
      new THREE.Vector3(0, -1, 0),
    );
    expect(ray.intersectObject(wall).length).toBeGreaterThan(0);
    expect(mapColliders).toContain(wall);
  }
});

it('reports collisions against platforms, stairs, and props', () => {
  applyMap('downtown');
  // Building A is solid above its ground floor; a body low enough passes under it.
  expect(collidesWithPlatform(-29, -23, 1)).toBe(false);
  expect(collidesWithPlatform(-29, -23, 2)).toBe(true);
  // Exterior staircase wedge.
  expect(collidesWithStairs(-31, -34, 0.4, 0)).toBe(true);
  expect(collidesWithStairs(-31, -34, 0.4, 3.2)).toBe(false);
  expect(collidesWithStairs(-31, -34, 0.4, -3)).toBe(false);
  // Crate at street level.
  expect(collidesWithProp(12, 8, 0.4, 0)).toBe(true);
  expect(collidesWithProp(12, 8, 0.4, 1)).toBe(false);
  // Tree trunk cylinder.
  applyMap('jungle');
  expect(collidesWithProp(-20, -20, 0.4, 0)).toBe(true);
});

it('finds ground heights on props, ramps, and basement floors', () => {
  applyMap('downtown');
  expect(getGroundHeight(12, 8, 2)).toBe(1);
  expect(inPit(-31, -24)).toBe(true);
  expect(getGroundHeight(-31, -24, 1)).toBeLessThan(0);
  applyMap('jungle');
  expect(getGroundHeight(-20, -20, 3)).toBeCloseTo(3.5);
  applyMap('foundry');
  expect(getGroundHeight(4, -12, 2)).toBeCloseTo(1.1);
});

it('handles degenerate slots, non-stepped ramps, and uniforms-free shaders', () => {
  const shaderWithoutUniforms = new THREE.Mesh(
    new THREE.BoxGeometry(),
    new THREE.ShaderMaterial({ uniforms: {} }),
  );
  const plainMaterial = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  scene.add(shaderWithoutUniforms, plainMaterial);

  const original = MAPS.foundry;
  const custom: MapDefinition = {
    id: 'foundry',
    name: 'EDGE',
    desc: 'edge cases',
    style: 'factory',
    size: 48,
    walls: [[10, 10, 1, 1, 2, 2]],
    slabs: [
      { x: 0, z: 0, width: 0, depth: 4, base: 0, top: 1 },
      {
        x: 0,
        z: 0,
        width: 10,
        depth: 10,
        base: 0,
        top: 2,
        openings: [{ minX: -1, maxX: 1, minZ: -1, maxZ: 1 }],
      },
      { x: -17.5, z: -17.5, width: 4, depth: 4, base: 0, top: 1.5 },
      {
        x: 0,
        z: 20,
        width: 10,
        depth: 4,
        base: 0,
        top: 2,
        openings: [{ minX: -5, maxX: 0, minZ: 18, maxZ: 22 }],
      },
      {
        x: 0,
        z: -20,
        width: 10,
        depth: 4,
        base: 0,
        top: 2,
        openings: [{ minX: 0, maxX: 5, minZ: -22, maxZ: -18 }],
      },
    ],
    ramps: [
      { minX: -20, maxX: -15, minZ: -20, maxZ: -15, axis: 'x', yMin: 0, yMax: 2 },
      { minX: 15, maxX: 20, minZ: -20, maxZ: -15, axis: 'x', yMin: 0, yMax: 2, reverse: true },
      { minX: -20, maxX: -15, minZ: 15, maxZ: 20, axis: 'z', yMin: 0, yMax: 2 },
      {
        minX: 15,
        maxX: 20,
        minZ: 15,
        maxZ: 20,
        axis: 'z',
        yMin: 0,
        yMax: 2,
        reverse: true,
      },
    ],
    pits: [
      { minX: -3, maxX: 3, minZ: -3, maxZ: 3, floorY: -1 },
      { minX: -24, maxX: 24, minZ: -24, maxZ: 24, floorY: -2 },
    ],
    windows: [],
    props: [{ kind: 'barrier', x: -20, z: 20 }],
    theme: {
      floor: 0x111111,
      wall: 0x222222,
      accent: 0x333333,
      fog: 0x444444,
      skyHorizon: 0x555555,
      skyTop: 0x666666,
    },
  };

  MAPS.foundry = custom;
  try {
    applyMap('foundry');
    // One floor rectangle per side of the interior pit, plus the outside plane.
    expect(mapColliders.length).toBeGreaterThan(0);
    // Slab openings are walkable except inside the hole; points off either axis
    // exercise every short-circuited inSlab check.
    expect(onPlatform(0, 0)).toBe(false);
    expect(onPlatform(0, 5)).toBe(false);
    expect(onPlatform(5, 0)).toBe(false);
    expect(onPlatform(5, 5)).toBe(false);
    expect(onPlatform(-4, 4)).toBe(true);
    // A higher slab wins over the ramp under it, and open space with no slab
    // below the basement level falls back to zero.
    expect(getGroundHeight(-17.5, -17.5, 2)).toBe(1.5);
    expect(getGroundHeight(100, 100, -1)).toBe(0);
  } finally {
    MAPS.foundry = original;
    scene.remove(shaderWithoutUniforms, plainMaterial);
    applyMap('foundry');
  }
});

it('skips zero-sized floor tiles', () => {
  const original = MAPS.foundry;
  MAPS.foundry = {
    ...original,
    size: 0,
    style: 'jungle',
    walls: [],
    slabs: [],
    ramps: [],
    pits: [],
    props: [],
  };
  try {
    applyMap('foundry');
    expect(getMapSize()).toBe(0);
  } finally {
    MAPS.foundry = original;
    applyMap('foundry');
  }
});
