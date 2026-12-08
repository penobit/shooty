// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('../audio/audio.ts', () => ({ playNoise: vi.fn() }));
vi.mock('../audio/sounds.ts', () => ({ sounds: new Proxy({}, { get: () => vi.fn() }) }));
vi.mock('./input.ts', () => ({ input: { adsHeld: false } }));
vi.mock('./armor.ts', () => ({ isUsingArmor: () => false }));
import { game } from '../state.ts';
import { input } from './input.ts';
import { getAds, lerp, supportsAds, updateAds } from './ads.ts';

describe('ADS helpers', () => {
  beforeEach(() => {
    game.currentWeaponKey = 'ar';
    game.weaponSlots = ['pistol', 'ar'];
    game.started = true;
    game.gameOver = false;
    game.weapon.reloading = false;
    game.weapon.switching = false;
    input.adsHeld = false;
    updateAds(100);
  });

  it('lerps and identifies weapons that support sights', () => {
    expect(lerp(2, 6, 0.25)).toBe(3);
    expect(supportsAds('ar')).toBe(true);
    expect(supportsAds('knife')).toBe(false);
    expect(supportsAds('elites')).toBe(false);
    expect(supportsAds(null)).toBe(false);
  });

  it('cancels a held aim while the weapon cannot aim', () => {
    input.adsHeld = true;
    updateAds(10);
    game.weapon.reloading = true;
    expect(updateAds(0.1)).toBeGreaterThan(0);
    expect(input.adsHeld).toBe(false);
    game.weapon.reloading = false;
    input.adsHeld = true;
    updateAds(10);
    game.gameOver = true;
    updateAds(0.1);
    expect(input.adsHeld).toBe(false);
  });

  it('snaps fully aimed and hip poses to their targets', () => {
    input.adsHeld = true;
    expect(updateAds(10)).toBe(1);
    input.adsHeld = false;
    expect(updateAds(10)).toBe(0);
  });

  it('smooths toward aim and cancels aim when the equipped weapon has no sights', () => {
    input.adsHeld = true;
    expect(updateAds(0.2)).toBeGreaterThan(0);
    game.currentWeaponKey = 'knife';
    expect(updateAds(0.1)).toBe(0);
    expect(input.adsHeld).toBe(false);
    expect(getAds()).toBe(0);
  });
});
