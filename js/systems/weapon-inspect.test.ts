import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Euler, Vector3 } from 'three';

const deps = vi.hoisted(() => ({ ads: vi.fn(() => 0), armor: vi.fn(() => false) }));
vi.mock('../state.ts', () => ({
  game: {
    started: true,
    gameOver: false,
    currentWeaponKey: 'ar',
    weaponSlots: ['pistol', 'ar'],
    weapon: {
      reloading: false,
      reloadOnRelease: false,
      switching: false,
      knifeAttack: null,
      boltCycleTimer: 0,
    },
  },
  getEquippedWeapon: () => 'ar',
}));
vi.mock('./input.ts', () => ({
  input: { pointerLocked: true, mouseDown: false, secondaryDown: false, adsHeld: false },
}));
vi.mock('./ads.ts', () => ({ getAds: deps.ads }));
vi.mock('./armor.ts', () => ({ isUsingArmor: deps.armor }));
import { game } from '../state.ts';
import { input } from './input.ts';
import { applyWeaponInspect, cancelWeaponInspect, startWeaponInspect } from './weapon-inspect.ts';

describe('weapon inspection', () => {
  beforeEach(() => {
    cancelWeaponInspect();
    game.started = true;
    game.gameOver = false;
    game.weapon.reloading = false;
    game.weapon.reloadOnRelease = false;
    game.weapon.switching = false;
    game.weapon.knifeAttack = null;
    game.weapon.boltCycleTimer = 0;
    input.pointerLocked = true;
    input.mouseDown = false;
    input.secondaryDown = false;
    input.adsHeld = false;
    deps.ads.mockReturnValue(0);
    deps.armor.mockReturnValue(false);
  });

  it('animates the weapon and expires after its duration', () => {
    const pos = new Vector3();
    const rot = new Euler();
    applyWeaponInspect(1, pos, rot);
    expect(pos.length()).toBe(0);
    startWeaponInspect();
    startWeaponInspect();
    applyWeaponInspect(0.5, pos, rot);
    expect(pos.y).toBeGreaterThan(0);
    expect(rot.y).toBeGreaterThan(0);
    applyWeaponInspect(2, pos, rot);
    const previous = pos.clone();
    applyWeaponInspect(0.1, pos, rot);
    expect(pos).toEqual(previous);
  });

  it('rejects blocked states and cancels an active inspection when aim begins', () => {
    const pos = new Vector3();
    const rot = new Euler();
    input.pointerLocked = false;
    startWeaponInspect();
    applyWeaponInspect(0.5, pos, rot);
    expect(pos.length()).toBe(0);
    input.pointerLocked = true;
    startWeaponInspect();
    deps.ads.mockReturnValue(0.5);
    applyWeaponInspect(0.5, pos, rot);
    expect(pos.length()).toBe(0);
    deps.ads.mockReturnValue(0);
    game.weapon.reloading = true;
    startWeaponInspect();
    applyWeaponInspect(0.5, pos, rot);
    expect(pos.length()).toBe(0);
    game.weapon.reloading = false;
    deps.armor.mockReturnValue(true);
    startWeaponInspect();
    applyWeaponInspect(0.5, pos, rot);
    expect(pos.length()).toBe(0);
  });
});
