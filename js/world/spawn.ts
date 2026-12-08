import { collidesWithWall } from './collision.ts';
import { getMapHalf, inPit, onPlatform, onRamp } from './map.ts';

export interface SpawnPoint {
  x: number;
  y: number;
  z: number;
  yaw: number;
}

// Random ground-level spot inside the arena that is clear of walls, the platform and the ramp.
export function findRandomSpawn(rand: () => number = Math.random): SpawnPoint | null {
  const R = 0.8; // player radius plus margin
  const span = getMapHalf() - 1 - R;
  for (let i = 0; i < 200; i++) {
    const x = (rand() * 2 - 1) * span;
    const z = (rand() * 2 - 1) * span;
    if (collidesWithWall(x, z, R, 0) || onPlatform(x, z) || onRamp(x, z) || inPit(x, z)) continue;
    return { x, y: 0, z, yaw: rand() * Math.PI * 2 };
  }
  return null;
}
