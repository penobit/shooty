import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { ENEMY_COUNT } from '../config/constants.ts';
import { collidesWithWall } from '../world/collision.ts';
import { getGroundHeight, getMapSize, inPit, onPlatform, onRamp } from '../world/map.ts';
import { buildEnemyModel } from '../models/characters/enemy.ts';
import { player } from './player.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import { FIREARM_KEYS, type FirearmKey } from '../weapons/catalog.ts';
import { displayHeldFirearm } from '../models/weapons/firearms.ts';

export interface SpawnSpot {
  x: number;
  y: number;
  z: number;
}

export const enemies: THREE.Group[] = [];
export const ENEMY_ARMOR = 50;
let nextBot = 1;

export function createEnemy(
  x: number,
  z: number,
  y = 0,
  weapon: FirearmKey = FIREARM_KEYS[Math.floor(Math.random() * FIREARM_KEYS.length)]!,
): THREE.Group {
  const group = buildEnemyModel();

  group.position.set(x, y, z);

  group.userData.hp = 100;
  group.userData.maxHp = 100;
  // armor points absorb damage first; breaking it gives the shooter a crack cue
  group.userData.armor = ENEMY_ARMOR;
  group.userData.maxArmor = ENEMY_ARMOR;
  group.userData.speed = 1.5 + Math.random() * 0.7;
  group.userData.shootTimer = 1 + Math.random() * 2;
  group.name = 'Bot ' + nextBot++;
  group.userData.weapon = weapon;
  group.userData.ammo = WEAPONS[weapon].magSize;
  displayHeldFirearm(group.userData.gun as THREE.Object3D, weapon);
  group.userData.walkPhase = Math.random() * Math.PI * 2;
  group.userData.walkW = 0; // 0 = idle pose, 1 = full walk cycle
  group.userData.radius = 0.5;
  group.userData.stepTimer = 0;
  group.userData.baseY = y;
  group.userData.hitFlash = 0;

  // Pose / behaviour state (see systems/enemyAI.js)
  group.userData.aimBlend = 0; // 0 = low ready, 1 = shouldering the rifle
  group.userData.sinceShot = 99; // seconds since the last shot
  group.userData.recoilT = 0; // recoil kick timer
  group.userData.flashT = 0; // muzzle flash timer
  group.userData.holdT = 0; // stand-and-shoot timer
  group.userData.engaged = false;
  group.userData.headYaw = 0;
  group.userData.headPitch = 0;

  // Perception: enemies start unaware, facing a random way, and wander.
  group.rotation.y = Math.random() * Math.PI * 2;
  group.userData.alert = false;
  group.userData.awareness = 0;
  group.userData.canSee = false;
  group.userData.losT = Math.random() * 0.15;
  group.userData.lostT = 0;
  group.userData.lastSeen = new THREE.Vector3();
  group.userData.idleT = Math.random() * 2;
  group.userData.idleWalk = false;
  group.userData.wanderYaw = group.rotation.y;
  group.userData.lookPhase = Math.random() * Math.PI * 2;

  return group;
}

// Minimum horizontal distance from the player, relaxed in steps if the
// map is too crowded to fit everyone.
const SPAWN_DISTANCES = [16, 12, 8];
const ATTEMPTS_PER_STEP = 800;
const MIN_ENEMY_SPACING = 3;

function findSpawnSpot(minDist: number): SpawnSpot | null {
  const size = getMapSize();
  const x = (Math.random() - 0.5) * (size - 6);
  const z = (Math.random() - 0.5) * (size - 6);
  if (Math.hypot(x - player.pos.x, z - player.pos.z) < minDist) return null;

  // Occasionally use the platform top, otherwise ground level.
  const y = onPlatform(x, z) && Math.random() < 0.5 ? getGroundHeight(x, z, 0) : 0;
  if (y === 0 && onRamp(x, z)) return null;
  if (inPit(x, z)) return null;
  if (collidesWithWall(x, z, 0.6, y)) return null;

  for (const e of enemies) {
    if (Math.hypot(e.position.x - x, e.position.z - z) < MIN_ENEMY_SPACING) return null;
  }
  return { x, y, z };
}

export function spawnEnemies(): void {
  for (const e of enemies) scene.remove(e);
  enemies.length = 0;

  const count = Math.max(4, ENEMY_COUNT + Math.floor(Math.random() * 5) - 2);

  for (const minDist of SPAWN_DISTANCES) {
    for (let attempts = 0; enemies.length < count && attempts < ATTEMPTS_PER_STEP; attempts++) {
      const spot = findSpawnSpot(minDist);
      if (!spot) continue;
      const enemy = createEnemy(spot.x, spot.z, spot.y);
      scene.add(enemy);
      enemies.push(enemy);
    }
    if (enemies.length >= count) break;
  }
}
