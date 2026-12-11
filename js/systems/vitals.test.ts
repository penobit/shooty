import { describe, expect, it } from 'vitest';
import {
  DOWNED_MAX_HIT,
  LOW_HEALTH_FRACTION,
  MAX_ARMOR_HP,
  PLATE_ARMOR,
  REGEN_DELAY_MS,
  REGEN_PER_SEC,
} from '../net/protocol.ts';
import {
  applyDamage,
  applyDownedDamage,
  applyPlate,
  bloodAmount,
  desaturation,
  regenerate,
} from './vitals.ts';

describe('applyDamage', () => {
  it('soaks damage with armor first', () => {
    expect(applyDamage({ hp: 100, armor: 50 }, 30)).toEqual({
      hp: 100,
      armor: 20,
      dealt: 30,
      armorBroke: false,
    });
  });

  it('overflows into hp and reports the break', () => {
    expect(applyDamage({ hp: 100, armor: 20 }, 50)).toEqual({
      hp: 70,
      armor: 0,
      dealt: 50,
      armorBroke: true,
    });
  });

  it('never reports a break without armor and clamps hp at zero', () => {
    const r = applyDamage({ hp: 10, armor: 0 }, 40);
    expect(r).toEqual({ hp: 0, armor: 0, dealt: 10, armorBroke: false });
  });

  it('ignores negative and non-finite damage', () => {
    expect(applyDamage({ hp: 50, armor: 10 }, -5).dealt).toBe(0);
    expect(applyDamage({ hp: 50, armor: 10 }, Number.NaN)).toMatchObject({ hp: 50, armor: 10 });
  });
});

describe('applyDownedDamage', () => {
  it('caps each hit so finishing takes several shots', () => {
    expect(applyDownedDamage(100, 1000)).toBe(100 - DOWNED_MAX_HIT);
    expect(applyDownedDamage(5, 50)).toBe(0);
  });
});

describe('regenerate', () => {
  it('waits for the delay after the last damage', () => {
    expect(regenerate(50, 100, REGEN_DELAY_MS - 1, 100)).toBe(50);
  });

  it('heals at the regen rate, counting only time past the delay', () => {
    expect(regenerate(50, 100, REGEN_DELAY_MS + 5000, 1000)).toBeCloseTo(50 + REGEN_PER_SEC);
    expect(regenerate(50, 100, REGEN_DELAY_MS + 500, 1000)).toBeCloseTo(50 + REGEN_PER_SEC / 2);
  });

  it('caps at max hp and never revives the dead', () => {
    expect(regenerate(99, 100, 1e9, 10_000)).toBe(100);
    expect(regenerate(0, 100, 1e9, 1000)).toBe(0);
  });
});

describe('applyPlate', () => {
  it('restores one plate of armor up to the cap', () => {
    expect(applyPlate(0)).toBe(PLATE_ARMOR);
    expect(applyPlate(MAX_ARMOR_HP - 10)).toBe(MAX_ARMOR_HP);
  });
});

describe('screen effects', () => {
  it('desaturates only at or below the low-health threshold', () => {
    expect(desaturation(LOW_HEALTH_FRACTION + 0.01, LOW_HEALTH_FRACTION)).toBe(0);
    expect(desaturation(LOW_HEALTH_FRACTION, LOW_HEALTH_FRACTION)).toBeCloseTo(0.4);
    expect(desaturation(0, LOW_HEALTH_FRACTION)).toBe(1);
  });

  it('grows blood with damage taken', () => {
    expect(bloodAmount(1)).toBe(0);
    expect(bloodAmount(0.25)).toBeCloseTo(0.75);
    expect(bloodAmount(-1)).toBe(1);
    expect(bloodAmount(2)).toBe(0);
  });
});
