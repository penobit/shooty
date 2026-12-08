import * as THREE from 'three';
import { camera, scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { getWorldFirearmModel } from '../models/weapons/firearms.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import type { FirearmKey } from '../weapons/types.ts';
import {
  getWeaponSlot,
  WEAPON_INTERACT_RANGE,
  WEAPON_WALKOVER_HEIGHT,
  WEAPON_WALKOVER_RADIUS,
  type DroppedWeapon,
  type WeaponSlots,
} from '../weapons/inventory.ts';
import { collidesWithWall, getGroundHeight } from '../world/collision.ts';
import { getMapHalf, mapColliders } from '../world/map.ts';
import { applyWeaponInventory } from './weapon-actions.ts';

type DropPosition = Pick<DroppedWeapon, 'x' | 'y' | 'z' | 'yaw'>;

interface WorldDrop {
  data: DroppedWeapon;
  mesh: THREE.Group;
  halfLength: number;
}

const DROP_FLOOR_OFFSET = 0.1;
const MAX_SOLO_DROPS = 128;
const DROP_AIM_RADIUS = 0.18;
const templates = new Map<FirearmKey, { mesh: THREE.Group; halfLength: number }>();
const drops = new Map<number, WorldDrop>();
const awaitingWalkoverExit = new Set<number>();
let nextSoloId = 1;

const lookRay = new THREE.Ray();
const wallRay = new THREE.Raycaster();
const wallDirection = new THREE.Vector3();
const segmentStart = new THREE.Vector3();
const segmentEnd = new THREE.Vector3();
const pointOnRay = new THREE.Vector3();

function getDropTemplate(weapon: FirearmKey): { mesh: THREE.Group; halfLength: number } {
  const cached = templates.get(weapon);
  if (cached) return cached;
  const model = getWorldFirearmModel(weapon);
  // Rolling the world model onto its side leaves the muzzle axis horizontal.
  model.rotation.z = Math.PI / 2;
  const bounds = new THREE.Box3().setFromObject(model);
  const center = bounds.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -bounds.min.y - DROP_FLOOR_OFFSET + 0.015, -center.z);
  const mesh = new THREE.Group();
  mesh.add(model);
  const template = { mesh, halfLength: (bounds.max.z - bounds.min.z) * 0.5 };
  templates.set(weapon, template);
  return template;
}

function putDrop(data: DroppedWeapon): void {
  const existing = drops.get(data.id);
  if (existing?.data.weapon === data.weapon) {
    existing.data = data;
    existing.mesh.position.set(data.x, data.y, data.z);
    existing.mesh.rotation.y = data.yaw;
    return;
  }
  if (existing) removeDrop(data.id);
  const template = getDropTemplate(data.weapon);
  const mesh = template.mesh.clone();
  mesh.position.set(data.x, data.y, data.z);
  mesh.rotation.y = data.yaw;
  scene.add(mesh);
  drops.set(data.id, { data, mesh, halfLength: template.halfLength });
}

function removeDrop(id: number): void {
  drops.get(id)?.mesh.removeFromParent();
  drops.delete(id);
  awaitingWalkoverExit.delete(id);
}

export function clearDroppedWeapons(): void {
  for (const id of drops.keys()) removeDrop(id);
  nextSoloId = 1;
}

export function syncDroppedWeapons(snapshot: readonly DroppedWeapon[]): void {
  const ids = new Set(snapshot.map(({ id }) => id));
  for (const id of drops.keys()) {
    if (!ids.has(id)) removeDrop(id);
  }
  for (const drop of snapshot) putDrop(drop);
}

export function getWeaponDropPositionAt(
  x: number,
  y: number,
  z: number,
  yaw: number,
  forward: boolean,
): DropPosition {
  if (forward) {
    const bound = getMapHalf() - 0.45;
    const directionX = -Math.sin(yaw);
    const directionZ = -Math.cos(yaw);
    let safeX = x;
    let safeZ = z;
    for (const distance of [0.35, 0.7, 1.05]) {
      const nextX = THREE.MathUtils.clamp(x + directionX * distance, -bound, bound);
      const nextZ = THREE.MathUtils.clamp(z + directionZ * distance, -bound, bound);
      if (collidesWithWall(nextX, nextZ, 0.22, y)) break;
      safeX = nextX;
      safeZ = nextZ;
    }
    x = safeX;
    z = safeZ;
  }
  return { x, y: getGroundHeight(x, z, y) + DROP_FLOOR_OFFSET, z, yaw };
}

function getLocalWeaponDropPosition(): DropPosition {
  return getWeaponDropPositionAt(
    player.pos.x,
    player.pos.y - player.stanceHeight,
    player.pos.z,
    player.yaw,
    true,
  );
}

export function hasWeaponDropLineOfSight(
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  drop: Pick<DroppedWeapon, 'x' | 'y' | 'z'>,
): boolean {
  wallDirection.set(drop.x - eyeX, drop.y - eyeY, drop.z - eyeZ);
  const distance = wallDirection.length();
  if (distance <= 0.025) return true;
  wallRay.ray.origin.set(eyeX, eyeY, eyeZ);
  wallRay.ray.direction.copy(wallDirection).multiplyScalar(1 / distance);
  wallRay.far = distance - 0.025;
  return wallRay.intersectObjects(mapColliders, false).length === 0;
}

function canSeeDrop(drop: DroppedWeapon): boolean {
  return hasWeaponDropLineOfSight(player.pos.x, player.pos.y, player.pos.z, drop);
}

function aimAtDrop(drop: DroppedWeapon, halfLength: number, tolerance: number): number {
  const dx = Math.sin(drop.yaw) * halfLength;
  const dz = Math.cos(drop.yaw) * halfLength;
  segmentStart.set(drop.x - dx, drop.y, drop.z - dz);
  segmentEnd.set(drop.x + dx, drop.y, drop.z + dz);
  const miss = lookRay.distanceSqToSegment(segmentStart, segmentEnd, pointOnRay);
  if (miss > tolerance ** 2) return Infinity;
  const distance = pointOnRay.distanceTo(lookRay.origin);
  return distance > 0 ? distance : Infinity;
}

export function pointsAtWeaponDrop(
  eyeX: number,
  eyeY: number,
  eyeZ: number,
  dx: number,
  dy: number,
  dz: number,
  drop: DroppedWeapon,
  tolerance = DROP_AIM_RADIUS,
): boolean {
  lookRay.origin.set(eyeX, eyeY, eyeZ);
  lookRay.direction.set(dx, dy, dz).normalize();
  return (
    aimAtDrop(drop, getDropTemplate(drop.weapon).halfLength, tolerance) <= WEAPON_INTERACT_RANGE
  );
}

export function getTargetedWeaponDrop(): DroppedWeapon | null {
  lookRay.origin.copy(player.pos);
  camera.getWorldDirection(lookRay.direction);
  let best: DroppedWeapon | null = null;
  let bestDistance = WEAPON_INTERACT_RANGE;
  for (const { data, halfLength, mesh } of drops.values()) {
    if (mesh.position.distanceToSquared(lookRay.origin) > WEAPON_INTERACT_RANGE ** 2) continue;
    const distance = aimAtDrop(data, halfLength, DROP_AIM_RADIUS);
    if (distance > bestDistance || !canSeeDrop(data)) continue;
    best = data;
    bestDistance = distance;
  }
  return best;
}

function walkoverDistance(drop: DropPosition): number {
  return Math.hypot(drop.x - player.pos.x, drop.z - player.pos.z);
}

function withinWalkoverHeight(drop: DroppedWeapon): boolean {
  return Math.abs(drop.y - (player.pos.y - player.stanceHeight)) <= WEAPON_WALKOVER_HEIGHT;
}

export function getNearbyWeaponDrop(): DroppedWeapon | null {
  let closest: DroppedWeapon | null = null;
  let closestDistance = WEAPON_WALKOVER_RADIUS;
  for (const { data } of drops.values()) {
    const distance = walkoverDistance(data);
    const withinReach = distance <= WEAPON_WALKOVER_RADIUS && withinWalkoverHeight(data);
    if (awaitingWalkoverExit.has(data.id)) {
      if (!withinReach) awaitingWalkoverExit.delete(data.id);
      continue;
    }
    if (!withinReach || distance > closestDistance) continue;
    if (game.weaponSlots[getWeaponSlot(data.weapon)] || !canSeeDrop(data)) continue;
    closest = data;
    closestDistance = distance;
  }
  return closest;
}

function addSoloDrop(weapon: FirearmKey, ammo: number, { x, y, z, yaw }: DropPosition): number {
  const id = nextSoloId++;
  putDrop({ id, weapon, ammo, x, y, z, yaw });
  if (drops.size > MAX_SOLO_DROPS) {
    const oldestId = drops.keys().next().value;
    if (oldestId !== undefined) removeDrop(oldestId);
  }
  return id;
}

export function dropSoloDeathWeapon(
  weapon: FirearmKey,
  ammo: number,
  x: number,
  y: number,
  z: number,
  yaw: number,
): void {
  addSoloDrop(weapon, ammo, getWeaponDropPositionAt(x, y, z, yaw, false));
}

function pickUpSoloDrop(drop: DroppedWeapon): void {
  const slots: WeaponSlots = [...game.weaponSlots];
  const slot = getWeaponSlot(drop.weapon);
  const old = slots[slot];
  const active = getEquippedWeapon();
  slots[slot] = drop.weapon;
  removeDrop(drop.id);
  if (old) {
    const ammo = old === active ? game.weapon.ammo : game.magAmmo[old];
    addSoloDrop(old, ammo, drop);
  }
  applyWeaponInventory(slots, drop.weapon, drop);
}

export function handleSoloWeaponInteract(): void {
  const target = getTargetedWeaponDrop();
  if (target) pickUpSoloDrop(target);
}

export function handleSoloWeaponDrop(): void {
  const active = getEquippedWeapon();
  if (!active || active === 'knife') return;
  const position = getLocalWeaponDropPosition();
  const id = addSoloDrop(active, game.weapon.ammo, position);
  if (walkoverDistance(position) <= WEAPON_WALKOVER_RADIUS) awaitingWalkoverExit.add(id);
  const slots: WeaponSlots = [...game.weaponSlots];
  const slot = getWeaponSlot(active);
  slots[slot] = null;
  applyWeaponInventory(slots, slots[slot === 0 ? 1 : 0] ?? 'knife');
}

export function updateSoloWeaponDrops(): void {
  const nearby = getNearbyWeaponDrop();
  if (nearby) pickUpSoloDrop(nearby);
}

export function updateWeaponPickupPrompt(active: boolean): void {
  const prompt = document.getElementById('weaponPickupPrompt');
  if (!prompt) return;
  const target = active ? getTargetedWeaponDrop() : null;
  prompt.hidden = target === null;
  if (target) {
    const action = game.weaponSlots[getWeaponSlot(target.weapon)] ? 'Swap for' : 'Pick up';
    const label = `[F] ${action} ${WEAPONS[target.weapon].name}`;
    if (prompt.textContent !== label) prompt.textContent = label;
  }
}
