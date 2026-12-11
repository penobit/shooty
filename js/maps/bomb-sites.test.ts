import { describe, expect, it } from 'vitest';
import { getBombSites } from './bomb-sites.ts';
import { MAPS } from './definitions.ts';
import type { MapDefinition } from './types.ts';
import { BOMB_SITE_RADIUS } from '../net/protocol.ts';

describe('bomb sites', () => {
  it('uses map-defined sites with the default radius', () => {
    expect(getBombSites(MAPS.downtown)).toEqual([
      { id: 'A', x: 15, z: 13, radius: BOMB_SITE_RADIUS },
      { id: 'B', x: -15, z: -15, radius: BOMB_SITE_RADIUS },
    ]);
    const custom: MapDefinition = {
      ...MAPS.foundry,
      bombSites: [
        { id: 'A', x: 1, z: 2, radius: 6 },
        { id: 'B', x: 3, z: 4 },
      ],
    };
    expect(getBombSites(custom)[0]).toEqual({ id: 'A', x: 1, z: 2, radius: 6 });
  });

  it('derives two sites inside the arena, equidistant from both teams', () => {
    for (const map of Object.values(MAPS)) {
      const sites = getBombSites(map);
      expect(sites.map((s) => s.id)).toEqual(['A', 'B']);
      const limit = map.size / 2 - BOMB_SITE_RADIUS;
      for (const s of sites) {
        expect(Math.abs(s.x)).toBeLessThanOrEqual(limit);
        expect(Math.abs(s.z)).toBeLessThanOrEqual(limit);
      }
    }
    const derived = getBombSites({ ...MAPS.foundry, bombSites: undefined, teamSpawns: undefined });
    const [a, b] = derived;
    expect(a && b && Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(10);
    const spawns: MapDefinition['teamSpawns'] = [
      [{ x: -10, z: 0, yaw: 0 }],
      [{ x: 10, z: 0, yaw: 0 }],
    ];
    const sideways = getBombSites({ ...MAPS.foundry, bombSites: undefined, teamSpawns: spawns });
    expect(sideways.map((s) => Math.round(s.x))).toEqual([0, 0]);
    expect(sideways[0]?.z).toBeCloseTo(-sideways[1]!.z);
    const stacked = getBombSites({
      ...MAPS.foundry,
      bombSites: undefined,
      teamSpawns: [[], []],
    });
    expect(stacked.map((s) => Math.round(s.z))).toEqual([0, 0]);
  });
});
