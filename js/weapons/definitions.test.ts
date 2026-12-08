import { describe, expect, it } from 'vitest';
import { vi } from 'vitest';
vi.mock('../audio/sounds.ts', () => ({ sounds: new Proxy({}, { get: () => () => undefined }) }));
vi.mock('../audio/audio.ts', () => ({ playNoise: () => undefined }));
import { FIREARM_CATALOG, FIREARM_KEYS } from './catalog.ts';
import { getWeaponSprintMultiplier, WEAPONS, zoneDamage } from './definitions.ts';
import { KNIFE_SLASH, KNIFE_STAB } from './melee.ts';
import { WEAPON_MAG_SIZE } from './types.ts';

describe('weapon definitions', () => {
  it('provides a definition consistent with each firearm catalog entry', () => {
    for (const key of FIREARM_KEYS) {
      const definition = WEAPONS[key];
      const catalog = FIREARM_CATALOG[key];
      expect(definition.name).toBe(catalog.name);
      expect(definition.magSize).toBe(catalog.magazine);
      expect(definition.magSize).toBe(WEAPON_MAG_SIZE[key]);
      if (!['pistol', 'ar', 'sniper', 'mp5'].includes(key)) {
        expect(definition.weight).toBe(catalog.weight);
        expect(definition.fireRate).toBe(catalog.interval);
        expect(definition.damage).toBe(catalog.damage);
        expect(definition.hipSpread).toBe(catalog.spread);
      }
    }
  });

  it('uses explicit zone damage when supplied and the standard multipliers otherwise', () => {
    expect(zoneDamage(WEAPONS.pistol, 'head')).toBe(60);
    expect(zoneDamage(WEAPONS.sniper, 'arm')).toBe(30);
    expect(zoneDamage(WEAPONS.mp5, 'head')).toBe(44);
    expect(zoneDamage(WEAPONS.mp5, 'torso')).toBe(15);
    expect(zoneDamage(WEAPONS.mp5, 'arm')).toBe(6);
    expect(zoneDamage(WEAPONS.mp5, 'leg')).toBe(6);
    const ordinary = { ...WEAPONS.knife, damage: 10, zoneDamage: undefined };
    expect(zoneDamage(ordinary, 'head')).toBe(30);
    expect(zoneDamage(ordinary, 'torso')).toBe(10);
    expect(zoneDamage(ordinary, 'arm')).toBe(5);
    expect(zoneDamage(ordinary, 'leg')).toBe(5);
  });

  it('applies weight-based sprint reduction with a lower bound', () => {
    expect(getWeaponSprintMultiplier(0.3)).toBe(1);
    expect(getWeaponSprintMultiplier(1)).toBe(1);
    expect(getWeaponSprintMultiplier(2)).toBeCloseTo(1 / 1.06);
    expect(getWeaponSprintMultiplier(100)).toBe(0.65);
  });

  it('keeps melee definition values tied to the melee rules', () => {
    expect(WEAPONS.knife.damage).toBe(KNIFE_SLASH.damage);
    expect(WEAPONS.knife.fireRate).toBe(KNIFE_SLASH.cooldown);
    expect(WEAPONS.knife.magSize).toBe(0);
    expect(KNIFE_STAB.damage).toBeGreaterThan(KNIFE_SLASH.damage);
    expect(WEAPONS.knife.sound()).toBeUndefined();
    expect(WEAPONS.knife.boltSound()).toBeUndefined();
  });
});
