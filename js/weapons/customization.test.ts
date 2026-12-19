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
  adsSpreadMul: 0.5,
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
    const build = { ...DEFAULT_CUSTOMIZATION, camo: 'glacier' } as const;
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

  it('gives each barrel a damage and handling trade-off', () => {
    const long = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, barrel: 'long' });
    const short = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, barrel: 'short' });
    expect(long.damage).toBeGreaterThan(base.damage);
    expect(long.recoilPattern.pitch).toBeGreaterThan(base.recoilPattern.pitch);
    expect(long.adsSpeed).toBeLessThan(base.adsSpeed);
    expect(short.damage).toBeLessThan(base.damage);
    expect(short.recoilPattern.pitch).toBeLessThan(base.recoilPattern.pitch);
    expect(short.adsSpeed).toBeGreaterThan(base.adsSpeed);
  });

  it('trades extended capacity for weight and reload speed, and fast reloads for capacity', () => {
    const extended = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, magazine: 'extended' });
    const fast = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, magazine: 'fast' });
    expect(extended.magSize).toBeGreaterThan(base.magSize);
    expect(extended.weight).toBeGreaterThan(base.weight);
    expect(extended.reloadTime).toBeGreaterThan(base.reloadTime);
    expect(fast.magSize).toBeLessThan(base.magSize);
    expect(fast.reloadTime).toBeLessThan(base.reloadTime);
    expect(
      effectiveWeapon({ ...base, magSize: 1 }, { ...DEFAULT_CUSTOMIZATION, magazine: 'fast' })
        .magSize,
    ).toBe(1);
  });

  it('orders stocks by mobility and recoil control', () => {
    const heavy = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, stock: 'heavy' });
    const light = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, stock: 'light' });
    const none = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, stock: 'none' });
    expect(heavy.weight).toBeGreaterThan(base.weight);
    expect(light.weight).toBeLessThan(base.weight);
    expect(none.weight).toBeLessThan(light.weight);
    expect(heavy.recoilKick).toBeLessThan(base.recoilKick);
    expect(light.recoilKick).toBeGreaterThan(base.recoilKick);
    expect(none.recoilKick).toBeGreaterThan(light.recoilKick);
    expect(none.adsSpeed).toBeGreaterThan(light.adsSpeed);
    expect(isWeaponCustomization({ ...DEFAULT_CUSTOMIZATION, stock: 'none' })).toBe(true);
  });

  it('gives optics and grips both benefits and costs', () => {
    const reflex = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, scope: 'reflex' });
    const magnified = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, scope: 'magnified' });
    const vertical = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, grip: 'vertical' });
    const angled = effectiveWeapon(base, { ...DEFAULT_CUSTOMIZATION, grip: 'angled' });
    expect(reflex.adsSpeed).toBeGreaterThan(base.adsSpeed);
    expect(reflex.adsSpreadMul).toBeGreaterThan(base.adsSpreadMul);
    expect(magnified.adsFov).toBeLessThan(base.adsFov);
    expect(magnified.adsSpeed).toBeLessThan(base.adsSpeed);
    expect(vertical.recoilKick).toBeLessThan(base.recoilKick);
    expect(vertical.hipSpread).toBeGreaterThan(base.hipSpread);
    expect(angled.hipSpread).toBeLessThan(base.hipSpread);
    expect(angled.recoilKick).toBeGreaterThan(base.recoilKick);
    const scoped = effectiveWeapon(
      { ...base, scopeFov: 20 },
      { ...DEFAULT_CUSTOMIZATION, scope: 'magnified' },
    );
    expect(scoped.scopeFov).toBe(16);
  });
});
