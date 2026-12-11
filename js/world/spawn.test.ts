import { beforeEach, expect, it, vi } from 'vitest';

const world = vi.hoisted(() => ({
  wall: false,
  platform: false,
  ramp: false,
  pit: false,
  blockedAt: null as ((x: number, z: number, y: number) => boolean) | null,
  ground: 0,
  teamSpawns: undefined as
    | [{ x: number; z: number; yaw: number }[], { x: number; z: number; yaw: number }[]]
    | undefined,
}));
vi.mock('./collision.ts', () => ({
  collidesWithWall: (x: number, z: number, _r: number, y = 0) =>
    world.blockedAt ? world.blockedAt(x, z, y) : world.wall,
}));
vi.mock('./map.ts', () => ({
  getActiveMap: () => ({ teamSpawns: world.teamSpawns }),
  getGroundHeight: () => world.ground,
  getMapHalf: () => 10,
  onPlatform: () => world.platform,
  onRamp: () => world.ramp,
  inPit: () => world.pit,
}));

import { findRandomSpawn, findTeamSpawn } from './spawn.ts';
import { TEAM_SPAWNS } from '../net/protocol.ts';

beforeEach(() =>
  Object.assign(world, {
    wall: false,
    platform: false,
    ramp: false,
    pit: false,
    blockedAt: null,
    ground: 0,
    teamSpawns: undefined,
  }),
);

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

it('picks map team spawns by slot, skipping blocked spots and using raised ground', () => {
  expect(findTeamSpawn(0, () => 0.5)).toBeNull();
  const fallback = TEAM_SPAWNS[1][0];
  expect(findTeamSpawn(1, () => 0.5, 0, true)).toEqual({ ...fallback, y: 0 });
  world.teamSpawns = [
    [
      { x: 1, z: 1, yaw: 0 },
      { x: 2, z: 2, yaw: 0 },
    ],
    [{ x: -5, z: -5, yaw: Math.PI }],
  ];
  expect(findTeamSpawn(0, () => 0.5, 1)).toEqual({ x: 2, y: 0, z: 2, yaw: 0 });
  expect(findTeamSpawn(1, () => 0.5)).toEqual({ x: -5, y: 0, z: -5, yaw: Math.PI });
  // more players than slots: jitter around the spots
  const extra = findTeamSpawn(0, () => 1, 2);
  expect(extra).toEqual({ x: 1 + 1.2, y: 0, z: 1 + 1.2, yaw: 0 });
  world.blockedAt = (x, _z, y) => x === 1 && y === 0;
  expect(findTeamSpawn(0, () => 0.5, 0)).toEqual({ x: 2, y: 0, z: 2, yaw: 0 });
  world.blockedAt = (_x, _z, y) => y === 0;
  world.ground = 3;
  expect(findTeamSpawn(1, () => 0.5)).toEqual({ x: -5, y: 3, z: -5, yaw: Math.PI });
  world.ground = 0;
  expect(findTeamSpawn(1, () => 0.5, Number.NaN)).toBeNull();
});
