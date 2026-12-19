import { describe, expect, it } from 'vitest';
import {
  simulateGrenade,
  stepGrenade,
  type GrenadeBody,
  type GrenadeWorld,
} from './grenade-physics.ts';
import { GRENADE_RADIUS } from '../weapons/grenades.ts';

// Flat floor at y = 0 with a wall occupying x > 5.
const world: GrenadeWorld = {
  isSolid: (x) => x > 5,
  groundAt: () => 0,
};

function body(over: Partial<GrenadeBody> = {}): GrenadeBody {
  return { x: 0, y: 1.5, z: 0, vx: 0, vy: 0, vz: 0, rolling: false, ...over };
}

describe('grenade physics', () => {
  it('falls, bounces and comes to rest on the floor', () => {
    const b = body({ vz: -6 });
    simulateGrenade(b, world, 4);
    expect(b.rolling).toBe(true);
    expect(b.y).toBeCloseTo(GRENADE_RADIUS);
    expect(Math.hypot(b.vx, b.vz)).toBe(0);
    expect(b.z).toBeLessThan(-2); // carried forward by the throw
  });

  it('reflects off walls instead of passing through them', () => {
    const b = body({ vx: 12, vy: 3 });
    simulateGrenade(b, world, 3);
    expect(b.x).toBeLessThanOrEqual(5);
    expect(b.vx).toBeLessThanOrEqual(0);
  });

  it('reports hard impacts only', () => {
    const hard = body({ y: GRENADE_RADIUS + 0.01, vy: -10 });
    expect(stepGrenade(hard, world)).toBe(true);
    const soft = body({ y: GRENADE_RADIUS + 0.001, vy: -0.5 });
    expect(stepGrenade(soft, world)).toBe(false);
  });

  it('loses most of its momentum when it hits the floor', () => {
    const b = body({ y: GRENADE_RADIUS + 0.01, vy: -5, vz: -10 });
    stepGrenade(b, world);
    expect(b.vy).toBeLessThan(1.5);
    expect(Math.abs(b.vz)).toBeLessThanOrEqual(4.5);
  });

  it('is deterministic for the same throw', () => {
    const a = body({ vx: 4, vy: 5, vz: -9 });
    const b = body({ vx: 4, vy: 5, vz: -9 });
    simulateGrenade(a, world, 2.5);
    simulateGrenade(b, world, 2.5);
    expect(a).toEqual(b);
  });
});
