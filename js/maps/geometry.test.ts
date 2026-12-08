import { describe, expect, it } from 'vitest';
import { border, lowWall } from './geometry.ts';

describe('map geometry helpers', () => {
  it('creates a four-sided border centered on the origin', () => {
    expect(border()).toEqual([
      [0, -23.5, 48, 1],
      [0, 23.5, 48, 1],
      [-23.5, 0, 1, 48],
      [23.5, 0, 1, 48],
    ]);
    expect(border(20)[0]).toEqual([0, -9.5, 20, 1]);
  });

  it('sets a low wall from ground to the requested top height', () => {
    expect(lowWall(2, -3, 4, 1)).toEqual([2, -3, 4, 1, 0, 2.4]);
    expect(lowWall(2, -3, 4, 1, 1.2)).toEqual([2, -3, 4, 1, 0, 1.2]);
  });
});
