import { describe, expect, it } from 'vitest';
import {
  WEAPON_INTERACT_RANGE,
  WEAPON_WALKOVER_HEIGHT,
  WEAPON_WALKOVER_RADIUS,
  type DroppedWeapon,
} from '../weapons/inventory.ts';
import type { PoseState } from './protocol.ts';
import {
  canTargetDrop,
  defaultDropPosition,
  getPoseEyeY,
  isWalkingOverDrop,
} from './host-drop-geometry.ts';

const pose: PoseState = {
  x: 0,
  y: 0,
  z: 0,
  yaw: 0,
  pitch: 0,
  moving: false,
  sprinting: false,
  crouched: false,
  prone: false,
  sliding: false,
  weapon: 'pistol',
};
const drop: DroppedWeapon = { id: 1, weapon: 'pistol', ammo: 1, x: 0, y: 0, z: 0, yaw: 0 };

describe('host weapon drop geometry', () => {
  it('uses explicit eye height before stance defaults', () => {
    expect(getPoseEyeY(pose)).toBe(1.6);
    expect(getPoseEyeY({ ...pose, crouched: true })).toBe(1.05);
    expect(getPoseEyeY({ ...pose, crouched: true, prone: true })).toBe(0.52);
    expect(getPoseEyeY({ ...pose, prone: true, eyeHeight: 0 })).toBe(0);
  });

  it('includes the walkover radius and height boundaries', () => {
    expect(
      isWalkingOverDrop(pose, { ...drop, x: WEAPON_WALKOVER_RADIUS, y: WEAPON_WALKOVER_HEIGHT }),
    ).toBe(true);
    expect(isWalkingOverDrop(pose, { ...drop, x: WEAPON_WALKOVER_RADIUS + 0.001 })).toBe(false);
    expect(isWalkingOverDrop(pose, { ...drop, y: -WEAPON_WALKOVER_HEIGHT - 0.001 })).toBe(false);
  });

  it('requires a drop to be in range and in the aiming cone', () => {
    expect(canTargetDrop(pose, { ...drop, y: 1.6, z: -WEAPON_INTERACT_RANGE })).toBe(true);
    expect(canTargetDrop(pose, { ...drop, y: 1.6, z: -WEAPON_INTERACT_RANGE - 0.001 })).toBe(false);
    expect(canTargetDrop(pose, { ...drop, y: 1.6, z: 1 })).toBe(false);
    expect(canTargetDrop({ ...pose, pitch: -Math.PI / 2 }, { ...drop, y: 0.6 })).toBe(true);
  });

  it('places drops at the player or in their forward direction', () => {
    expect(defaultDropPosition(pose, false)).toEqual({ x: 0, y: 0.1, z: 0, yaw: 0 });
    expect(defaultDropPosition(pose, true)).toEqual({ x: 0, y: 0.1, z: -1.2, yaw: 0 });
    expect(defaultDropPosition({ ...pose, yaw: Math.PI / 2 }, true).x).toBeCloseTo(-1.2);
  });
});
