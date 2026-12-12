import { describe, expect, it } from 'vitest';
import { LEG } from '../../models/characters/enemy.ts';
import { angleDelta, solveLeg } from './lineup-pose.ts';

describe('lineup avatar helpers', () => {
  it('solves a straight standing leg with no bend', () => {
    const sol = solveLeg(0, LEG.hipY - LEG.thigh - LEG.shin, LEG.hipY);
    expect(sol.knee).toBeCloseTo(0, 2);
    expect(sol.hip).toBeCloseTo(0, 2);
  });

  it('bends the knee when the hips drop', () => {
    const sol = solveLeg(0.05, LEG.ankleY, LEG.hipY - 0.05);
    expect(sol.knee).toBeGreaterThan(0.1);
    expect(Number.isFinite(sol.foot)).toBe(true);
  });

  it('wraps angle deltas to the shortest turn', () => {
    expect(angleDelta(0, Math.PI / 2)).toBeCloseTo(Math.PI / 2);
    expect(angleDelta(3, -3)).toBeCloseTo(2 * Math.PI - 6);
  });
});
