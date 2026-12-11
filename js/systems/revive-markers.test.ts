// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera, Sprite } from 'three';

const f = vi.hoisted(() => ({ add: vi.fn(), remove: vi.fn() }));
vi.mock('../core/scene.ts', () => ({
  camera: new PerspectiveCamera(),
  scene: { add: f.add, remove: f.remove },
}));
import { camera } from '../core/scene.ts';
import {
  clearReviveMarkers,
  getReviveMarkerIds,
  markerScale,
  syncReviveMarkers,
  type ReviveMarkerEntry,
} from './revive-markers.ts';

const entry = (id: string, patch: Partial<ReviveMarkerEntry> = {}): ReviveMarkerEntry => ({
  id,
  x: 0,
  y: 0,
  z: -10,
  bleedFraction: 0.5,
  bleedSeconds: 15,
  reviveProgress: null,
  ...patch,
});

describe('revive markers', () => {
  beforeEach(() => {
    clearReviveMarkers();
    vi.clearAllMocks();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    camera.position.set(0, 1, 0);
  });

  it('adds, keeps and removes sprites to match the entries', () => {
    syncReviveMarkers([entry('a'), entry('b')]);
    expect(getReviveMarkerIds()).toEqual(['a', 'b']);
    expect(f.add).toHaveBeenCalledTimes(2);
    syncReviveMarkers([entry('b')]);
    expect(getReviveMarkerIds()).toEqual(['b']);
    expect(f.remove).toHaveBeenCalledTimes(1);
    expect(f.add).toHaveBeenCalledTimes(2);
    clearReviveMarkers();
    expect(getReviveMarkerIds()).toEqual([]);
  });

  it('draws through walls above the body at a distance-scaled size', () => {
    syncReviveMarkers([entry('a', { x: 2, y: 0.5, z: -20 })]);
    const sprite = f.add.mock.calls[0]?.[0] as Sprite;
    expect(sprite.material.depthTest).toBe(false);
    expect(sprite.material.depthWrite).toBe(false);
    expect(sprite.renderOrder).toBeGreaterThan(1000);
    expect(sprite.position.y).toBeCloseTo(1.5);
    const near = markerScale(5);
    expect(markerScale(40)).toBeGreaterThan(near);
    expect(markerScale(0)).toBeGreaterThan(0);
  });

  it('pulses while a revive is in progress', () => {
    syncReviveMarkers([entry('a', { reviveProgress: 0.5 })], 0);
    const sprite = f.add.mock.calls[0]?.[0] as Sprite;
    const s0 = sprite.scale.x;
    syncReviveMarkers([entry('a', { reviveProgress: 0.5 })], 140);
    expect(sprite.scale.x).not.toBeCloseTo(s0, 4);
  });
});
