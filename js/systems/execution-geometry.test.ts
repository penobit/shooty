import { describe, expect, it } from 'vitest';
import { executionPositionValid } from './execution-geometry.ts';

describe('execution position', () => {
  const target = { x: 0, y: 0, z: 0, yaw: 0 };
  it('requires a nearby attacker behind the target and facing toward them', () => {
    expect(executionPositionValid({ x: 0, y: 0, z: 1, yaw: 0 }, target)).toBe(true);
    expect(executionPositionValid({ x: 0, y: 0, z: -1, yaw: 0 }, target)).toBe(false);
    expect(executionPositionValid({ x: 0, y: 0, z: 2, yaw: 0 }, target)).toBe(false);
    expect(executionPositionValid({ x: 0, y: 0, z: 1, yaw: Math.PI }, target)).toBe(false);
    expect(executionPositionValid({ x: 0, y: 2, z: 1, yaw: 0 }, target)).toBe(false);
  });
});
