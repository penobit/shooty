import { describe, expect, it } from 'vitest';
import { Quaternion, Vector3 } from 'three';
import { lookQuat, solveArm } from './enemy-rig.ts';

describe('enemy rig helpers', () => {
  it('orients forward to a horizontal or vertical direction', () => {
    for (const forward of [new Vector3(1, 0, 0), new Vector3(0, 1, 0)]) {
      const q = lookQuat(forward, new Quaternion());
      expect(new Vector3(0, 0, 1).applyQuaternion(q).distanceTo(forward)).toBeLessThan(1e-5);
    }
  });

  it('places a reachable elbow on the pole side and aligns both bones', () => {
    const shoulder = new Vector3();
    const wrist = new Vector3(0, -1, 0);
    const upper = new Quaternion();
    const forearm = new Quaternion();
    const elbow = new Vector3();
    expect(solveArm(shoulder, wrist, new Vector3(1, 0, 0), 0.7, 0.7, upper, forearm, elbow)).toBe(
      elbow,
    );
    expect(elbow.x).toBeGreaterThan(0);
    expect(elbow.distanceTo(shoulder)).toBeCloseTo(0.7, 4);
    expect(elbow.distanceTo(wrist)).toBeCloseTo(0.7, 4);
    expect(new Vector3(0, -1, 0).applyQuaternion(upper).dot(elbow.clone().normalize())).toBeCloseTo(
      1,
    );
    expect(
      new Vector3(0, -1, 0).applyQuaternion(forearm).dot(wrist.clone().sub(elbow).normalize()),
    ).toBeCloseTo(1);
  });

  it('handles coincident targets, unreachable targets, and a parallel pole', () => {
    const shoulder = new Vector3();
    const elbow = new Vector3();
    const upper = new Quaternion();
    const forearm = new Quaternion();
    solveArm(shoulder, shoulder, new Vector3(0, -1, 0), 1, 0.5, upper, forearm, elbow);
    expect(Number.isFinite(elbow.x + elbow.y + elbow.z)).toBe(true);
    solveArm(
      shoulder,
      new Vector3(0, -10, 0),
      new Vector3(0, -1, 0),
      1,
      0.5,
      upper,
      forearm,
      elbow,
    );
    expect(elbow.length()).toBeLessThanOrEqual(1.001);
    expect(Number.isFinite(upper.w + forearm.w)).toBe(true);
  });
});
