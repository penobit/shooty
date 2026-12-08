// @vitest-environment jsdom
import { beforeAll, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../settings/quality.ts', () => ({ getQuality: () => ({ texSize: 16 }) }));

import {
  fbm,
  makeBrickTexture,
  makeCheckerTexture,
  makeConcreteFloorMaps,
  makeDiamondPlateMaps,
  makeHazardMaps,
  makePanelWallMaps,
  makeStainTexture,
  worldUV,
} from './textures.ts';

beforeAll(() => {
  const context = {
    fillStyle: '',
    fillRect: vi.fn(),
    createImageData: (width: number, height: number) => ({
      data: new Uint8ClampedArray(width * height * 4),
    }),
    putImageData: vi.fn(),
  };
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(
    () => context as unknown as CanvasRenderingContext2D,
  );
});

it('generates deterministic normalized noise, including a flat lattice', () => {
  const a = fbm(8, 2, 3, 3, 42);
  expect(Array.from(a)).toEqual(Array.from(fbm(8, 2, 3, 3, 42)));
  expect(Math.min(...a)).toBe(0);
  expect(Math.max(...a)).toBe(1);
  expect(Array.from(fbm(4, 1, 1, 1, 0))).toEqual([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
});

it('creates the legacy textures and every material map set', () => {
  expect(makeCheckerTexture('#000', '#fff', 16, 2)).toBeInstanceOf(THREE.CanvasTexture);
  expect(makeBrickTexture()).toBeInstanceOf(THREE.CanvasTexture);
  for (const make of [
    makeConcreteFloorMaps,
    makePanelWallMaps,
    makeDiamondPlateMaps,
    makeHazardMaps,
  ]) {
    const maps = make();
    expect(maps.map).toBeInstanceOf(THREE.CanvasTexture);
    expect(maps.roughnessMap).toBeInstanceOf(THREE.CanvasTexture);
    expect(maps.normalMap).toBeInstanceOf(THREE.CanvasTexture);
  }
  expect(makeStainTexture(3)).toBeInstanceOf(THREE.CanvasTexture);
});

it('scales plane and box UVs by the requested world tile size', () => {
  const plane = worldUV(new THREE.PlaneGeometry(4, 2), 2);
  expect(plane.attributes.uv?.getX(1)).toBe(2);
  const box = worldUV(new THREE.BoxGeometry(4, 2, 6), [2, 2, 2, 2, 2, 2]);
  expect(box.attributes.uv?.getX(1)).toBe(3);
});

it('accepts a per-face array for planes and a uniform number for boxes', () => {
  const plane = worldUV(new THREE.PlaneGeometry(4, 2), [2]);
  expect(plane.attributes.uv?.getX(1)).toBe(2);
  const box = worldUV(new THREE.BoxGeometry(4, 2, 6), 2);
  expect(box.attributes.uv?.getX(1)).toBe(3);
});
