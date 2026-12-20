// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
vi.mock('./grenades.ts', () => ({ cancelGrenadeThrow: vi.fn(), resetGrenades: vi.fn() }));

const f = vi.hoisted(() => ({
  clearCorpses: vi.fn(),
  updateCorpses: vi.fn(),
  updateImpacts: vi.fn(),
  startCam: vi.fn(),
  updateCam: vi.fn(),
  resetCam: vi.fn(),
  camComplete: vi.fn(() => false),
  spawn: vi.fn(),
  clearPings: vi.fn(),
  clearImpacts: vi.fn(),
  hud: vi.fn(),
  showMenu: vi.fn(),
  resetArmor: vi.fn(),
  cancelArmor: vi.fn(),
  applyMap: vi.fn(),
  hideLegs: vi.fn(),
  applyLoadout: vi.fn(),
  resetLoadout: vi.fn(),
  clearDrops: vi.fn(),
  drop: vi.fn(),
  requestLock: vi.fn(),
  exitLock: vi.fn(),
  equipped: vi.fn<() => 'ar' | 'knife' | null>(() => 'ar'),
}));
vi.mock('../entities/player.ts', () => ({
  player: {
    pos: new Vector3(),
    stance: 'standing',
    stanceHeight: 1.6,
    sliding: false,
    slideTimer: 0,
    slideCooldown: 0,
    slideDirection: new Vector3(),
    velY: 0,
    onGround: true,
    yaw: 0,
    pitch: 0,
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 100,
  },
}));
vi.mock('../state.ts', () => ({
  game: { started: false, gameOver: false, mode: 'solo', weapon: { ammo: 5 }, score: 0, armor: 2 },
  getEquippedWeapon: () => f.equipped(),
  applyStoredLoadout: f.applyLoadout,
}));
vi.mock('./corpses.ts', () => ({ clearCorpses: f.clearCorpses, updateCorpses: f.updateCorpses }));
vi.mock('./projectiles.ts', () => ({ updateImpacts: f.updateImpacts }));
vi.mock('./input.ts', () => ({ input: { mouseDown: true, secondaryDown: true, adsHeld: true } }));
vi.mock('./death-cam.ts', () => ({
  startDeathCam: f.startCam,
  updateDeathCam: f.updateCam,
  resetDeathCam: f.resetCam,
  isDeathCamComplete: f.camComplete,
}));
vi.mock('../entities/enemies.ts', () => ({ spawnEnemies: f.spawn }));
vi.mock('./pings.ts', () => ({ clearPings: f.clearPings }));
vi.mock('../entities/impacts.ts', () => ({ clearImpacts: f.clearImpacts }));
vi.mock('../ui/hud.ts', () => ({
  updateHUD: f.hud,
  msgEl: document.createElement('div'),
  showMenu: f.showMenu,
}));
vi.mock('./armor.ts', () => ({ resetArmor: f.resetArmor, cancelArmorUse: f.cancelArmor }));
vi.mock('../world/map.ts', () => ({ applyMap: f.applyMap }));
vi.mock('../models/slide-legs.ts', () => ({ hideSlideLegs: f.hideLegs }));
vi.mock('./weapon-actions.ts', () => ({
  resetWeaponLoadout: f.resetLoadout,
}));
vi.mock('./weapon-drops.ts', () => ({
  clearDroppedWeapons: f.clearDrops,
  dropSoloDeathWeapon: f.drop,
}));
import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import { input } from './input.ts';
import { msgEl } from '../ui/hud.ts';
import { endGame, resetGame, startGame, updateDeathSequence } from './game-flow.ts';

describe('solo game flow', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    f.camComplete.mockReturnValue(false);
    game.started = false;
    game.gameOver = false;
    game.mode = 'solo';
    game.weapon.ammo = 5;
    f.equipped.mockReturnValue('ar');
    player.pos.set(2, 1.6, 3);
    input.mouseDown = true;
    input.secondaryDown = true;
    input.adsHeld = true;
    Object.defineProperty(document.body, 'requestPointerLock', {
      configurable: true,
      value: f.requestLock,
    });
    Object.defineProperty(document, 'exitPointerLock', { configurable: true, value: f.exitLock });
  });

  it('ends once, drops the equipped gun, and reveals the menu after falling', () => {
    endGame();
    endGame();
    expect(game.gameOver).toBe(true);
    expect(f.drop).toHaveBeenCalledOnce();
    expect(f.drop).toHaveBeenCalledWith('ar', 5, 2, 0, 3, 0);
    expect(input.adsHeld).toBe(false);
    expect(f.startCam).toHaveBeenCalledOnce();
    updateDeathSequence(1);
    expect(f.updateCam).toHaveBeenCalledWith(1);
    expect(f.updateCorpses).toHaveBeenCalledWith(1);
    expect(f.exitLock).not.toHaveBeenCalled();
    f.camComplete.mockReturnValue(true);
    updateDeathSequence(2);
    expect(f.exitLock).toHaveBeenCalledOnce();
    expect(f.showMenu).toHaveBeenCalledOnce();
    f.updateCam.mockClear();
    updateDeathSequence(1);
    expect(f.updateCam).not.toHaveBeenCalled();
  });

  it('ends the game without dropping a knife or empty hands', () => {
    f.equipped.mockReturnValue('knife');
    endGame();
    expect(f.drop).not.toHaveBeenCalled();
    expect(game.gameOver).toBe(true);

    game.gameOver = false;
    f.equipped.mockReturnValue(null);
    endGame();
    expect(f.drop).not.toHaveBeenCalled();
  });

  it('handles quit and menu button clicks', () => {
    msgEl.innerHTML = '';
    const quit = document.createElement('button');
    quit.id = 'quitBtn';
    msgEl.appendChild(quit);
    game.started = true;
    quit.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(f.clearDrops).toHaveBeenCalledOnce();
    expect(f.clearPings).toHaveBeenCalledOnce();
    expect(game.started).toBe(false);
    expect(game.gameOver).toBe(false);
    expect(f.showMenu).toHaveBeenCalledOnce();

    vi.clearAllMocks();
    msgEl.innerHTML = '';
    const menu = document.createElement('button');
    menu.id = 'menuBtn';
    msgEl.appendChild(menu);
    game.mode = 'mp';
    game.gameOver = false;
    menu.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(f.requestLock).toHaveBeenCalledOnce();
    vi.clearAllMocks();
    game.gameOver = true;
    menu.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(f.requestLock).not.toHaveBeenCalled();

    vi.clearAllMocks();
    game.mode = 'solo';
    game.started = false;
    game.gameOver = false;
    menu.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(f.clearPings).toHaveBeenCalledOnce();
    expect(game.started).toBe(true);
    vi.clearAllMocks();
    game.started = true;
    menu.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(f.requestLock).toHaveBeenCalledOnce();
  });

  it('ignores clicks outside the menu buttons', () => {
    msgEl.innerHTML = '';
    msgEl.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(f.clearDrops).not.toHaveBeenCalled();
    expect(f.requestLock).not.toHaveBeenCalled();
  });

  it('restarts with R after a solo game over', () => {
    game.mode = 'solo';
    game.gameOver = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'R' }));
    expect(f.clearPings).toHaveBeenCalledOnce();
    expect(game.started).toBe(true);

    vi.clearAllMocks();
    game.gameOver = false;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
    expect(f.clearPings).not.toHaveBeenCalled();

    game.mode = 'mp';
    game.gameOver = true;
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
    expect(f.clearPings).not.toHaveBeenCalled();
  });

  it('resets the world and starts a fresh game', () => {
    game.score = 12;
    game.armor = 0;
    player.hp = 5;
    player.armor = 0;
    resetGame();
    expect(player.pos.toArray()).toEqual([0, 1.6, 0]);
    expect(player.hp).toBe(100);
    expect(player.armor).toBe(100);
    expect(game.score).toBe(0);
    expect(game.armor).toBe(2);
    expect(f.applyMap).toHaveBeenCalledOnce();
    expect(f.spawn).toHaveBeenCalledOnce();
    expect(f.applyLoadout).toHaveBeenCalledOnce();
    expect(f.applyLoadout.mock.invocationCallOrder[0]).toBeLessThan(
      f.resetLoadout.mock.invocationCallOrder[0] ?? 0,
    );
    startGame();
    expect(game.started).toBe(true);
    expect(f.clearPings).toHaveBeenCalledOnce();
    expect(f.requestLock).toHaveBeenCalledOnce();
    expect(msgEl.classList.contains('hidden')).toBe(true);
  });
});
vi.mock('./execution-coordinator.ts', () => ({ cancelExecutionPresentation: vi.fn() }));
