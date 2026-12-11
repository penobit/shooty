// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Group, Mesh, BoxGeometry, MeshBasicMaterial, PerspectiveCamera, Vector3 } from 'three';
import type { DroppedWeapon } from '../weapons/inventory.ts';

const f = vi.hoisted(() => ({
  add: vi.fn(),
  collide: vi.fn((_x: number, _z: number): boolean => false),
  apply: vi.fn(),
  equipped: vi.fn<() => 'ar' | 'pistol' | 'knife' | null>(() => 'ar'),
}));
vi.mock('../core/scene.ts', () => ({ camera: new PerspectiveCamera(), scene: { add: f.add } }));
vi.mock('../entities/player.ts', () => ({
  player: { pos: new Vector3(0, 1.6, 0), stanceHeight: 1.6, yaw: 0, velX: 0, velZ: 0 },
}));
vi.mock('../models/weapons/firearms.ts', () => ({
  getWorldFirearmModel: (weapon: string) => {
    const group = new Group();
    const depth = weapon === 'pistol' ? 0 : 0.8;
    group.add(new Mesh(new BoxGeometry(0.2, 0.1, depth), new MeshBasicMaterial()));
    return group;
  },
}));
vi.mock('../state.ts', () => ({
  game: {
    weaponSlots: ['pistol', 'ar'],
    weapon: { ammo: 8 },
    magAmmo: { pistol: 3, ar: 8 },
    currentWeaponKey: 'ar',
  },
  getEquippedWeapon: () => f.equipped(),
}));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: { ar: { name: 'Rifle' }, pistol: { name: 'Pistol' } },
}));
vi.mock('../world/collision.ts', () => ({ collidesWithWall: f.collide, getGroundHeight: () => 0 }));
vi.mock('../world/map.ts', () => ({ getMapHalf: () => 20, mapColliders: [] }));
vi.mock('./weapon-actions.ts', () => ({ applyWeaponInventory: f.apply }));
import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import { camera } from '../core/scene.ts';
import {
  clearDroppedWeapons,
  dropSoloDeathWeapon,
  getTargetedWeaponDrop,
  getWeaponDropPositionAt,
  handleSoloWeaponDrop,
  handleSoloWeaponInteract,
  hasWeaponDropLineOfSight,
  pointsAtWeaponDrop,
  syncDroppedWeapons,
  updateSoloWeaponDrops,
  updateWeaponDropVisuals,
  updateWeaponPickupPrompt,
} from './weapon-drops.ts';

const drop = (id: number, x = 0, z = -1): DroppedWeapon => ({
  id,
  weapon: 'ar',
  ammo: 5,
  x,
  y: 0.1,
  z,
  yaw: 0,
});

describe('world weapon drops', () => {
  beforeEach(() => {
    clearDroppedWeapons();
    vi.clearAllMocks();
    f.collide.mockReturnValue(false);
    f.equipped.mockReturnValue('ar');
    game.weaponSlots = ['pistol', 'ar'];
    player.pos.set(0, 1.6, 0);
    player.yaw = 0;
    camera.position.copy(player.pos);
    camera.rotation.set(0, 0, 0);
    document.body.innerHTML = '<div id="weaponPickupPrompt"></div>';
  });

  it('places a tossed gun ahead on the floor until a wall blocks it', () => {
    expect(getWeaponDropPositionAt(0, 0, 0, 0, true)).toEqual({ x: 0, y: 0.1, z: -1.05, yaw: 0 });
    f.collide.mockReturnValue(true);
    expect(getWeaponDropPositionAt(0, 0, 0, 0, true).z).toBe(0);
    expect(getWeaponDropPositionAt(1, 0, 2, 0, false).x).toBe(1);
    expect(hasWeaponDropLineOfSight(0, 0, 0, { x: 0, y: 0, z: 0 })).toBe(true);
  });

  it('syncs snapshot, targets nearby drops, and updates the prompt', () => {
    syncDroppedWeapons([drop(1)]);
    expect(f.add).toHaveBeenCalledOnce();
    camera.lookAt(0, 0.1, -1);
    expect(getTargetedWeaponDrop()?.id).toBe(1);
    expect(pointsAtWeaponDrop(0, 1.6, 0, 0, -1.5, -1, drop(1), 0.5)).toBe(true);
    updateWeaponPickupPrompt(true);
    expect(document.getElementById('weaponPickupPrompt')?.textContent).toContain('Swap for Rifle');
    updateWeaponPickupPrompt(false);
    expect(document.getElementById('weaponPickupPrompt')?.hidden).toBe(true);
    syncDroppedWeapons([]);
    expect(getTargetedWeaponDrop()).toBe(null);
  });

  it('does not pick up a drop by walking over it', () => {
    game.weaponSlots = ['pistol', null];
    syncDroppedWeapons([drop(2, 0, 0.2)]);
    updateSoloWeaponDrops();
    expect(f.apply).not.toHaveBeenCalled();
  });

  it('drops the current weapon and records a death drop', () => {
    handleSoloWeaponDrop();
    expect(f.apply).toHaveBeenCalledOnce();
    dropSoloDeathWeapon('ar', 8, 2, 0, 2, 0);
    expect(f.add).toHaveBeenCalledTimes(2);
  });

  it('updates an existing drop in place when the same weapon id moves', () => {
    syncDroppedWeapons([drop(1)]);
    syncDroppedWeapons([drop(1, 0.5, -2)]);
    expect(f.add).toHaveBeenCalledOnce();
    camera.lookAt(0.5, 0.1, -2);
    expect(getTargetedWeaponDrop()?.x).toBe(0.5);
  });

  it('keeps the number of solo drops capped', () => {
    for (let i = 0; i < 130; i++) dropSoloDeathWeapon('ar', 8, i, 0, 0, 0);
    expect(f.add).toHaveBeenCalledTimes(130);
  });

  it('picks up a targeted drop and swaps the previous weapon back out', () => {
    game.weaponSlots = ['pistol', 'ar'];
    game.weapon.ammo = 6;
    syncDroppedWeapons([{ ...drop(5), weapon: 'pistol' }]);
    camera.lookAt(0, 0.1, -1);
    handleSoloWeaponInteract();
    expect(f.apply).toHaveBeenCalledWith(
      ['pistol', 'ar'],
      'pistol',
      expect.objectContaining({ weapon: 'pistol' }),
    );
    expect(f.add).toHaveBeenCalledTimes(2);
  });

  it('picks up a targeted drop of the equipped weapon', () => {
    game.weaponSlots = ['pistol', 'ar'];
    game.weapon.ammo = 7;
    syncDroppedWeapons([drop(6)]);
    camera.lookAt(0, 0.1, -1);
    handleSoloWeaponInteract();
    expect(f.apply).toHaveBeenCalledWith(['pistol', 'ar'], 'ar', expect.any(Object));
  });

  it('replaces a drop when the same id now holds a different weapon', () => {
    syncDroppedWeapons([drop(1)]);
    syncDroppedWeapons([{ ...drop(1), weapon: 'pistol' }]);
    expect(f.add).toHaveBeenCalledTimes(2);
  });

  it('misses drops that are off the aim ray or under the eye', () => {
    expect(pointsAtWeaponDrop(0, 1.6, 0, 1, 0, 0, drop(1), 0.01)).toBe(false);
    expect(pointsAtWeaponDrop(0, 0.1, -1, 0, 0, -1, { ...drop(1), weapon: 'pistol' }, 0.5)).toBe(
      false,
    );
  });

  it('ignores drops beyond interaction range or blocked by a full slot', () => {
    syncDroppedWeapons([drop(8, 0, -10)]);
    camera.lookAt(0, 0.1, -10);
    expect(getTargetedWeaponDrop()).toBe(null);

    syncDroppedWeapons([drop(9, 0, -1)]);
    camera.lookAt(0, 0.1, -1);
    expect(getTargetedWeaponDrop()?.id).toBe(9);

    syncDroppedWeapons([drop(10, 0, -0.2)]);
  });

  it('keeps the nearest targeted drop when several are aimed at', () => {
    syncDroppedWeapons([{ ...drop(11, 0, -0.6), y: 0.7 }, drop(12, 0, -1)]);
    camera.lookAt(0, 0.1, -1);
    expect(getTargetedWeaponDrop()?.id).toBe(11);
  });

  it('falls back to the knife when both slots are empty after a drop', () => {
    game.weaponSlots = ['pistol', null];
    f.equipped.mockReturnValue('pistol');
    handleSoloWeaponDrop();
    expect(f.apply).toHaveBeenCalledWith([null, null], 'knife');
    updateSoloWeaponDrops();
  });

  it('does nothing when there is no firearm to drop', () => {
    f.equipped.mockReturnValue(null);
    handleSoloWeaponDrop();
    f.equipped.mockReturnValue('knife');
    handleSoloWeaponDrop();
    expect(f.apply).not.toHaveBeenCalled();
  });

  it('labels an empty slot as a pickup and ignores a missing prompt element', () => {
    game.weaponSlots = [null, 'ar'];
    syncDroppedWeapons([{ ...drop(7), weapon: 'pistol' }]);
    camera.lookAt(0, 0.1, -1);
    updateWeaponPickupPrompt(true);
    expect(document.getElementById('weaponPickupPrompt')?.textContent).toBe('[F] Pick up Pistol');
    updateWeaponPickupPrompt(true);
    expect(document.getElementById('weaponPickupPrompt')?.textContent).toBe('[F] Pick up Pistol');
    document.body.innerHTML = '';
    updateWeaponPickupPrompt(true);
  });

  describe('physics', () => {
    const run = (seconds: number): void => {
      for (let i = 0; i < seconds * 60; i++) updateWeaponDropVisuals(1 / 60);
    };

    it('tosses forward, falls, and rests on the ground', () => {
      handleSoloWeaponDrop();
      const mesh = f.add.mock.calls.at(-1)?.[0] as Group;
      run(0.1);
      expect(mesh.position.y).toBeGreaterThan(0.1);
      run(5);
      expect(mesh.position.y).toBeCloseTo(0.1, 1);
      expect(mesh.position.z).toBeLessThan(-0.5);
      const rest = mesh.position.clone();
      run(1);
      expect(mesh.position.distanceTo(rest)).toBeLessThan(1e-6);
    });

    it('does not pass through walls', () => {
      f.collide.mockImplementation((_x: number, z: number) => z < -1.2);
      handleSoloWeaponDrop();
      const mesh = f.add.mock.calls.at(-1)?.[0] as Group;
      run(5);
      expect(mesh.position.z).toBeGreaterThanOrEqual(-1.2);
    });

    it('moves a death drop along the impulse', () => {
      dropSoloDeathWeapon('ar', 4, 0, 0, 0, 0, { x: 5, y: 1, z: 0 });
      const mesh = f.add.mock.calls.at(-1)?.[0] as Group;
      expect(mesh.position.y).toBeCloseTo(1.1);
      run(5);
      expect(mesh.position.x).toBeGreaterThan(0.8);
      expect(Math.abs(mesh.position.z)).toBeLessThan(0.3);
      expect(mesh.position.y).toBeCloseTo(0.1, 1);
    });

    it('animates new MP drops into the authoritative position', () => {
      syncDroppedWeapons([drop(40, 2, -3)]);
      const mesh = f.add.mock.calls.at(-1)?.[0] as Group;
      expect(mesh.position.y).toBeGreaterThan(0.5);
      run(1);
      expect(mesh.position.x).toBe(2);
      expect(mesh.position.y).toBeCloseTo(0.1);
      expect(mesh.position.z).toBe(-3);
    });
  });
});
