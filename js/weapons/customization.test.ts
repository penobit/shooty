import { describe, expect, it } from 'vitest';
import { DEFAULT_CUSTOMIZATION, effectiveWeapon, isWeaponCustomization } from './customization.ts';
import type { WeaponDefinition } from './types.ts';

const base = {
  damage: 40,
  magSize: 20,
  reloadTime: 2,
  recoilKick: 1,
  hipSpread: 1,
  adsSpeed: 1,
  adsFov: 50,
  weight: 4,
  recoilPattern: {
    pitch: 1,
    sway: 1,
    growth: 1,
    maxScale: 2,
    maxPitch: 2,
    spreadGrowth: 1,
    maxSpreadScale: 2,
  },
} as WeaponDefinition;

describe('weapon customization', () => {
  it('keeps operator colors cosmetic and validates choices', () => {
    const build = { ...DEFAULT_CUSTOMIZATION, camo: 'rick' } as const;
    expect(isWeaponCustomization(build)).toBe(true);
    expect(effectiveWeapon(base, build)).toEqual(
      effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION }),
    );
    expect(isWeaponCustomization({ ...build, barrel: 'invalid' })).toBe(false);
  });

  it('combines stat trade-offs without modifying the base weapon', () => {
    const build = {
      ...DEFAULT_CUSTOMIZATION,
      barrel: 'long',
      stock: 'heavy',
      grip: 'vertical',
      magazine: 'extended',
      scope: 'magnified',
    } as const;
    const result = effectiveWeapon(base, build);
    expect(result.damage).toBeCloseTo(44);
    expect(result.magSize).toBe(30);
    expect(result.reloadTime).toBeGreaterThan(base.reloadTime);
    expect(result.recoilPattern.pitch).toBeLessThan(base.recoilPattern.pitch);
    expect(result.adsSpeed).toBeLessThan(base.adsSpeed);
    expect(result.adsFov).toBeLessThan(base.adsFov);
    expect(base.magSize).toBe(20);
  });
});
