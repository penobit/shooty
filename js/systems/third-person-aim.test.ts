import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';

vi.mock('../core/scene.ts', () => ({
  camera: { position: { x: 0, y: 0, z: 0 } },
}));
vi.mock('../core/raycaster.ts', () => ({
  castImpactRay: vi.fn(),
  getImpactTargets: vi.fn(),
}));
vi.mock('../entities/player.ts', () => ({
  player: { pos: {}, pitch: 0, yaw: 0 },
}));
vi.mock('./recoil.ts', () => ({ getViewAngles: () => ({ pitch: 0, yaw: 0 }) }));

import { applyShotSpread, computeThirdPersonShot, TPP_AIM_RANGE } from './third-person-aim.ts';

describe('computeThirdPersonShot', () => {
  const cam = new Vector3(0, 2, 3);
  const eye = new Vector3(0, 1.6, 0);
  const dir = new Vector3(0, 0, -1);

  it('starts the aim ray at the player plane, ignoring geometry behind the player', () => {
    const cast = vi.fn(() => null);
    const shot = computeThirdPersonShot(cam, dir, eye, cast);
    const start = cast.mock.calls[0] as unknown as [Vector3, Vector3, number];
    expect(start[0].z).toBeCloseTo(0);
    expect(start[2]).toBeCloseTo(TPP_AIM_RANGE - 3);
    expect(shot.aimHit).toBe(false);
    expect(shot.aimPoint.z).toBeCloseTo(-TPP_AIM_RANGE + 3);
  });

  it('shoots from the eye toward the camera-ray hit', () => {
    const hit = new Vector3(4, 1.6, -10);
    const shot = computeThirdPersonShot(cam, dir, eye, () => hit);
    expect(shot.aimHit).toBe(true);
    expect(shot.origin.equals(eye)).toBe(true);
    expect(shot.aimPoint.equals(hit)).toBe(true);
    const expected = hit.clone().sub(eye).normalize();
    expect(shot.direction.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it('falls back to the view direction when the hit is on the eye', () => {
    const shot = computeThirdPersonShot(cam, dir, eye, () => eye.clone());
    expect(shot.direction.z).toBeCloseTo(-1);
  });
});

describe('applyShotSpread', () => {
  it('keeps the direction with zero spread and stays inside the cone otherwise', () => {
    const d = new Vector3(1, 0, 0);
    applyShotSpread(d, 0);
    expect(d.x).toBe(1);
    const e = new Vector3(0, 1, 0);
    applyShotSpread(e, 0.1, () => 1);
    expect(e.length()).toBeCloseTo(1);
    expect(e.angleTo(new Vector3(0, 1, 0))).toBeLessThan(0.1);
    expect(e.angleTo(new Vector3(0, 1, 0))).toBeGreaterThan(0.01);
  });
});
