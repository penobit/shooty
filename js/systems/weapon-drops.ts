import * as THREE from 'three';
import { camera, scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { getWorldFirearmModel } from '../models/weapons/firearms.ts';
import { decorateWeapon } from '../models/weapons/customization.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import type { FirearmKey } from '../weapons/types.ts';
import type { WeaponCustomization } from '../weapons/customization.ts';
import {
  getWeaponSlot,
  WEAPON_INTERACT_RANGE,
  type DroppedWeapon,
  type WeaponSlots,
} from '../weapons/inventory.ts';
import { collidesWithWall, getGroundHeight } from '../world/collision.ts';
import { getMapHalf, mapColliders } from '../world/map.ts';
import { applyWeaponInventory } from './weapon-actions.ts';
import { isTouchDevice } from './touch-session.ts';

type DropPosition = Pick<DroppedWeapon, 'x' | 'y' | 'z' | 'yaw'>;

interface WorldDrop {
  data: DroppedWeapon;
  mesh: THREE.Group;
  halfLength: number;
  body?: DropBody;
  anim?: DropAnim;
}

interface DropBody {
  vel: THREE.Vector3;
  ang: THREE.Vector3;
  age: number;
  calm: number;
  settled: boolean;
}

interface DropAnim {
  t: number;
  fromY: number;
  spin: number;
  tiltX: number;
}

export interface DropImpulse {
  x: number;
  y: number;
  z: number;
}

const GRAVITY = 18;
const STEP = 1 / 120;
const MAX_ACCUM = 0.1;
const RESTITUTION = 0.3;
const WALL_RESTITUTION = 0.35;
const CONTACT_RADIUS = 0.09;
const MAX_FLIGHT = 6;
const MP_ANIM_TIME = 0.4;
const MP_ANIM_HEIGHT = 0.9;
const DROP_FLOOR_OFFSET = 0.1;
const MAX_SOLO_DROPS = 128;
const DROP_AIM_RADIUS = 0.18;
const templates = new Map<FirearmKey, { mesh: THREE.Group; halfLength: number }>();
const drops = new Map<number, WorldDrop>();
let nextSoloId = 1;

const lookRay = new THREE.Ray();
const wallRay = new THREE.Raycaster();
const wallDirection = new THREE.Vector3();
const segmentStart = new THREE.Vector3();
const segmentEnd = new THREE.Vector3();
const pointOnRay = new THREE.Vector3();
const axis = new THREE.Vector3();
const endPoint = new THREE.Vector3();
const arm = new THREE.Vector3();
const torqueArm = new THREE.Vector3();
const contactVel = new THREE.Vector3();
const spinQuat = new THREE.Quaternion();
const lookDir = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const scratchEuler = new THREE.Euler();
let accumulator = 0;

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

function putDrop(data: DroppedWeapon, animateArrival = false): void {
  const existing = drops.get(data.id);
  if (
    existing?.data.weapon === data.weapon &&
    JSON.stringify(existing.data.customization) === JSON.stringify(data.customization)
  ) {
    existing.data = data;
    if (existing.body || existing.anim) return;
    existing.mesh.position.set(data.x, data.y, data.z);
    existing.mesh.rotation.y = data.yaw;
    return;
  }
  if (existing) removeDrop(data.id);
  const template = getDropTemplate(data.weapon);
  const mesh = template.mesh.clone();
  const model = mesh.children[0];
  if (model instanceof THREE.Group) decorateWeapon(model, data.customization, data.weapon);
  mesh.position.set(data.x, data.y, data.z);
  mesh.rotation.y = data.yaw;
  scene.add(mesh);
  const entry: WorldDrop = { data, mesh, halfLength: template.halfLength };
  if (animateArrival) {
    entry.anim = {
      t: 0,
      fromY: MP_ANIM_HEIGHT,
      spin: (Math.random() - 0.5) * 6,
      tiltX: (Math.random() - 0.5) * 1.2,
    };
    applyArrivalAnim(entry);
  }
  drops.set(data.id, entry);
}

function removeDrop(id: number): void {
  drops.get(id)?.mesh.removeFromParent();
  drops.delete(id);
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
  for (const drop of snapshot) putDrop(drop, !drops.has(drop.id));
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

function addSoloDrop(
  weapon: FirearmKey,
  ammo: number,
  { x, y, z, yaw }: DropPosition,
  velocity?: THREE.Vector3,
  customization?: WeaponCustomization,
): number {
  const id = nextSoloId++;
  putDrop({ id, weapon, ammo, x, y, z, yaw, ...(customization ? { customization } : {}) });
  const entry = drops.get(id);
  if (entry && velocity) {
    entry.body = {
      vel: velocity.clone(),
      ang: new THREE.Vector3(
        (Math.random() - 0.5) * 14,
        (Math.random() - 0.5) * 8,
        (Math.random() - 0.5) * 14,
      ),
      age: 0,
      calm: 0,
      settled: false,
    };
    entry.mesh.rotation.set(0, yaw, 0);
  }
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
  impulse?: DropImpulse,
  customization?: WeaponCustomization,
): void {
  const bound = getMapHalf() - 0.3;
  const spawnX = THREE.MathUtils.clamp(x, -bound, bound);
  const spawnZ = THREE.MathUtils.clamp(z, -bound, bound);
  const velocity = impulse
    ? new THREE.Vector3(impulse.x, impulse.y, impulse.z)
    : new THREE.Vector3((Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2);
  addSoloDrop(weapon, ammo, { x: spawnX, y: y + 1.1, z: spawnZ, yaw }, velocity, customization);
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
    addSoloDrop(old, ammo, drop, undefined, game.weaponCustomizations?.[old]);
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
  camera.getWorldDirection(lookDir);
  const bound = getMapHalf() - 0.3;
  let x = player.pos.x + lookDir.x * 0.4;
  let z = player.pos.z + lookDir.z * 0.4;
  const y = player.pos.y - 0.35;
  if (collidesWithWall(x, z, 0.2, y - 0.5)) {
    x = player.pos.x;
    z = player.pos.z;
  }
  const position = {
    x: THREE.MathUtils.clamp(x, -bound, bound),
    y,
    z: THREE.MathUtils.clamp(z, -bound, bound),
    yaw: player.yaw,
  };
  const velocity = new THREE.Vector3(
    lookDir.x * 4 + player.velX,
    lookDir.y * 4 + 1.5,
    lookDir.z * 4 + player.velZ,
  );
  addSoloDrop(active, game.weapon.ammo, position, velocity, game.weaponCustomizations?.[active]);
  const slots: WeaponSlots = [...game.weaponSlots];
  const slot = getWeaponSlot(active);
  slots[slot] = null;
  applyWeaponInventory(slots, slots[slot === 0 ? 1 : 0] ?? 'knife');
}

// Lowest point of a capsule end versus the ground; returns penetration depth (> 0 when inside).
function contactEnd(drop: WorldDrop, body: DropBody, sign: number): boolean {
  const { x, y, z } = drop.data;
  endPoint.set(x, y, z).addScaledVector(axis, sign * drop.halfLength);
  const ground = getGroundHeight(endPoint.x, endPoint.z, endPoint.y + 0.35);
  const depth = ground + CONTACT_RADIUS - endPoint.y;
  if (depth <= 0) return false;
  drop.data.y += depth;
  arm.copy(axis).multiplyScalar(sign * drop.halfLength);
  // contact point velocity = v + w x r
  contactVel.copy(body.ang).cross(arm).add(body.vel);
  const vn = contactVel.y;
  if (vn >= 0) return true;
  const inertia = (drop.halfLength * drop.halfLength) / 3;
  torqueArm.copy(arm).cross(UP);
  const rn2 = torqueArm.lengthSq();
  const e = vn < -1 ? RESTITUTION : 0;
  const j = (-(1 + e) * vn) / (1 + rn2 / inertia);
  body.vel.y += j;
  body.ang.addScaledVector(torqueArm, j / inertia);
  // ground friction on the sliding component
  const grip = Math.exp(-5 * STEP);
  body.vel.x *= grip;
  body.vel.z *= grip;
  return true;
}

function settleDrop(drop: WorldDrop, body: DropBody): void {
  const { data, mesh } = drop;
  if (axis.y * axis.y < 0.98) data.yaw = Math.atan2(axis.x, axis.z);
  const ground = getGroundHeight(data.x, data.z, data.y + 0.35);
  data.y = ground + DROP_FLOOR_OFFSET;
  body.settled = true;
  body.vel.set(0, 0, 0);
  body.ang.set(0, 0, 0);
  mesh.quaternion.setFromEuler(scratchEuler.set(0, data.yaw, 0));
  mesh.position.set(data.x, data.y, data.z);
}

function stepBody(drop: WorldDrop, body: DropBody): void {
  const { data, mesh } = drop;
  body.age += STEP;
  body.vel.y -= GRAVITY * STEP;
  const damp = Math.exp(-0.6 * STEP);
  body.ang.multiplyScalar(damp);

  const bound = getMapHalf() - 0.3;
  const wallY = data.y - 0.3;
  const nextX = data.x + body.vel.x * STEP;
  if (Math.abs(nextX) > bound || collidesWithWall(nextX, data.z, 0.2, wallY)) {
    body.vel.x *= -WALL_RESTITUTION;
    body.vel.z *= 0.8;
    body.ang.multiplyScalar(0.8);
  } else {
    data.x = nextX;
  }
  const nextZ = data.z + body.vel.z * STEP;
  if (Math.abs(nextZ) > bound || collidesWithWall(data.x, nextZ, 0.2, wallY)) {
    body.vel.z *= -WALL_RESTITUTION;
    body.vel.x *= 0.8;
    body.ang.multiplyScalar(0.8);
  } else {
    data.z = nextZ;
  }
  data.y += body.vel.y * STEP;

  const angle = body.ang.length() * STEP;
  if (angle > 1e-6) {
    spinQuat.setFromAxisAngle(torqueArm.copy(body.ang).normalize(), angle);
    mesh.quaternion.premultiply(spinQuat).normalize();
  }
  axis.set(0, 0, 1).applyQuaternion(mesh.quaternion);
  const a = contactEnd(drop, body, 1);
  const b = contactEnd(drop, body, -1);

  const calm = body.vel.lengthSq() < 0.06 && body.ang.lengthSq() < 0.8;
  body.calm = (a || b) && calm ? body.calm + STEP : 0;
  if (body.calm > 0.15 || body.age > MAX_FLIGHT) settleDrop(drop, body);
}

function syncMesh(drop: WorldDrop): void {
  drop.mesh.position.set(drop.data.x, drop.data.y, drop.data.z);
}

function applyArrivalAnim(drop: WorldDrop): void {
  const { anim, mesh, data } = drop;
  if (!anim) return;
  const k = Math.min(anim.t / MP_ANIM_TIME, 1);
  // fall for the first 60%, then a damped hop
  let lift: number;
  if (k < 0.6) {
    const f = k / 0.6;
    lift = anim.fromY * (1 - f * f);
  } else {
    const f = (k - 0.6) / 0.4;
    lift = 0.12 * Math.sin(f * Math.PI);
  }
  const tilt = k >= 1 ? 0 : (1 - k) * (1 - k);
  mesh.position.set(data.x, data.y + lift, data.z);
  mesh.quaternion.setFromEuler(scratchEuler.set(anim.tiltX * tilt, data.yaw + anim.spin * tilt, 0));
}

function drainAccumulator(dt: number): number {
  accumulator = Math.min(accumulator + dt, MAX_ACCUM);
  const steps = Math.floor(accumulator / STEP);
  accumulator -= steps * STEP;
  return steps;
}

/** Advances solo drop physics and MP arrival animations (visual only). */
export function updateWeaponDropVisuals(dt: number): void {
  const steps = drainAccumulator(dt);
  for (const drop of drops.values()) {
    const { body, anim } = drop;
    if (body && !body.settled) {
      for (let i = 0; i < steps && !body.settled; i++) stepBody(drop, body);
      if (!body.settled) {
        syncMesh(drop);
      }
    } else if (anim) {
      anim.t += dt;
      applyArrivalAnim(drop);
      if (anim.t >= MP_ANIM_TIME) drop.anim = undefined;
    }
  }
}

export function updateSoloWeaponDrops(dt = 0): void {
  if (dt > 0) updateWeaponDropVisuals(dt);
}

export function updateWeaponPickupPrompt(active: boolean): void {
  const prompt = document.getElementById('weaponPickupPrompt');
  if (!prompt) return;
  const target = active ? getTargetedWeaponDrop() : null;
  prompt.hidden = target === null;
  if (target) {
    const action = game.weaponSlots[getWeaponSlot(target.weapon)] ? 'Swap for' : 'Pick up';
    const label = `${isTouchDevice() ? '' : '[F] '}${action} ${WEAPONS[target.weapon].name}`;
    if (prompt.textContent !== label) prompt.textContent = label;
  }
}
