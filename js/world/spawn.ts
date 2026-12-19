import { collidesWithWall } from './collision.ts';
import { getActiveMap, getGroundHeight, getMapHalf, inPit, onPlatform, onRamp } from './map.ts';
import { TEAM_SPAWNS } from '../net/protocol.ts';
import type { TeamId } from '../net/protocol.ts';

export function botMoveBlocked(x: number, y: number, z: number): boolean {
  return collidesWithWall(x, z, 0.35, y);
}

export function botGroundHeight(x: number, z: number, y: number): number {
  return getGroundHeight(x, z, y);
}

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

/**
 * A wall-free spawn from the active map's team spawns, starting at slot `index` so teammates spread
 * out (extra players beyond the slot count get a small random offset). Spots blocked at ground
 * level are retried on top of raised ground. Returns null when the map defines no team spawns,
 * unless `useDefaults` falls back to the protocol TEAM_SPAWNS, or when every spot is blocked.
 */
export function findTeamSpawn(
  team: TeamId,
  rand: () => number = Math.random,
  index = 0,
  useDefaults = false,
): SpawnPoint | null {
  const spots = getActiveMap().teamSpawns?.[team] ?? (useDefaults ? TEAM_SPAWNS[team] : null);
  if (!spots || spots.length === 0) return null;
  const start = Number.isFinite(index) ? Math.abs(Math.floor(index)) : 0;
  const spread = start >= spots.length ? 1.2 : 0;
  for (let i = 0; i < spots.length; i++) {
    const s = spots[(start + i) % spots.length];
    if (!s) continue;
    const x = s.x + (spread ? (rand() * 2 - 1) * spread : 0);
    const z = s.z + (spread ? (rand() * 2 - 1) * spread : 0);
    if (!collidesWithWall(x, z, 0.6, 0)) return { x, y: 0, z, yaw: s.yaw };
    const top = getGroundHeight(x, z, 0);
    if (top > 0 && !collidesWithWall(x, z, 0.6, top)) return { x, y: top, z, yaw: s.yaw };
  }
  return null;
}
