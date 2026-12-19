import {
  WEAPON_INTERACT_RANGE,
  WEAPON_WALKOVER_HEIGHT,
  WEAPON_WALKOVER_RADIUS,
  type DroppedWeapon,
} from '../weapons/inventory.ts';
import type { PoseState } from './protocol.ts';

const MIN_INTERACT_DOT = 0.9;

export function getPoseEyeY(pose: PoseState): number {
  return pose.y + (pose.eyeHeight ?? (pose.prone ? 0.52 : pose.crouched ? 1.05 : 1.6));
}

export function isWalkingOverDrop(pose: PoseState, drop: DroppedWeapon): boolean {
  return (
    Math.hypot(pose.x - drop.x, pose.z - drop.z) <= WEAPON_WALKOVER_RADIUS &&
    Math.abs(pose.y - drop.y) <= WEAPON_WALKOVER_HEIGHT
  );
}

export function canTargetDrop(pose: PoseState, drop: DroppedWeapon): boolean {
  const dx = drop.x - pose.x;
  const dy = drop.y - getPoseEyeY(pose);
  const dz = drop.z - pose.z;
  const distance = Math.hypot(dx, dy, dz);
  if (distance > WEAPON_INTERACT_RANGE) return false;
  const horizontal = Math.cos(pose.pitch);
  const projected =
    -dx * Math.sin(pose.yaw) * horizontal +
    dy * Math.sin(pose.pitch) -
    dz * Math.cos(pose.yaw) * horizontal;
  return projected >= distance * MIN_INTERACT_DOT;
}

export function defaultDropPosition(
  pose: PoseState,
  forward: boolean,
): Pick<DroppedWeapon, 'x' | 'y' | 'z' | 'yaw'> {
  const distance = forward ? 1.2 : 0;
  return {
    x: pose.x - Math.sin(pose.yaw) * distance,
    y: pose.y + 0.1,
    z: pose.z - Math.cos(pose.yaw) * distance,
    yaw: pose.yaw,
  };
}
