import { describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../core/scene.ts', () => ({ scene: new THREE.Scene() }));
vi.mock('../core/lighting.ts', () => ({
  LAMPS: [{ mount: [0, 2, 0], dir: [1, 0, 0] }],
  setLampRing: vi.fn(),
}));
vi.mock('../settings/quality.ts', () => ({ applyQuality: vi.fn(), setArenaHalf: vi.fn() }));
vi.mock('../maps/selection.ts', () => ({ getSelectedMapKey: () => 'sirocco' }));
vi.mock('../utils/textures.ts', () => ({
  makeConcreteFloorMaps: () => ({}),
  makePanelWallMaps: () => ({}),
  makeDiamondPlateMaps: () => ({}),
  makeHazardMaps: () => ({}),
  makeSandFloorMaps: vi.fn(() => ({})),
  makeSandstoneWallMaps: vi.fn(() => ({})),
  makeStainTexture: () => null,
  worldUV: (geometry: THREE.BufferGeometry) => geometry,
}));

import { SIROCCO } from '../maps/sirocco.ts';
import { makeSandFloorMaps } from '../utils/textures.ts';
import { applyMap, getGroundHeight, isSolidPoint, walls } from './map.ts';
import { collidesWithWall } from './collision.ts';

describe('SIROCCO desert map', () => {
  applyMap('sirocco');

  it('is a desert map with sand surfaces generated once', () => {
    expect(SIROCCO.style).toBe('desert');
    applyMap('sirocco'); // generates the sand maps if they do not exist yet
    vi.mocked(makeSandFloorMaps).mockClear();
    applyMap('foundry');
    applyMap('sirocco');
    expect(vi.mocked(makeSandFloorMaps)).not.toHaveBeenCalled(); // cached
  });

  it('is the same for both teams (180-degree rotation)', () => {
    const key = (w: readonly number[]): string => w.map((v) => (v + 0).toFixed(2)).join(',');
    const all = new Set(SIROCCO.walls.map((w) => key(w as number[])));
    for (const [x, z, w, d, y0 = 0, y1 = 8] of SIROCCO.walls) {
      const rotated = SIROCCO.walls.find(
        ([rx, rz, rw, rd, ry0 = 0, ry1 = 8]) =>
          Math.abs(rx + x) < 1e-9 &&
          Math.abs(rz + z) < 1e-9 &&
          rw === w &&
          rd === d &&
          ry0 === y0 &&
          ry1 === y1,
      );
      expect(rotated, `wall ${key([x, z, w, d])} has a rotated twin`).toBeDefined();
    }
    expect(all.size).toBeGreaterThan(20);
    const [red, blue] = SIROCCO.teamSpawns!;
    expect(blue.map((s) => [-s.x, -s.z])).toEqual(red.map((s) => [s.x, s.z]));
  });

  it('keeps every team spawn and the solo start point clear', () => {
    const spots = [...SIROCCO.teamSpawns![0], ...SIROCCO.teamSpawns![1], { x: 0, z: 0 }];
    for (const s of spots) expect(collidesWithWall(s.x, s.z, 0.6, 0), `${s.x},${s.z}`).toBe(false);
  });

  it('has walk-through doorways, a walkable tunnel and a raised courtyard', () => {
    expect(collidesWithWall(0, 10, 0.4, 0)).toBe(false); // mid doorway
    expect(collidesWithWall(-25.75, 18, 0.4, 0)).toBe(false); // long-lane gate
    expect(collidesWithWall(18.5, 15, 0.4, 0)).toBe(false); // under the tunnel roof
    expect(getGroundHeight(18.5, 15, 0)).toBe(0);
    expect(getGroundHeight(-28, 0, 1)).toBeCloseTo(1.1); // courtyard top
    expect(getGroundHeight(28, 0, 1)).toBeCloseTo(1.1); // and its mirror
  });

  it('answers point solidity for grenades', () => {
    expect(isSolidPoint(-13, 2, 14)).toBe(true); // inside a building
    expect(isSolidPoint(0, 1, 10)).toBe(false); // through the doorway
    expect(isSolidPoint(0, 3.8, 10)).toBe(true); // the lintel above it
    expect(isSolidPoint(18.5, 3.2, 15)).toBe(true); // tunnel roof
    expect(isSolidPoint(0, 1, 0)).toBe(false);
    expect(isSolidPoint(40, 1, 0)).toBe(true); // outside the arena
    expect(walls.length).toBe(SIROCCO.walls.length);
  });
});
