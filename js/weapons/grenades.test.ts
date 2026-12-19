import { describe, expect, it } from 'vitest';
import { HE_MAX_DAMAGE, HE_RADIUS, heDamage } from './grenades.ts';
import { applyDamage } from '../systems/vitals.ts';

describe('primary grenade damage', () => {
  it('breaks full armor and kills unarmored players close to the blast', () => {
    const damage = heDamage(1);
    expect(damage).toBe(HE_MAX_DAMAGE);
    expect(applyDamage({ hp: 100, armor: 100 }, damage).armor).toBe(0);
    expect(applyDamage({ hp: 100, armor: 0 }, damage).hp).toBe(0);
  });
  it('falls off with distance and reaches zero at the blast radius', () => {
    expect(heDamage(4)).toBeGreaterThan(heDamage(8));
    expect(heDamage(8)).toBeGreaterThan(0);
    expect(heDamage(HE_RADIUS)).toBe(0);
  });
});
