import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
  switchSound: vi.fn(),
  reloadStart: vi.fn(),
  hud: vi.fn(),
  finishHand: vi.fn(),
  setModel: vi.fn(),
  usingArmor: vi.fn(() => false),
  cancelArmor: vi.fn(),
  cancelInspect: vi.fn(),
}));
vi.mock('../audio/audio.ts', () => ({ playNoise: vi.fn() }));
vi.mock('../audio/sounds.ts', () => ({
  sounds: new Proxy(
    {},
    {
      get: (_, key) =>
        key === 'switchWeapon' ? f.switchSound : key === 'reloadStart' ? f.reloadStart : vi.fn(),
    },
  ),
}));
vi.mock('../ui/hud.ts', () => ({ updateHUD: f.hud }));
vi.mock('../models/weapons/viewmodel.ts', () => ({
  finishWeaponHandSwitch: f.finishHand,
  gunGroup: { visible: true },
  setActiveWeaponModel: f.setModel,
}));
vi.mock('./armor.ts', () => ({ isUsingArmor: f.usingArmor, cancelArmorUse: f.cancelArmor }));
vi.mock('./weapon-inspect.ts', () => ({ cancelWeaponInspect: f.cancelInspect }));
vi.mock('./input.ts', () => ({ input: { adsHeld: false } }));
import { game, getEquippedWeapon } from '../state.ts';
import { input } from './input.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import {
  applyWeaponInventory,
  beginBuyWindow,
  buySoloWeapon,
  endBuyWindow,
  getBuySeconds,
  resetWeaponLoadout,
  startReload,
  switchWeapon,
  switchWeaponSlot,
} from './weapon-actions.ts';

describe('weapon actions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    f.usingArmor.mockReturnValue(false);
    game.started = true;
    game.gameOver = false;
    game.mode = 'solo';
    game.kit = 'assault';
    resetWeaponLoadout(['pistol', 'ar']);
    game.weapon.switching = false;
    input.adsHeld = false;
  });

  it('switches to a valid slot, retains mag ammo, and refuses unavailable guns', () => {
    game.weapon.ammo = 8;
    switchWeaponSlot(0);
    expect(game.currentWeaponKey).toBe('pistol');
    expect(game.magAmmo.ar).toBe(8);
    expect(game.weapon.switching).toBe(true);
    expect(f.switchSound).toHaveBeenCalled();
    game.weapon.switching = false;
    switchWeapon('sniper');
    expect(game.currentWeaponKey).toBe('pistol');
    switchWeaponSlot(1);
    expect(game.weapon.ammo).toBe(8);
  });

  it('handles an empty inventory and pickup ammo', () => {
    applyWeaponInventory([null, null], null);
    expect(gunGroup.visible).toBe(false);
    expect(game.weapon.ammo).toBe(0);
    expect(getEquippedWeapon()).toBe(null);
    applyWeaponInventory(['pistol', null], 'pistol', { weapon: 'pistol', ammo: 3 });
    expect(game.weapon.ammo).toBe(3);
    expect(f.setModel).toHaveBeenCalledWith('pistol');
  });

  it('keeps the active weapon when armored and reselected without a key', () => {
    game.weaponSlots = ['pistol', 'ar'];
    game.currentWeaponKey = 'ar';
    game.weapon.switching = false;
    f.usingArmor.mockReturnValue(true);
    f.cancelInspect.mockClear();
    switchWeapon();
    expect(f.cancelArmor).toHaveBeenCalledOnce();
    expect(game.currentWeaponKey).toBe('ar');

    game.weapon.switching = false;
    f.usingArmor.mockReturnValue(false);
    vi.clearAllMocks();
    switchWeapon('ar');
    expect(f.cancelArmor).not.toHaveBeenCalled();
    expect(f.switchSound).not.toHaveBeenCalled();
  });

  it('switches by fallback and previous weapon when no key is given', () => {
    game.currentWeaponKey = 'sniper';
    switchWeapon();
    expect(game.currentWeaponKey).toBe('pistol');

    game.weapon.switching = false;
    switchWeaponSlot(1);
    expect(game.currentWeaponKey).toBe('ar');
    game.weapon.switching = false;
    switchWeapon();
    expect(game.currentWeaponKey).toBe('pistol');

    game.weaponSlots = [null, 'ar'];
    switchWeaponSlot(0);
    expect(game.currentWeaponKey).toBe('pistol');
  });

  it('refills the equipped weapon when picking up matching ammo', () => {
    applyWeaponInventory(game.weaponSlots, 'ar', { weapon: 'ar', ammo: 3 });
    expect(game.weapon.ammo).toBe(3);
  });

  it('returns early when the inventory re-equips the same weapon', () => {
    applyWeaponInventory(game.weaponSlots, game.currentWeaponKey);
    expect(f.switchSound).not.toHaveBeenCalled();
    expect(f.hud).not.toHaveBeenCalled();
    expect(f.cancelArmor).not.toHaveBeenCalled();
  });

  it('queues reload during armor use and starts it afterward', () => {
    game.currentWeaponKey = 'ar';
    game.weaponSlots = ['pistol', 'ar'];
    f.usingArmor.mockReturnValue(true);
    startReload(false);
    expect(game.weapon.reloadOnRelease).toBe(true);
    expect(game.weapon.reloading).toBe(false);
    f.usingArmor.mockReturnValue(false);
    startReload();
    expect(game.weapon.reloading).toBe(true);
    expect(game.weapon.reloadOnRelease).toBe(false);
    expect(game.weapon.reloadTimer).toBeGreaterThan(0);
    expect(f.reloadStart).toHaveBeenCalled();
    game.currentWeaponKey = 'knife';
    startReload();
    expect(f.reloadStart).toHaveBeenCalledTimes(1);
  });

  it('cancels armor use when the held weapon is reselected while armored', () => {
    game.weaponSlots = ['pistol', 'ar'];
    game.currentWeaponKey = 'ar';
    f.usingArmor.mockReturnValue(true);
    f.cancelInspect.mockClear();
    switchWeapon('ar');
    expect(f.cancelArmor).toHaveBeenCalledOnce();
    expect(f.cancelInspect).toHaveBeenCalledOnce();
    expect(f.switchSound).toHaveBeenCalledOnce();
    expect(game.currentWeaponKey).toBe('ar');

    vi.clearAllMocks();
    f.usingArmor.mockReturnValue(false);
    switchWeapon('ar');
    expect(f.cancelArmor).not.toHaveBeenCalled();
    expect(f.switchSound).not.toHaveBeenCalled();
  });

  it('opens a timed buy window and equips an allowed gun', () => {
    vi.spyOn(performance, 'now').mockReturnValue(1000);
    expect(getBuySeconds()).toBe(0);
    beginBuyWindow();
    expect(getBuySeconds()).toBeGreaterThan(0);
    expect(buySoloWeapon('ak47')).toBe(true);
    expect(game.currentWeaponKey).toBe('ak47');
    game.mode = 'mp';
    expect(buySoloWeapon('ak47')).toBe(false);
    game.gameOver = true;
    expect(getBuySeconds()).toBe(0);
  });

  it('never shortens an open buy window and closes it on demand', () => {
    game.gameOver = false;
    game.started = true;
    const now = vi.spyOn(performance, 'now').mockReturnValue(50_000);
    endBuyWindow();
    beginBuyWindow(25_000);
    beginBuyWindow(10_000); // a respawn during the opening window keeps the longer one
    expect(getBuySeconds()).toBe(25);
    now.mockReturnValue(70_000);
    beginBuyWindow(10_000); // later respawns reopen a short window
    expect(getBuySeconds()).toBe(10);
    endBuyWindow();
    expect(getBuySeconds()).toBe(0);
  });
});
