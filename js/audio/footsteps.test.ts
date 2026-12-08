import { describe, expect, it } from 'vitest';
import { enemyStepVolume, ENEMY_STEP_RANGE } from './footsteps.ts';

describe('enemyStepVolume', () => {
  it('is loudest at the source and fades with distance', () => {
    expect(enemyStepVolume(0)).toBeGreaterThan(enemyStepVolume(10));
    expect(enemyStepVolume(10)).toBeGreaterThan(enemyStepVolume(25));
    expect(enemyStepVolume(25)).toBeGreaterThan(enemyStepVolume(40));
    expect(enemyStepVolume(40)).toBeGreaterThan(0);
  });

  it('is audible across the full range and silent beyond it', () => {
    expect(enemyStepVolume(ENEMY_STEP_RANGE - 1)).toBeGreaterThan(0);
    expect(enemyStepVolume(ENEMY_STEP_RANGE)).toBe(0);
    expect(enemyStepVolume(ENEMY_STEP_RANGE * 4)).toBe(0);
  });

  it('treats invalid distances as silent and negative distances as the source', () => {
    expect(enemyStepVolume(Number.NaN)).toBe(0);
    expect(enemyStepVolume(Number.POSITIVE_INFINITY)).toBe(0);
    expect(enemyStepVolume(-5)).toBe(enemyStepVolume(0));
  });
});
