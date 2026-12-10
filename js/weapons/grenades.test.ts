import { describe, expect, it } from 'vitest';
import {
  FLASH_RADIUS,
  GRENADES,
  GRENADE_KINDS,
  HE_MAX_DAMAGE,
  HE_RADIUS,
  createGrenadeCounts,
  flashStrength,
  heDamage,
  isGrenadeKind,
} from './grenades.ts';

describe('grenade data', () => {
  it('carries the classic per-life loadout on distinct keys', () => {
    expect(createGrenadeCounts()).toEqual({ he: 1, flash: 2, smoke: 1 });
    const keys = GRENADE_KINDS.map((k) => GRENADES[k].key);
    expect(new Set(keys).size).toBe(GRENADE_KINDS.length);
    // 1-4 are weapons and armor
    for (const key of keys) expect(['1', '2', '3', '4']).not.toContain(key);
  });

  it('validates kinds', () => {
    expect(isGrenadeKind('smoke')).toBe(true);
    expect(isGrenadeKind('nuke')).toBe(false);
    expect(isGrenadeKind(undefined)).toBe(false);
  });

  it('falls off HE damage linearly to the blast radius', () => {
    expect(heDamage(0)).toBe(HE_MAX_DAMAGE);
    expect(heDamage(HE_RADIUS / 2)).toBe(Math.round(HE_MAX_DAMAGE / 2));
    expect(heDamage(HE_RADIUS)).toBe(0);
    expect(heDamage(Number.NaN)).toBe(0);
  });

  it('blinds most when close and facing the flash', () => {
    expect(flashStrength(1, 1)).toBe(1);
    expect(flashStrength(1, -1)).toBeLessThan(0.3);
    expect(flashStrength(FLASH_RADIUS / 2, 1)).toBeLessThan(flashStrength(2, 1));
    expect(flashStrength(FLASH_RADIUS, 1)).toBe(0);
  });
});
