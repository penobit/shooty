import { WALL_H } from '../config/constants.ts';
import {
  walls,
  collidesWithPlatform,
  collidesWithProp,
  collidesWithStairs,
  getGroundHeight,
  getMapCollisionPenetration,
} from './map.ts';

export { getGroundHeight };

export function collidesWithWall(x: number, z: number, radius: number, y: number = 0): boolean {
  // Can't walk through platform/floor sides, staircases or solid props.
  if (collidesWithPlatform(x, z, y)) return true;
  if (collidesWithStairs(x, z, radius, y)) return true;
  if (collidesWithProp(x, z, radius, y)) return true;

  const head = y + 1.8;
  for (const [wx, wz, w, d, y0 = 0, y1 = WALL_H + 4] of walls) {
    // Wall only blocks bodies whose vertical span overlaps it.
    if (y >= y1 - 0.05 || head <= y0) continue;
    const hw = w / 2 + radius;
    const hd = d / 2 + radius;
    if (x > wx - hw && x < wx + hw && z > wz - hd && z < wz + hd) return true;
  }
  return false;
}

function wallPenetration(x: number, z: number, radius: number, y: number): number {
  const head = y + 1.8;
  let penetration = 0;
  for (const [wx, wz, w, d, y0 = 0, y1 = WALL_H + 4] of walls) {
    if (y >= y1 - 0.05 || head <= y0) continue;
    penetration += Math.max(
      0,
      Math.min(
        x - (wx - w / 2 - radius),
        wx + w / 2 + radius - x,
        z - (wz - d / 2 - radius),
        wz + d / 2 + radius - z,
      ),
    );
  }
  return penetration;
}

export function blocksWorldMove(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  radius: number,
  y: number,
): boolean {
  if (!collidesWithWall(toX, toZ, radius, y)) return false;
  const before =
    wallPenetration(fromX, fromZ, radius, y) + getMapCollisionPenetration(fromX, fromZ, radius, y);
  if (before === 0) return true;
  const after =
    wallPenetration(toX, toZ, radius, y) + getMapCollisionPenetration(toX, toZ, radius, y);
  return after > before + 1e-8;
}
