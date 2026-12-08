import { describe, expect, it } from 'vitest';
import { ENEMY_COUNT, HALF, MAP_SIZE, WALL_H } from './constants.ts';

describe('arena constants', () => {
  it('keeps the arena dimensions and half size consistent', () => {
    expect(HALF).toBe(MAP_SIZE / 2);
    expect(MAP_SIZE).toBeGreaterThan(0);
    expect(WALL_H).toBeGreaterThan(0);
    expect(ENEMY_COUNT).toBeGreaterThan(0);
  });
});
