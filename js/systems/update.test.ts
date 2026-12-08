import { beforeEach, describe, expect, it, vi } from 'vitest';

const f = vi.hoisted(() => ({
  player: vi.fn(() => ({ moving: true, sprinting: true })),
  weapon: vi.fn(),
  impacts: vi.fn(),
  corpses: vi.fn(),
  enemies: vi.fn(),
  hud: vi.fn(),
  minimap: vi.fn(),
  armor: vi.fn(),
  death: vi.fn(),
  deathComplete: vi.fn(() => true),
  multiplayer: vi.fn(),
  dead: vi.fn(() => false),
  drops: vi.fn(),
  prompt: vi.fn(),
  cancelInspect: vi.fn(),
  buy: vi.fn(),
  pings: vi.fn(),
}));
vi.mock('../state', () => ({ game: { started: false, mode: 'solo', gameOver: false } }));
vi.mock('./input', () => ({ input: { pointerLocked: true } }));
vi.mock('./player-update', () => ({ updatePlayer: f.player }));
vi.mock('./weapon-update', () => ({ updateWeapon: f.weapon }));
vi.mock('./projectiles', () => ({ updateImpacts: f.impacts }));
vi.mock('./corpses', () => ({ updateCorpses: f.corpses }));
vi.mock('./enemy-ai', () => ({ updateEnemies: f.enemies }));
vi.mock('../ui/hud', () => ({ updateHUD: f.hud }));
vi.mock('../ui/minimap', () => ({ updateMinimap: f.minimap }));
vi.mock('./armor', () => ({ updateArmor: f.armor }));
vi.mock('./game-flow', () => ({ updateDeathSequence: f.death }));
vi.mock('./death-cam', () => ({ isDeathCamComplete: f.deathComplete }));
vi.mock('./mp-game', () => ({ updateMultiplayer: f.multiplayer, isLocalDead: f.dead }));
vi.mock('./weapon-drops', () => ({
  updateSoloWeaponDrops: f.drops,
  updateWeaponPickupPrompt: f.prompt,
}));
vi.mock('./weapon-inspect', () => ({ cancelWeaponInspect: f.cancelInspect }));
vi.mock('../ui/buy-menu', () => ({ buyMenu: { update: f.buy } }));
vi.mock('./pings', () => ({ updatePings: f.pings }));
import { game } from '../state';
import { input } from './input';
import { update } from './update';

describe('frame update dispatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    game.started = true;
    game.mode = 'solo';
    game.gameOver = false;
    input.pointerLocked = true;
    f.dead.mockReturnValue(false);
    f.deathComplete.mockReturnValue(true);
  });

  it('updates menus and pings even before a match starts', () => {
    game.started = false;
    update(0.1);
    expect(f.buy).toHaveBeenCalledOnce();
    expect(f.pings).toHaveBeenCalledOnce();
    expect(f.player).not.toHaveBeenCalled();
  });

  it('runs solo world systems while playing and freezes them when paused', () => {
    update(0.1);
    expect(f.player).toHaveBeenCalledWith(0.1);
    expect(f.weapon).toHaveBeenCalledWith(0.1, true, true);
    for (const fn of [f.drops, f.impacts, f.enemies, f.corpses, f.armor, f.hud, f.minimap])
      expect(fn).toHaveBeenCalledOnce();
    expect(f.prompt).toHaveBeenCalledWith(true);
    vi.clearAllMocks();
    input.pointerLocked = false;
    update(0.1);
    expect(f.player).not.toHaveBeenCalled();
  });

  it('runs the death sequence after solo game over', () => {
    game.gameOver = true;
    update(0.2);
    expect(f.cancelInspect).toHaveBeenCalledOnce();
    expect(f.prompt).toHaveBeenCalledWith(false);
    expect(f.death).toHaveBeenCalledWith(0.2);
    expect(f.player).not.toHaveBeenCalled();
    expect(f.enemies).not.toHaveBeenCalled();
  });

  it('keeps the world live while the death camera is finding the killer', () => {
    game.gameOver = true;
    f.deathComplete.mockReturnValue(false);
    update(0.2);
    expect(f.enemies).toHaveBeenCalledWith(0.2);
    expect(f.drops).toHaveBeenCalledOnce();
    expect(f.hud).toHaveBeenCalled();
    expect(f.minimap).toHaveBeenCalled();
    expect(f.death).toHaveBeenCalledWith(0.2);
  });

  it('keeps network time running when the local player cannot move', () => {
    game.mode = 'mp';
    update(0.1);
    expect(f.multiplayer).toHaveBeenCalledWith(0.1, true);
    expect(f.prompt).toHaveBeenCalledWith(true);
    vi.clearAllMocks();
    f.dead.mockReturnValue(true);
    update(0.2);
    expect(f.player).not.toHaveBeenCalled();
    expect(f.multiplayer).toHaveBeenCalledWith(0.2, false);
    expect(f.prompt).toHaveBeenCalledWith(false);
    expect(f.cancelInspect).toHaveBeenCalledOnce();
    vi.clearAllMocks();
    game.gameOver = true;
    update(0.3);
    expect(f.multiplayer).not.toHaveBeenCalled();
  });
});
