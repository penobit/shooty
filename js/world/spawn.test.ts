import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({ wall: false, platform: false, ramp: false, pit: false }));
vi.mock('./collision.ts', () => ({ collidesWithWall: () => world.wall }));
vi.mock('./map.ts', () => ({
  getMapHalf: () => 10,
  onPlatform: () => world.platform,
  onRamp: () => world.ramp,
  inPit: () => world.pit,
}));

import { findRandomSpawn } from './spawn.ts';

beforeEach(() => Object.assign(world, { wall: false, platform: false, ramp: false, pit: false }));

it('returns a clear spot with a yaw from the supplied random source', () => {
  const spawn = findRandomSpawn(() => 0.5);
  expect(spawn).toEqual({ x: 0, y: 0, z: 0, yaw: Math.PI });
});

it.each(['wall', 'platform', 'ramp', 'pit'] as const)(
  'rejects a %s and exhausts attempts',
  (obstacle) => {
    world[obstacle] = true;
    const random = vi.fn(() => 0.5);
    expect(findRandomSpawn(random)).toBeNull();
    expect(random).toHaveBeenCalledTimes(400);
  },
);
