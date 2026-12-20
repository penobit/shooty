export interface ExecutionPose {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

/** Player yaw faces -Z at zero. Both characters must be close and facing forward. */
export function executionPositionValid(attacker: ExecutionPose, target: ExecutionPose): boolean {
  const dx = attacker.x - target.x;
  const dz = attacker.z - target.z;
  const distance = Math.hypot(dx, dz);
  return (
    distance >= 0.1 &&
    distance <= 1.8 &&
    Math.abs(attacker.y - target.y) <= 1 &&
    (dx * Math.sin(target.yaw) + dz * Math.cos(target.yaw)) / distance >= 0.5 &&
    (dx * Math.sin(attacker.yaw) + dz * Math.cos(attacker.yaw)) / distance >= 0.5
  );
}
