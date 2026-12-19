import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, Vector3 } from 'three';

const deps = vi.hoisted(() => ({
  add: vi.fn(),
  remove: vi.fn(),
  make: vi.fn(() => new Group()),
  grenade: vi.fn(() => new Group()),
  updateView: vi.fn(),
  hideView: vi.fn(),
  setBar: vi.fn(),
  hideBar: vi.fn(),
  hud: vi.fn(),
  flash: vi.fn(),
  switchSound: vi.fn(),
  reloadStart: vi.fn(),
  reloadEnd: vi.fn(),
}));
vi.mock('../core/scene.ts', () => ({ scene: { add: deps.add, remove: deps.remove } }));
vi.mock('../entities/player.ts', () => ({
  player: {
    hp: 50,
    maxHp: 100,
    armor: 20,
    maxArmor: 100,
    pos: new Vector3(0, 1.6, 0),
    stanceHeight: 1.6,
  },
}));
vi.mock('../entities/armor-pickups.ts', () => ({ createArmorPickupMesh: deps.make }));
vi.mock('./grenade-effects.ts', () => ({ createGrenadeMesh: deps.grenade }));
vi.mock('../state.ts', () => ({
  game: {
    started: true,
    gameOver: false,
    armor: 2,
    grenades: { explosive: 0, flash: 0, smoke: 0 },
    loadout: { grenade: 'flash' },
  },
}));
vi.mock('../audio/sounds.ts', () => ({
  sounds: {
    switchWeapon: deps.switchSound,
    reloadStart: deps.reloadStart,
    reloadEnd: deps.reloadEnd,
  },
}));
vi.mock('../ui/hud.ts', () => ({ updateHUD: deps.hud, flashMessage: deps.flash }));
vi.mock('../models/armor-viewmodel.ts', () => ({
  updateArmorViewmodel: deps.updateView,
  hideArmorViewmodel: deps.hideView,
}));
vi.mock('../ui/armor-bar.ts', () => ({ setArmorBar: deps.setBar, hideArmorBar: deps.hideBar }));
import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import {
  ARMOR_USE_TIME,
  cancelArmorUse,
  getArmorLower,
  getArmorUseProgress,
  canUseArmorPlate,
  isUsingArmor,
  registerKill,
  resetArmor,
  setPlateAppliedHandler,
  updateArmor,
  useArmor,
} from './armor.ts';

describe('armor system', () => {
  beforeEach(() => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    resetArmor();
    vi.clearAllMocks();
    game.started = true;
    game.gameOver = false;
    game.armor = 2;
    game.grenades = { explosive: 0, flash: 0, smoke: 0 };
    game.loadout.grenade = 'flash';
    player.hp = 50;
    player.armor = 20;
    setPlateAppliedHandler(null);
    player.pos.set(0, 1.6, 0);
  });

  it('uses a plate only when armor is missing and completes the timed action', () => {
    game.started = false;
    expect(useArmor()).toBe(false);
    game.started = true;
    expect(useArmor()).toBe(true);
    expect(useArmor()).toBe(false);
    updateArmor(1);
    expect(getArmorUseProgress()).toBeCloseTo(1 / ARMOR_USE_TIME);
    expect(getArmorLower()).toBeGreaterThan(0);
    updateArmor(1);
    expect(deps.switchSound).toHaveBeenCalled();
    expect(deps.reloadStart).toHaveBeenCalled();
    updateArmor(2);
    expect(isUsingArmor()).toBe(false);
    expect(game.armor).toBe(1);
    expect(player.armor).toBe(70);
    expect(player.hp).toBe(50);
    expect(deps.reloadEnd).toHaveBeenCalled();
    expect(deps.flash).toHaveBeenCalledWith('ARMOR APPLIED');
    expect(getArmorUseProgress()).toBe(0);
  });

  it('caps restored armor, refuses at full armor or without plates, and notifies the hook', () => {
    const applied = vi.fn();
    setPlateAppliedHandler(applied);
    player.armor = 80;
    expect(useArmor()).toBe(true);
    updateArmor(ARMOR_USE_TIME);
    expect(player.armor).toBe(100);
    expect(applied).toHaveBeenCalledTimes(1);
    expect(canUseArmorPlate()).toBe(false);
    expect(useArmor()).toBe(false);
    player.armor = 0;
    game.armor = 0;
    expect(canUseArmorPlate()).toBe(false);
    expect(useArmor()).toBe(false);
  });

  it('cancels without spending armor and settles gun back to ready pose', () => {
    expect(useArmor()).toBe(true);
    updateArmor(1);
    cancelArmorUse();
    expect(isUsingArmor()).toBe(false);
    expect(game.armor).toBe(2);
    updateArmor(2);
    expect(getArmorLower()).toBe(0);
    expect(deps.hideView).toHaveBeenCalled();
    cancelArmorUse();
    expect(useArmor()).toBe(true);
    game.gameOver = true;
    expect(isUsingArmor()).toBe(false);
  });

  it('spawns every fifth kill and collects a nearby plate up to the cap', () => {
    const pos = new Vector3(0, 0, 0);
    for (let i = 0; i < 4; i++) registerKill(pos);
    expect(deps.add).not.toHaveBeenCalled();
    registerKill(pos);
    expect(deps.add).toHaveBeenCalledTimes(1);
    game.armor = 4;
    updateArmor(0.1);
    expect(game.armor).toBe(5);
    expect(deps.remove).toHaveBeenCalledTimes(1);
    expect(deps.flash).toHaveBeenCalledWith('ARMOR +1 (MAX)');
    resetArmor();
    expect(deps.hideBar).toHaveBeenCalled();
  });

  it('keeps distant pickups until reset', () => {
    for (let i = 0; i < 5; i++) registerKill(new Vector3(10, 4, 10));
    updateArmor(0.2);
    expect(deps.remove).not.toHaveBeenCalled();
    resetArmor();
    expect(deps.remove).toHaveBeenCalledTimes(1);
  });

  it.each([
    [0.4, 'explosive', 'PRIMARY'],
    [0.8, 'smoke', 'SECONDARY'],
  ] as const)('drops and collects %s grenade choice', (roll, kind, label) => {
    game.loadout.grenade = 'smoke';
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(roll).mockReturnValue(0);
    for (let i = 0; i < 5; i++) registerKill(new Vector3(0, 0, 0));
    expect(deps.grenade).toHaveBeenCalledWith(kind);
    updateArmor(0.1);
    expect(game.grenades[kind]).toBe(1);
    expect(deps.flash).toHaveBeenCalledWith(`${label} GRENADE +1`);
  });

  it('caps grenade pickups at the normal carry limit', () => {
    game.grenades.explosive = 2;
    vi.spyOn(Math, 'random').mockReturnValueOnce(0).mockReturnValueOnce(0.4).mockReturnValue(0);
    for (let i = 0; i < 5; i++) registerKill(new Vector3(0, 0, 0));
    updateArmor(0.1);
    expect(game.grenades.explosive).toBe(2);
    expect(deps.flash).toHaveBeenCalledWith('PRIMARY GRENADE +1 (MAX)');
  });
});
