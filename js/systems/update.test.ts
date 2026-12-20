import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./grenade-drops.ts', () => ({ updateGrenadeDrops: vi.fn() }));
vi.mock('./grenades.ts', () => ({ updateGrenades: vi.fn() }));
vi.mock('./execution-coordinator.ts', () => ({
  getLocalExecutionActor: () => null,
  isExecutionPresentationActive: () => false,
  updateExecutionPresentation: vi.fn(),
  cancelExecutionPresentation: vi.fn(),
  poseSoloExecutionTarget: vi.fn(),
}));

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
  frozen: vi.fn(() => false),
  drops: vi.fn(),
  prompt: vi.fn(),
  cancelInspect: vi.fn(),
  pings: vi.fn(),
  avatar: vi.fn(),
  hideAvatar: vi.fn(),
  glass: vi.fn(),
  hitReactions: vi.fn(),
  regen: vi.fn(),
}));
vi.mock('../state.ts', () => ({ game: { started: false, mode: 'solo', gameOver: false } }));
vi.mock('./input.ts', () => ({
  input: {
    pointerLocked: true,
    keys: {} as Record<string, boolean>,
    mouseDown: false,
    crouchPressed: false,
    pronePressed: false,
  },
}));
vi.mock('./player-update.ts', () => ({ updatePlayer: f.player }));
vi.mock('./weapon-update.ts', () => ({ updateWeapon: f.weapon }));
vi.mock('./projectiles.ts', () => ({ updateImpacts: f.impacts }));
vi.mock('./corpses.ts', () => ({ updateCorpses: f.corpses }));
vi.mock('./enemy-ai.ts', () => ({ updateEnemies: f.enemies }));
vi.mock('./hit-reactions.ts', () => ({ updateHitReactions: f.hitReactions }));
vi.mock('../entities/glass.ts', () => ({ updateGlass: f.glass }));
vi.mock('../ui/hud.ts', () => ({ updateHUD: f.hud }));
vi.mock('../ui/minimap.ts', () => ({ updateMinimap: f.minimap }));
vi.mock('./armor.ts', () => ({ updateArmor: f.armor }));
vi.mock('./player-vitals.ts', () => ({ updateLocalRegen: f.regen }));
vi.mock('./game-flow.ts', () => ({ updateDeathSequence: f.death }));
vi.mock('./death-cam.ts', () => ({ isDeathCamComplete: f.deathComplete }));
vi.mock('./mp-game.ts', () => ({
  updateMultiplayer: f.multiplayer,
  isLocalDead: f.dead,
  isRoundFrozen: f.frozen,
  flushMatchEndAfterExecution: vi.fn(),
}));
vi.mock('./weapon-drops.ts', () => ({
  updateSoloWeaponDrops: f.drops,
  updateWeaponDropVisuals: vi.fn(),
  updateWeaponPickupPrompt: f.prompt,
}));
vi.mock('./weapon-inspect.ts', () => ({ cancelWeaponInspect: f.cancelInspect }));
vi.mock('./pings.ts', () => ({ updatePings: f.pings }));
vi.mock('./third-person-avatar.ts', () => ({
  updateThirdPersonAvatar: f.avatar,
  hideThirdPersonAvatar: f.hideAvatar,
}));
import { game } from '../state.ts';
import { input } from './input.ts';
import { update } from './update.ts';

describe('frame update dispatch', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    game.started = true;
    game.mode = 'solo';
    game.gameOver = false;
    input.pointerLocked = true;
    f.dead.mockReturnValue(false);
    f.frozen.mockReturnValue(false);
    f.deathComplete.mockReturnValue(true);
  });

  it('freezes movement and firing input during the bomb pre-round countdown', () => {
    game.mode = 'mp';
    f.frozen.mockReturnValue(true);
    input.keys = { w: true, shift: true };
    input.mouseDown = true;
    input.crouchPressed = true;
    let seenKeys: Record<string, boolean> | null = null;
    f.player.mockImplementationOnce(() => {
      seenKeys = { ...input.keys };
      return { moving: false, sprinting: false };
    });
    update(0.1);
    expect(f.player).toHaveBeenCalledWith(0.1);
    expect(seenKeys).toEqual({});
    expect(input.mouseDown).toBe(false);
    expect(input.crouchPressed).toBe(false);
    // held keys come back once the frame is done
    expect(input.keys).toEqual({ w: true, shift: true });
    expect(f.weapon).toHaveBeenCalledWith(0.1, false, false);
  });

  it('updates menus and pings even before a match starts', () => {
    game.started = false;
    update(0.1);
    expect(f.pings).toHaveBeenCalledOnce();
    expect(f.player).not.toHaveBeenCalled();
  });

  it('runs solo world systems while playing and freezes them when paused', () => {
    update(0.1);
    expect(f.player).toHaveBeenCalledWith(0.1);
    expect(f.weapon).toHaveBeenCalledWith(0.1, true, true);
    expect(f.regen).toHaveBeenCalledWith(0.1);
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
    expect(f.regen).not.toHaveBeenCalled();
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
