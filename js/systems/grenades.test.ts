import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const f = vi.hoisted(() => ({
  game: {
    started: true,
    gameOver: false,
    mode: 'solo' as 'solo' | 'mp',
    weapon: { reloading: false, switching: false },
    grenades: { he: 1, flash: 2, smoke: 1 },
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
vi.mock('./input.ts', () => ({ input: { adsHeld: true } }));
vi.mock('./armor.ts', () => ({ isUsingArmor: f.usingArmor }));
vi.mock('./weapon-inspect.ts', () => ({ cancelWeaponInspect: vi.fn() }));
vi.mock('./enemy-ai.ts', () => ({ alertEnemiesNear: f.alertNear }));
vi.mock('./shooting.ts', () => ({ damageSoloEnemy: f.damageEnemy }));
vi.mock('./mp-game.ts', () => ({
  getMultiplayerEnemyTargets: f.targets,
  isLocalDead: () => false,
  mpRegisterGrenadeHit: f.mpHit,
  mpThrowGrenade: f.mpThrow,
}));

import { player } from '../entities/player.ts';
import { input } from './input.ts';
import {
  getGrenadeLower,
  isThrowingGrenade,
  refillGrenades,
  resetGrenades,
  throwGrenade,
  updateGrenades,
} from './grenades.ts';
import { GRENADES, HE_MAX_DAMAGE } from '../weapons/grenades.ts';

function enemyAt(x: number, z: number, facingYaw = 0): THREE.Group {
  const e = new THREE.Group();
  e.position.set(x, 0, z);
  e.rotation.y = facingYaw;
  e.userData = { dead: false };
  return e;
}

// Runs the throw and lets the grenade fly until its fuse ends.
function throwAndDetonate(kind: keyof typeof GRENADES, pitch = -1.2): void {
  player.pitch = pitch; // aim at the floor just ahead so it lands close
  expect(throwGrenade(kind)).toBe(true);
  for (let t = 0; t < GRENADES[kind].fuse + 1; t += 1 / 60) updateGrenades(1 / 60);
}

describe('grenades', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    f.game.mode = 'solo';
    f.game.gameOver = false;
    f.game.weapon.reloading = false;
    f.enemies.length = 0;
    resetGrenades();
  });

  it('quick-throws: lowers the gun, consumes one grenade on release and reports it', () => {
    expect(f.game.grenades).toEqual({ he: 1, flash: 2, smoke: 1 });
    expect(throwGrenade('flash')).toBe(true);
    expect(isThrowingGrenade()).toBe(true);
    expect(input.adsHeld).toBe(false);
    expect(throwGrenade('smoke')).toBe(false); // one throw at a time
    updateGrenades(0.1);
    expect(getGrenadeLower()).toBeGreaterThan(0);
    expect(f.game.grenades.flash).toBe(2); // still in hand
    updateGrenades(0.2);
    expect(f.game.grenades.flash).toBe(1);
    expect(f.mpThrow).toHaveBeenCalledWith(
      'flash',
      expect.any(THREE.Vector3),
      expect.any(THREE.Vector3),
    );
    updateGrenades(0.5);
    expect(isThrowingGrenade()).toBe(false);
  });

  it('refuses to throw while busy or out of grenades, and refills per life', () => {
    f.game.weapon.reloading = true;
    expect(throwGrenade('he')).toBe(false);
    f.game.weapon.reloading = false;
    f.usingArmor.mockReturnValueOnce(true);
    expect(throwGrenade('he')).toBe(false);

    throwAndDetonate('he');
    expect(f.game.grenades.he).toBe(0);
    expect(throwGrenade('he')).toBe(false);
    expect(f.message).toHaveBeenCalledWith('NO HE GRENADE');
    refillGrenades();
    expect(f.game.grenades.he).toBe(1);
  });

  it('HE damages nearby enemies with falloff and spares distant ones', () => {
    const near = enemyAt(0, -3);
    const far = enemyAt(0, -20);
    f.enemies.push(near, far);
    throwAndDetonate('he');
    expect(f.explosion).toHaveBeenCalledOnce();
    expect(f.damageEnemy).toHaveBeenCalledOnce();
    const [enemy, damage] = f.damageEnemy.mock.calls[0]!;
    expect(enemy).toBe(near);
    expect(damage).toBeGreaterThan(40);
    expect(damage).toBeLessThanOrEqual(HE_MAX_DAMAGE);
    expect(f.alertNear).toHaveBeenCalled();
  });

  it('HE reports multiplayer damage to the host instead of applying it', () => {
    f.game.mode = 'mp';
    f.targets.mockReturnValue([{ id: 'foe', pos: new THREE.Vector3(1, 0, -2) }]);
    throwAndDetonate('he');
    expect(f.damageEnemy).not.toHaveBeenCalled();
    expect(f.mpHit).toHaveBeenCalledWith('foe', expect.any(Number));
  });

  it('flashbangs blind enemies that face them and pop for the viewer', () => {
    const facing = enemyAt(0, -6, 0); // looks toward +z, at the blast
    const away = enemyAt(0, -6, Math.PI);
    f.enemies.push(facing, away);
    throwAndDetonate('flash');
    expect(f.pop).toHaveBeenCalledOnce();
    expect(f.blind).toHaveBeenCalled();
    const blindFacing = (facing.userData as { blindT?: number }).blindT ?? 0;
    const blindAway = (away.userData as { blindT?: number }).blindT ?? 0;
    expect(blindFacing).toBeGreaterThan(blindAway);
    expect(blindAway).toBeGreaterThan(0);
  });

  it('smoke grenades leave a cloud where they settle', () => {
    throwAndDetonate('smoke');
    expect(f.smoke).toHaveBeenCalledOnce();
    const at = f.smoke.mock.calls[0]![0] as THREE.Vector3;
    expect(at.z).toBeLessThan(0); // thrown forward
    expect(at.y).toBeLessThan(0.2); // resting on the floor
  });
});
