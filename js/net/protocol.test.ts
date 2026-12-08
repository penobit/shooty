import { describe, expect, it } from 'vitest';
import {
  DEFAULT_MAX_SCORE,
  MAX_PLAYERS,
  RESPAWN_SECONDS,
  ROOM_PREFIX,
  TEAM_NAMES,
  TEAM_SPAWNS,
} from './protocol.ts';

describe('shared network protocol constants', () => {
  it('keeps the room and match defaults valid', () => {
    expect(ROOM_PREFIX).toBe('tfps-');
    expect(DEFAULT_MAX_SCORE).toBeGreaterThan(0);
    expect(MAX_PLAYERS).toBeGreaterThan(1);
    expect(RESPAWN_SECONDS).toBeGreaterThan(0);
    expect(TEAM_NAMES).toEqual(['RED', 'BLUE']);
  });

  it('defines spawn locations for both teams', () => {
    expect(TEAM_SPAWNS[0].length).toBeGreaterThan(0);
    expect(TEAM_SPAWNS[1].length).toBeGreaterThan(0);
    for (const spawn of [...TEAM_SPAWNS[0], ...TEAM_SPAWNS[1]]) {
      expect([spawn.x, spawn.y, spawn.z, spawn.yaw].every(Number.isFinite)).toBe(true);
    }
  });
});
