import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const f = vi.hoisted(() => ({
  game: {
    started: true,
    gameOver: false,
    mode: 'solo' as 'solo' | 'mp',
    loadout: { grenade: 'flash' as 'flash' | 'smoke' },
    weapon: { reloading: false, switching: false },
    grenades: { explosive: 1, flash: 2, smoke: 1 },
  },
  enemies: [] as THREE.Group[],
  usingArmor: vi.fn(() => false),
  damageEnemy: vi.fn(),
  mpThrow: vi.fn(),
  mpHit: vi.fn(),
  targets: vi.fn((): { id: string; pos: THREE.Vector3 }[] => []),
  explosion: vi.fn(),
  smoke: vi.fn(),
  blind: vi.fn(),
  pop: vi.fn(),
  message: vi.fn(),
  alertNear: vi.fn(),
}));

vi.mock('../core/scene.ts', async () => {
  const T = await import('three');
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera();
  scene.add(camera);
  return { scene, camera };
});
vi.mock('../core/raycaster.ts', async () => {
  const T = await import('three');
  return { raycaster: new T.Raycaster() };
});
vi.mock('../entities/player.ts', async () => {
  const T = await import('three');
  return { player: { pos: new T.Vector3(0, 1.6, 0), yaw: 0, pitch: 0 } };
});
vi.mock('../entities/enemies.ts', () => ({ enemies: f.enemies }));
vi.mock('../entities/glass.ts', () => ({
  blastGlass: vi.fn(),
  damageGlass: vi.fn(),
  glassTargets: [],
}));
vi.mock('../state.ts', () => ({ game: f.game }));
vi.mock('../audio/sounds.ts', () => ({
  sounds: { switchWeapon: vi.fn(), reloadStart: vi.fn() },
}));
vi.mock('../audio/audio.ts', () => ({ playTone: vi.fn() }));
vi.mock('../audio/spatial.ts', () => ({ toListenerSpace: () => ({ x: 0, y: 0, z: 0 }) }));
vi.mock('../world/map.ts', () => ({
  // open floor, a wall plane at z = -30
  isSolidPoint: (_x: number, _y: number, z: number) => z < -30,
  getGroundHeight: () => 0,
  mapColliders: [],
}));
vi.mock('./grenade-effects.ts', () => ({
  blindLocalPlayer: f.blind,
  clearGrenadeEffects: vi.fn(),
  createGrenadeMesh: () => new THREE.Group(),
  popFlash: f.pop,
  spawnExplosion: f.explosion,
  spawnSmokeCloud: f.smoke,
  updateGrenadeEffects: vi.fn(),
  isSmokeBetween: () => false,
  getBlindAmount: () => 0,
}));
vi.mock('../ui/hud.ts', () => ({ flashMessage: f.message, updateHUD: vi.fn() }));
vi.mock('./input.ts', () => ({ input: { adsHeld: true, mouseDown: false, secondaryDown: false } }));
vi.mock('./armor.ts', () => ({ isUsingArmor: f.usingArmor }));
vi.mock('./weapon-inspect.ts', () => ({ cancelWeaponInspect: vi.fn() }));
vi.mock('./enemy-ai.ts', () => ({ alertEnemiesNear: f.alertNear, damagePlayer: vi.fn() }));
vi.mock('./shooting.ts', () => ({ damageSoloEnemy: f.damageEnemy }));
vi.mock('./mp-game.ts', () => ({
  getMultiplayerEnemyTargets: f.targets,
  isLocalDead: () => false,
  isRoundFrozen: () => false,
  mpRegisterGrenadeHit: f.mpHit,
  mpRegisterGrenadeSelfHit: vi.fn(),
  mpThrowGrenade: f.mpThrow,
}));
vi.mock('./downed-state.ts', () => ({ isLocalDowned: () => false }));
vi.mock('./hold-action.ts', () => ({ isHoldActionActive: () => false }));

import {
  prepareGrenade,
  throwGrenade,
  updateGrenades,
  resetGrenades,
  refillGrenades,
} from './grenades.ts';

describe('grenade loadout and throwing', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    f.game.loadout.grenade = 'flash';
    resetGrenades();
  });

  it('readies on press, displays a trajectory, and consumes only on release', async () => {
    const { scene } = await import('../core/scene.ts');
    expect(prepareGrenade('explosive')).toBe(true);
    updateGrenades(0.3);
    expect(f.game.grenades.explosive).toBe(2);
    expect(scene.children.some((child) => child.type === 'Mesh' && child.visible)).toBe(true);
    expect(throwGrenade('explosive')).toBe(true);
    expect(f.game.grenades.explosive).toBe(1);
    expect(f.mpThrow).toHaveBeenCalledOnce();
    expect(throwGrenade('explosive')).toBe(false);
  });

  it('only carries the selected secondary and refills both slots on spawn', () => {
    f.game.loadout.grenade = 'smoke';
    refillGrenades();
    expect(f.game.grenades).toEqual({ explosive: 2, flash: 0, smoke: 2 });
    expect(prepareGrenade('flash')).toBe(false);
    expect(prepareGrenade('smoke')).toBe(true);
    expect(throwGrenade('smoke')).toBe(true);
    expect(f.game.grenades.smoke).toBe(1);
    refillGrenades();
    expect(f.game.grenades.smoke).toBe(2);
  });
});
