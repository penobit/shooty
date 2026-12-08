import { describe, expect, it, vi } from 'vitest';
vi.mock('./audio/audio.ts', () => ({ playNoise: vi.fn() }));
vi.mock('./audio/sounds.ts', () => ({ sounds: {} }));
import { createMagAmmo, createWeaponState, game, getEquippedWeapon, setKit } from './state.ts';

describe('game state helpers', () => {
  it('creates magazine and weapon state from definitions', () => {
    expect(createWeaponState('knife').reserve).toBe(0);
    expect(createWeaponState('ar').ammo).toBeGreaterThan(0);
    expect(createMagAmmo().ar).toBe(createWeaponState('ar').ammo);
  });

  it('tracks kit changes and only returns equipped weapons in the loadout', () => {
    const original = game.kit;
    const originalSlots = [...game.weaponSlots] as typeof game.weaponSlots;
    const originalKey = game.currentWeaponKey;
    setKit('recon');
    expect(game.kit).toBe('recon');
    game.weaponSlots = ['sniper', 'pistol'];
    game.currentWeaponKey = 'ar';
    expect(getEquippedWeapon()).toBeNull();
    game.currentWeaponKey = 'knife';
    expect(getEquippedWeapon()).toBe('knife');
    setKit(original);
    game.weaponSlots = originalSlots;
    game.currentWeaponKey = originalKey;
  });

  it('restores a saved kit and falls back when storage fails', async () => {
    vi.stubGlobal('localStorage', { getItem: () => 'recon', setItem: vi.fn() });
    vi.resetModules();
    let loaded = await import('./state.ts');
    expect(loaded.game.kit).toBe('recon');
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: vi.fn(),
    });
    vi.resetModules();
    loaded = await import('./state.ts');
    expect(loaded.game.kit).toBe('assault');
    vi.unstubAllGlobals();
  });
});
