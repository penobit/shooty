// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PerspectiveCamera } from 'three';
vi.mock('./execution.ts', () => ({ trySoloExecution: vi.fn() }));
vi.mock('./grenade-drops.ts', () => ({ interactGrenadeDrop: vi.fn(() => false) }));
vi.mock('./grenades.ts', () => ({
  prepareGrenade: vi.fn(),
  throwGrenade: vi.fn(),
  cancelGrenadeThrow: vi.fn(),
}));

const f = vi.hoisted(() => ({
  switchWeapon: vi.fn(),
  slot: vi.fn(),
  reload: vi.fn(),
  inspect: vi.fn(),
  cancelInspect: vi.fn(),
  target: vi.fn<() => { id: number } | null>(() => null),
  drop: vi.fn(),
  interact: vi.fn(),
  prompt: vi.fn(),
  dead: vi.fn(() => false),
  pending: vi.fn(() => false),
  mpDrop: vi.fn(),
  showMenu: vi.fn(),
  useArmor: vi.fn(),
  ads: vi.fn(() => 0),
  hideLegs: vi.fn(),
  toggleHand: vi.fn(),
  ping: vi.fn(),
  adsSupported: vi.fn(() => true),
  weapon: vi.fn<() => 'ar' | 'knife'>(() => 'ar'),
}));
vi.mock('../entities/player.ts', () => ({ player: { yaw: 0, pitch: 0 } }));
vi.mock('../state.ts', () => ({
  game: {
    started: true,
    gameOver: false,
    mode: 'solo',
    currentWeaponKey: 'ar',
    weapon: { reloading: false, switching: false, ammo: 0 },
  },
  getEquippedWeapon: () => f.weapon(),
}));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: { ar: { adsSensMul: 0.6, magSize: 30 }, knife: { adsSensMul: 1, magSize: 0 } },
}));
vi.mock('./weapon-actions.ts', () => ({
  switchWeapon: f.switchWeapon,
  switchWeaponSlot: f.slot,
  startReload: f.reload,
}));
vi.mock('./weapon-inspect.ts', () => ({
  startWeaponInspect: f.inspect,
  cancelWeaponInspect: f.cancelInspect,
}));
vi.mock('./weapon-drops.ts', () => ({
  getTargetedWeaponDrop: f.target,
  handleSoloWeaponDrop: f.drop,
  handleSoloWeaponInteract: f.interact,
  updateWeaponPickupPrompt: f.prompt,
}));
vi.mock('./mp-game.ts', () => ({
  isLocalDead: f.dead,
  isMultiplayerWeaponActionPending: f.pending,
  mpInteractWithDroppedWeapon: f.mpDrop,
}));
vi.mock('../ui/hud.ts', () => ({ msgEl: document.createElement('div'), showMenu: f.showMenu }));
vi.mock('./armor.ts', () => ({ useArmor: f.useArmor }));
vi.mock('../core/scene.ts', () => ({ camera: new PerspectiveCamera(75) }));
vi.mock('./ads.ts', () => ({ getAds: f.ads, HIP_FOV: 75, supportsAds: f.adsSupported }));
vi.mock('../models/slide-legs.ts', () => ({ hideSlideLegs: f.hideLegs }));
vi.mock('../models/weapons/viewmodel.ts', () => ({ toggleWeaponHand: f.toggleHand }));
vi.mock('./pings.ts', () => ({ pingAtCrosshair: f.ping }));
import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import { msgEl } from '../ui/hud.ts';
import { input } from './input.ts';
import { setLocalDownedFlag } from './downed-state.ts';
import {
  getActiveHoldAction,
  registerHoldActionProvider,
  resetHoldActions,
  setHoldActionSender,
  type HoldActionCandidate,
} from './hold-action.ts';

describe('input handlers', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    input.keys = {};
    input.pointerLocked = true;
    input.adsHeld = false;
    input.secondaryDown = false;
    input.mouseDown = false;
    game.started = true;
    game.gameOver = false;
    game.mode = 'solo';
    game.weapon.reloading = false;
    game.weapon.switching = false;
    player.pitch = 0;
    player.yaw = 0;
    f.dead.mockReturnValue(false);
    f.pending.mockReturnValue(false);
    f.weapon.mockReturnValue('ar');
    f.adsSupported.mockReturnValue(true);
    game.currentWeaponKey = 'ar';
    game.weapon.ammo = 0;
  });

  it('tracks keyboard state and one-shot stance presses', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'w' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'c' }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Control' }));
    expect(input.keys.w).toBe(true);
    expect(input.crouchPressed).toBe(true);
    expect(input.pronePressed).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'w' }));
    expect(input.keys.w).toBe(false);
    input.jumpBlockedUntilRelease = true;
    document.dispatchEvent(new KeyboardEvent('keyup', { key: ' ' }));
    expect(input.jumpBlockedUntilRelease).toBe(false);
  });

  it('keeps left and right mouse buttons independent and slows aimed look', () => {
    document.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2 }));
    expect(input.secondaryDown).toBe(true);
    expect(input.adsHeld).toBe(true);
    document.dispatchEvent(new MouseEvent('mousedown', { button: 0, buttons: 3 }));
    expect(input.mouseDown).toBe(true);
    expect(input.secondaryDown).toBe(true);
    document.dispatchEvent(new MouseEvent('mouseup', { button: 0, buttons: 2 }));
    expect(input.mouseDown).toBe(false);
    expect(input.secondaryDown).toBe(true);
    f.ads.mockReturnValue(1);
    document.dispatchEvent(new MouseEvent('mousemove', { movementX: 100, movementY: -100 }));
    expect(player.yaw).toBeLessThan(0);
    expect(player.pitch).toBeGreaterThan(0);
  });

  it('tracks pointer lock changes and handles the unlocked menu', () => {
    Object.defineProperty(document, 'pointerLockElement', {
      configurable: true,
      value: document.body,
    });
    document.dispatchEvent(new Event('pointerlockchange'));
    expect(input.pointerLocked).toBe(true);
    expect(msgEl.classList.contains('hidden')).toBe(true);

    Object.defineProperty(document, 'pointerLockElement', { configurable: true, value: null });
    input.adsHeld = true;
    input.secondaryDown = true;
    game.gameOver = false;
    document.dispatchEvent(new Event('pointerlockchange'));
    expect(input.pointerLocked).toBe(false);
    expect(input.adsHeld).toBe(false);
    expect(input.secondaryDown).toBe(false);
    expect(f.cancelInspect).toHaveBeenCalledOnce();
    expect(f.prompt).toHaveBeenCalledWith(false);
    expect(f.hideLegs).toHaveBeenCalledOnce();
    expect(f.showMenu).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    game.gameOver = true;
    document.dispatchEvent(new Event('pointerlockchange'));
    expect(f.showMenu).not.toHaveBeenCalled();
  });

  it('only starts aiming for weapons with sights and ignores bad aim transitions', () => {
    f.adsSupported.mockReturnValue(false);
    document.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2 }));
    expect(input.adsHeld).toBe(false);
    expect(f.cancelInspect).not.toHaveBeenCalled();

    f.weapon.mockReturnValue('knife');
    document.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2 }));
    expect(f.cancelInspect).toHaveBeenCalledOnce();

    f.adsSupported.mockReturnValue(true);
    f.weapon.mockReturnValue('ar');
    input.pointerLocked = false;
    document.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2 }));
    expect(input.adsHeld).toBe(false);

    input.pointerLocked = true;
    input.adsHeld = true;
    document.dispatchEvent(new MouseEvent('mousedown', { button: 2, buttons: 2 }));
    expect(input.adsHeld).toBe(true);

    input.adsHeld = true;
    document.dispatchEvent(new MouseEvent('mouseup', { button: 2, buttons: 2 }));
    expect(input.adsHeld).toBe(true);
    expect(input.secondaryDown).toBe(true);
    document.dispatchEvent(new MouseEvent('mouseup', { button: 2, buttons: 0 }));
    expect(input.adsHeld).toBe(false);
    expect(input.secondaryDown).toBe(false);
  });

  it('ignores game keys while unlocked, dead, or waiting on multiplayer', () => {
    input.pointerLocked = false;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ' }));
    expect(f.switchWeapon).not.toHaveBeenCalled();

    input.pointerLocked = true;
    f.dead.mockReturnValue(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ' }));
    expect(f.switchWeapon).not.toHaveBeenCalled();

    f.dead.mockReturnValue(false);
    f.pending.mockReturnValue(true);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ' }));
    expect(f.switchWeapon).not.toHaveBeenCalled();
  });

  it('ignores repeated weapon action presses and obeys reload guards', () => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', code: 'KeyH', repeat: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF', repeat: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG', repeat: true }));
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'e', code: 'KeyE', repeat: true }));
    expect(f.toggleHand).not.toHaveBeenCalled();
    expect(f.drop).not.toHaveBeenCalled();
    expect(f.interact).not.toHaveBeenCalled();
    expect(f.inspect).not.toHaveBeenCalled();

    game.weapon.ammo = 30;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR' }));
    expect(f.reload).not.toHaveBeenCalled();

    game.weapon.reloading = true;
    game.weapon.ammo = 1;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR' }));
    expect(f.reload).not.toHaveBeenCalled();

    game.weapon.reloading = false;
    game.weapon.switching = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', code: 'KeyR' }));
    expect(f.reload).not.toHaveBeenCalled();
  });

  it('handles context menus, shift, space, and mouse look while unlocked', () => {
    const menu = new MouseEvent('contextmenu', { cancelable: true });
    document.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift' }));
    expect(input.keys.shift).toBe(true);
    document.dispatchEvent(new KeyboardEvent('keyup', { key: 'Shift' }));
    expect(input.keys.shift).toBe(false);

    const space = new KeyboardEvent('keydown', { key: ' ', cancelable: true });
    document.dispatchEvent(space);
    expect(space.defaultPrevented).toBe(true);

    input.pointerLocked = false;
    const yaw = player.yaw;
    document.dispatchEvent(new MouseEvent('mousemove', { movementX: 10, movementY: 10 }));
    expect(player.yaw).toBe(yaw);
  });

  it('routes pickups to F and weapon drops to G, and clears aim on switch', () => {
    game.mode = 'mp';
    f.target.mockReturnValue({ id: 9 });
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF' }));
    expect(f.mpDrop).toHaveBeenCalledWith(9);

    vi.clearAllMocks();
    f.target.mockReturnValue(null);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF' }));
    expect(f.mpDrop).not.toHaveBeenCalled();

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG' }));
    expect(f.mpDrop).toHaveBeenCalledWith(null);

    game.mode = 'solo';
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'f', code: 'KeyF' }));
    expect(f.interact).toHaveBeenCalledOnce();
    expect(f.drop).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG' }));
    expect(f.drop).toHaveBeenCalledOnce();

    game.weapon.switching = true;
    input.adsHeld = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'q', code: 'KeyQ' }));
    expect(input.adsHeld).toBe(false);
  });

  it('routes weapon, armor and ping keys and ignores the removed buy key', () => {
    for (const [key, code] of [
      ['q', 'KeyQ'],
      ['1', 'Digit1'],
      ['2', 'Digit2'],
      ['3', 'Digit3'],
      ['4', 'Digit4'],
      ['r', 'KeyR'],
      ['i', 'KeyI'],
      ['h', 'KeyH'],
      ['f', 'KeyF'],
      ['g', 'KeyG'],
    ]) {
      document.dispatchEvent(new KeyboardEvent('keydown', { key, code }));
    }
    expect(f.switchWeapon).toHaveBeenCalled();
    expect(f.slot).toHaveBeenCalledTimes(2);
    expect(f.useArmor).toHaveBeenCalledOnce();
    expect(f.reload).toHaveBeenCalledOnce();
    expect(f.inspect).toHaveBeenCalledOnce();
    expect(f.toggleHand).toHaveBeenCalledOnce();
    expect(f.interact).toHaveBeenCalledOnce();
    expect(f.drop).toHaveBeenCalledOnce();
    vi.clearAllMocks();
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'b', code: 'KeyB' }));
    expect(f.switchWeapon).not.toHaveBeenCalled();
    expect(f.slot).not.toHaveBeenCalled();
    expect(f.useArmor).not.toHaveBeenCalled();
    expect(f.reload).not.toHaveBeenCalled();
    expect(f.inspect).not.toHaveBeenCalled();
    expect(f.toggleHand).not.toHaveBeenCalled();
    expect(f.interact).not.toHaveBeenCalled();
    expect(f.drop).not.toHaveBeenCalled();
    document.dispatchEvent(new MouseEvent('mousedown', { button: 1, buttons: 4 }));
    expect(f.ping).toHaveBeenCalledOnce();
  });

  describe('hold F actions', () => {
    const start = vi.fn();
    const cancel = vi.fn();
    let offer: HoldActionCandidate | null = null;
    const press = (type: 'keydown' | 'keyup', repeat = false): void => {
      document.dispatchEvent(new KeyboardEvent(type, { key: 'f', code: 'KeyF', repeat }));
    };

    beforeEach(() => {
      start.mockClear();
      cancel.mockClear();
      resetHoldActions();
      setLocalDownedFlag(false);
      setHoldActionSender({ start, cancel });
      offer = null;
      registerHoldActionProvider(() => offer);
    });

    it('starts the offered revive on keydown and cancels it on keyup', () => {
      offer = { kind: 'revive', target: 'mate', label: 'REVIVE MATE' };
      press('keydown');
      press('keydown', true);
      expect(start).toHaveBeenCalledTimes(1);
      expect(start).toHaveBeenCalledWith('revive', 'mate');
      expect(getActiveHoldAction()?.kind).toBe('revive');
      expect(f.interact).not.toHaveBeenCalled();
      press('keyup');
      expect(cancel).toHaveBeenCalledTimes(1);
      expect(getActiveHoldAction()).toBeNull();
    });

    it('keeps F as the weapon pickup without a hold target', () => {
      press('keydown');
      expect(start).not.toHaveBeenCalled();
      expect(f.interact).toHaveBeenCalledOnce();
      press('keyup');
      expect(cancel).not.toHaveBeenCalled();
    });

    it('blocks pickups, switching, reloads and plates while downed', () => {
      setLocalDownedFlag(true);
      offer = { kind: 'revive', target: 'mate', label: 'REVIVE MATE' };
      press('keydown');
      for (const key of ['q', '1', '2', '3', '4', 'r']) {
        document.dispatchEvent(new KeyboardEvent('keydown', { key }));
      }
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'g', code: 'KeyG' }));
      expect(start).not.toHaveBeenCalled();
      expect(f.interact).not.toHaveBeenCalled();
      expect(f.switchWeapon).not.toHaveBeenCalled();
      expect(f.slot).not.toHaveBeenCalled();
      expect(f.useArmor).not.toHaveBeenCalled();
      expect(f.reload).not.toHaveBeenCalled();
      expect(f.drop).not.toHaveBeenCalled();
      setLocalDownedFlag(false);
    });

    it('cancels a running hold when the pointer lock is lost', () => {
      offer = { kind: 'revive', target: 'mate', label: 'REVIVE MATE' };
      press('keydown');
      document.dispatchEvent(new Event('pointerlockchange'));
      expect(cancel).toHaveBeenCalledOnce();
      input.pointerLocked = true;
    });
  });
});
