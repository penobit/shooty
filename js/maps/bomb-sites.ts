// Bomb mode plant zones. Maps may define their own; otherwise two sites are derived from the
// team spawns: on the line halfway between both teams, offset to either side of the arena.
import { BOMB_SITE_RADIUS, TEAM_SPAWNS } from '../net/protocol.ts';
import type { BombSite } from '../net/protocol.ts';
import type { MapDefinition } from './types.ts';

function centroid(points: readonly { x: number; z: number }[]): { x: number; z: number } {
  if (points.length === 0) return { x: 0, z: 0 };
  let x = 0;
  let z = 0;
  for (const p of points) {
    x += p.x;
    z += p.z;
  }
  return { x: x / points.length, z: z / points.length };
}

export function getBombSites(map: MapDefinition): BombSite[] {
  if (map.bombSites) {
    return map.bombSites.map((s) => ({
      id: s.id,
      x: s.x,
      z: s.z,
      radius: s.radius ?? BOMB_SITE_RADIUS,
    }));
  }
  const spawns = map.teamSpawns ?? [TEAM_SPAWNS[0], TEAM_SPAWNS[1]];
  const a = centroid(spawns[0]);
  const b = centroid(spawns[1]);
  const mid = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  const len = Math.hypot(b.x - a.x, b.z - a.z);
  // perpendicular to the spawn-to-spawn axis (fallback: along x)
  const px = len > 1e-6 ? -(b.z - a.z) / len : 1;
  const pz = len > 1e-6 ? (b.x - a.x) / len : 0;
  const offset = map.size * 0.25;
  const limit = Math.max(0, map.size / 2 - BOMB_SITE_RADIUS - 1);
  const clamp = (v: number): number => Math.max(-limit, Math.min(limit, v));
  const site = (id: BombSite['id'], side: number): BombSite => ({
    id,
    x: clamp(mid.x + px * offset * side),
    z: clamp(mid.z + pz * offset * side),
    radius: BOMB_SITE_RADIUS,
  });
  return [site('A', 1), site('B', -1)];
}
