import { describe, expect, it } from 'vitest';
import { FIREARM_CATALOG, FIREARM_KEYS } from './catalog.ts';
import {
  getDualPistolHand,
  getWeaponSlot,
  WEAPON_INTERACT_RANGE,
  WEAPON_WALKOVER_RADIUS,
  WEAPON_WALKOVER_HEIGHT,
  BUY_WINDOW_MS,
} from './inventory.ts';
import { WEAPON_MAG_SIZE } from './types.ts';

describe('weapon inventory rules', () => {
  it('assigns every firearm to a slot based on its catalog category', () => {
    for (const weapon of FIREARM_KEYS) {
      expect(getWeaponSlot(weapon)).toBe(FIREARM_CATALOG[weapon].category === 'Pistols' ? 0 : 1);
    }
  });

  it('keeps magazine capacities aligned with the catalog, including knife', () => {
    expect(WEAPON_MAG_SIZE.knife).toBe(0);
    for (const weapon of FIREARM_KEYS)
      expect(WEAPON_MAG_SIZE[weapon]).toBe(FIREARM_CATALOG[weapon].magazine);
  });

  it('alternates dual pistol hands by the number of rounds fired', () => {
    expect(getDualPistolHand(30)).toBe('right');
    expect(getDualPistolHand(29)).toBe('left');
    expect(getDualPistolHand(28)).toBe('right');
    expect(getDualPistolHand(0)).toBe('right');
  });

  it('exposes usable interaction thresholds', () => {
    expect(WEAPON_INTERACT_RANGE).toBeGreaterThan(WEAPON_WALKOVER_RADIUS);
    expect(WEAPON_WALKOVER_HEIGHT).toBeGreaterThan(0);
    expect(BUY_WINDOW_MS).toBe(25_000);
  });
});
