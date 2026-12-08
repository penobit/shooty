import { afterEach, expect, it, vi } from 'vitest';
import * as THREE from 'three';

const world = vi.hoisted(() => ({ blocked: false, pit: false, ramp: false, platform: false }));
const displayHeldFirearm = vi.hoisted(() => vi.fn());
vi.mock('../core/scene.ts', async () => ({ scene: new (await import('three')).Scene() }));
vi.mock('../world/collision.ts', () => ({ collidesWithWall: () => world.blocked }));
vi.mock('../world/map.ts', () => ({
  getMapSize: () => 100,
  getGroundHeight: () => 3,
  inPit: () => world.pit,
  onPlatform: () => world.platform,
  onRamp: () => world.ramp,
}));
vi.mock('../models/characters/enemy.ts', () => ({
  buildEnemyModel: () => {
    const group = new THREE.Group();
    group.userData.gun = new THREE.Group();
    return group;
  },
}));
vi.mock('../models/weapons/firearms.ts', () => ({ displayHeldFirearm }));
vi.mock('../weapons/definitions.ts', () => ({ WEAPONS: { pistol: { magSize: 7 } } }));
vi.mock('../weapons/catalog.ts', () => ({ FIREARM_KEYS: ['pistol'] }));

import { createEnemy, enemies, spawnEnemies } from './enemies.ts';
import { scene } from '../core/scene.ts';

afterEach(() => {
  for (const enemy of enemies) scene.remove(enemy);
  enemies.length = 0;
  Object.assign(world, { blocked: false, pit: false, ramp: false, platform: false });
  vi.restoreAllMocks();
});

it('creates an initialized enemy with the chosen weapon', () => {
  vi.spyOn(Math, 'random').mockReturnValue(0.75);
  const enemy = createEnemy(2, 4, 3, 'pistol');
  expect(enemy.position.toArray()).toEqual([2, 3, 4]);
  expect(enemy.userData).toMatchObject({
    hp: 100,
    ammo: 7,
    weapon: 'pistol',
    baseY: 3,
    alert: false,
  });
  expect(enemy.name).toMatch(/^Bot \d+$/);
  expect(displayHeldFirearm).toHaveBeenCalledWith(enemy.userData.gun, 'pistol');
});

it('spawns clear enemies and replaces the previous wave', () => {
  let value = 0;
  vi.spyOn(Math, 'random').mockImplementation(() => (value += 0.13) % 1);
  spawnEnemies();
  expect(enemies.length).toBeGreaterThanOrEqual(4);
  const previous = [...enemies];
  spawnEnemies();
  expect(scene.children).not.toContain(previous[0]);
  expect(scene.children).toContain(enemies[0]);
});

it.each(['ramp', 'pit', 'blocked'] as const)('rejects %s spawn points', (obstacle) => {
  world[obstacle] = true;
  vi.spyOn(Math, 'random').mockReturnValue(0.75);
  spawnEnemies();
  expect(enemies).toHaveLength(0);
});

it('uses the platform surface and keeps enemies separated', () => {
  world.platform = true;
  vi.spyOn(Math, 'random').mockReturnValue(0.25);
  spawnEnemies();
  expect(enemies).toHaveLength(1);
  expect(enemies[0]?.position.y).toBe(3);
});
