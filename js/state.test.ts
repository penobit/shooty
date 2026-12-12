import { afterEach, describe, expect, it, vi } from 'vitest';
vi.mock('./audio/audio.ts', () => ({ playNoise: vi.fn() }));
vi.mock('./audio/sounds.ts', () => ({ sounds: {} }));
import {
  applyStoredLoadout,
  createMagAmmo,
  createWeaponState,
  game,
  getEquippedWeapon,
  setKit,
  storedLoadout,
} from './state.ts';
import * as store from './storage/store.ts';
import { getLoadout, setLoadout } from './storage/store.ts';
import { DEFAULT_LOADOUT } from './weapons/loadout.ts';

afterEach(() => {
  vi.restoreAllMocks();
  setLoadout({ ...DEFAULT_LOADOUT });
  game.started = false;
  applyStoredLoadout();
});

describe('game state helpers', () => {
  it('creates magazine and weapon state from definitions', () => {
    expect(createWeaponState('knife').reserve).toBe(0);
    expect(createWeaponState('ar').ammo).toBeGreaterThan(0);
    expect(createMagAmmo().ar).toBe(createWeaponState('ar').ammo);
  });

  it('starts with the default loadout before the store is loaded', () => {
    expect(game.loadout).toEqual(DEFAULT_LOADOUT);
    expect(game.kit).toBe(DEFAULT_LOADOUT.kit);
    expect(game.weaponSlots).toEqual([DEFAULT_LOADOUT.secondary, DEFAULT_LOADOUT.primary]);
  });

  it('only returns equipped weapons that are in the inventory', () => {
    game.weaponSlots = ['pistol', 'sniper'];
    game.currentWeaponKey = 'ar';
    expect(getEquippedWeapon()).toBeNull();
    game.currentWeaponKey = 'knife';
    expect(getEquippedWeapon()).toBe('knife');
    game.currentWeaponKey = 'sniper';
    expect(getEquippedWeapon()).toBe('sniper');
  });
});

describe('active loadout', () => {
  it('applies the stored loadout only when asked (next spawn)', () => {
    game.started = true;
    applyStoredLoadout();
    setLoadout({ kit: 'engineer', primary: 'xm1014', secondary: 'glock' });
    expect(game.loadout).toEqual(DEFAULT_LOADOUT);
    expect(applyStoredLoadout()).toEqual({
      kit: 'engineer',
      primary: 'xm1014',
      secondary: 'glock',
    });
    expect(game.loadout.primary).toBe('xm1014');
    expect(game.kit).toBe('engineer');
  });

  it('repairs an invalid stored loadout', () => {
    vi.spyOn(store, 'getLoadout').mockReturnValueOnce({
      kit: 'recon',
      primary: 'ar',
      secondary: 'pistol',
    });
    expect(storedLoadout()).toEqual({ kit: 'recon', primary: 'sniper', secondary: 'pistol' });
  });

  it('setKit stores the kit and applies it immediately only outside a game', () => {
    setLoadout({ kit: 'assault', primary: 'ak47', secondary: 'usp' });
    setKit('medic');
    expect(getLoadout()).toEqual({ kit: 'medic', primary: 'm249', secondary: 'usp' });
    expect(game.kit).toBe('medic');

    game.started = true;
    setKit('recon');
    expect(getLoadout().kit).toBe('recon');
    expect(game.kit).toBe('medic');
  });
});
