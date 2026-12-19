// HE, flashbang and smoke grenades (keys 5 / 6 / 7): a quick throw that briefly lowers the
// gun, a bouncing projectile and its detonation. Multiplayer throws are relayed by the host
// and simulated by every client with the same fixed-step physics; HE damage is reported by
// the thrower like a bullet hit (host validated), flashes are judged by each viewer.
import * as THREE from 'three';
import { camera, scene } from '../core/scene.ts';
import { raycaster } from '../core/raycaster.ts';
import { player } from '../entities/player.ts';
import { enemies } from '../entities/enemies.ts';
import { blastGlass, damageGlass, glassTargets } from '../entities/glass.ts';
import { game } from '../state.ts';
import { sounds } from '../audio/sounds.ts';
import { playTone } from '../audio/audio.ts';
import { toListenerSpace } from '../audio/spatial.ts';
import { getGroundHeight, isSolidPoint, mapColliders } from '../world/map.ts';
import {
  FLASH_MAX_BLIND,
  FLASH_RADIUS,
  GRENADES,
  GRENADE_THROW_SPEED,
  HE_RADIUS,
  SMOKE_DURATION,
  flashStrength,
  heDamage,
  type GrenadeKind,
} from '../weapons/grenades.ts';
import {
  GRENADE_STEP,
  stepGrenade,
  type GrenadeBody,
  type GrenadeWorld,
} from './grenade-physics.ts';
import {
  blindLocalPlayer,
  clearGrenadeEffects,
  createGrenadeMesh,
  popFlash,
  spawnExplosion,
  spawnSmokeCloud,
  updateGrenadeEffects,
} from './grenade-effects.ts';
import { flashMessage, updateHUD } from '../ui/hud.ts';
import { input } from './input.ts';
import { isUsingArmor } from './armor.ts';
import { cancelWeaponInspect } from './weapon-inspect.ts';
import { alertEnemiesNear, damagePlayer, type EnemyUserData } from './enemy-ai.ts';
import { damageSoloEnemy } from './shooting.ts';
import { isLocalDowned } from './downed-state.ts';
import { isHoldActionActive } from './hold-action.ts';
import { isRoundFrozen } from './mp-game.ts';
import {
  getMultiplayerEnemyTargets,
  mpRegisterGrenadeSelfHit,
  isLocalDead,
  mpRegisterGrenadeHit,
  mpThrowGrenade,
} from './mp-game.ts';

export { isSmokeBetween, getBlindAmount } from './grenade-effects.ts';

const THROW_TIME = 0.6; // whole quick-throw action
const RELEASE_AT = 0.24; // grenade leaves the hand
const LOWER_RATE = 14;
const BLAST_HEARING = 30; // solo enemies within this range come to investigate

interface LiveGrenade {
  kind: GrenadeKind;
  body: GrenadeBody;
  fuse: number;
  acc: number; // unsimulated time (fixed-step accumulator)
  mesh: THREE.Group;
  local: boolean; // thrown by this client (it reports HE damage)
}

const spentSmoke: { mesh: THREE.Group; time: number }[] = [];

const live: LiveGrenade[] = [];
let throwing: { kind: GrenadeKind; t: number; released: boolean } | null = null;
let lowerBlend = 0;

// First-person grenade in hand during the throw.
const handGrenades = new Map<GrenadeKind, THREE.Group>();
const handRoot = new THREE.Group();
handRoot.visible = false;
camera.add(handRoot);
const glove = new THREE.MeshStandardMaterial({ color: 0x343b37, roughness: 0.9 });
const sleeve = new THREE.MeshStandardMaterial({ color: 0x4c5844, roughness: 0.9 });
const palm = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.16, 0.09), glove);
palm.position.set(0.035, -0.07, 0.04);
const arm = new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.31, 0.1), sleeve);
arm.position.set(0.09, -0.26, 0.09);
arm.rotation.z = 0.3;
handRoot.add(palm, arm);
const trajectory = new THREE.Mesh(
  new THREE.BufferGeometry(),
  new THREE.MeshBasicMaterial({
    color: 0xffd27a,
    transparent: true,
    opacity: 0.9,
    depthTest: false,
  }),
);
trajectory.visible = false;
trajectory.renderOrder = 20;
scene.add(trajectory);

const world: GrenadeWorld = {
  isSolid: isSolidPoint,
  // getGroundHeight reaches 0.6 m above its reference: shift it so only floors below count.
  groundAt: (x, z, y) => getGroundHeight(x, z, y - 0.6),
};

const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _dir = new THREE.Vector3();

// ---------------------------------------------------------------- queries

export function isThrowingGrenade(): boolean {
  return throwing !== null;
}

/** 0..1 how far the gun is lowered for a throw (read by weapon-update.ts). */
export function getGrenadeLower(): number {
  return lowerBlend;
}

export function getGrenadeView(): { kind: GrenadeKind; t: number } | undefined {
  return throwing && !throwing.released
    ? { kind: throwing.kind, t: throwing.t / RELEASE_AT }
    : undefined;
}

export function showSpectatorGrenade(view?: { kind: GrenadeKind; t: number }): void {
  handRoot.visible = !!view;
  if (!view) return;
  let mesh = handGrenades.get(view.kind);
  if (!mesh) {
    mesh = createGrenadeMesh(view.kind);
    handGrenades.set(view.kind, mesh);
    handRoot.add(mesh);
  }
  for (const [kind, item] of handGrenades) item.visible = kind === view.kind;
  const u = Math.max(0, Math.min(1, view.t));
  handRoot.position.set(
    0.18 - u * 0.06,
    -0.32 + Math.sin(u * Math.PI * 0.6) * 0.2,
    -0.45 + u * 0.12,
  );
  handRoot.rotation.set(-u * 0.9, 0, 0.2);
}

// ---------------------------------------------------------------- lifecycle

/** New run / match: no grenades in flight, no smoke, full pouch. */
export function resetGrenades(): void {
  for (const g of live) g.mesh.removeFromParent();
  for (const entry of spentSmoke) entry.mesh.removeFromParent();
  spentSmoke.length = 0;
  live.length = 0;
  clearGrenadeEffects();
  cancelGrenadeThrow();
  game.grenades = { explosive: 2, flash: 0, smoke: 0, [game.loadout.grenade ?? 'flash']: 2 };
}

/** A new life (multiplayer respawn) refills the pouch; the world keeps its smoke. */
export function refillGrenades(): void {
  cancelGrenadeThrow();
  game.grenades = { explosive: 2, flash: 0, smoke: 0, [game.loadout.grenade ?? 'flash']: 2 };
}

export function cancelGrenadeThrow(): void {
  throwing = null;
  handRoot.visible = false;
  trajectory.visible = false;
}

// ---------------------------------------------------------------- throwing

export function prepareGrenade(kind: GrenadeKind): boolean {
  if (
    !game.started ||
    game.gameOver ||
    isLocalDead() ||
    isLocalDowned() ||
    isRoundFrozen() ||
    isHoldActionActive() ||
    throwing ||
    (kind !== 'explosive' && kind !== (game.loadout.grenade ?? 'flash'))
  )
    return false;
  if (isUsingArmor() || game.weapon.reloading || game.weapon.switching) return false;
  if (game.grenades[kind] <= 0) {
    flashMessage('NO ' + GRENADES[kind].name);
    return false;
  }
  cancelWeaponInspect();
  input.adsHeld = false;
  throwing = { kind, t: 0, released: false };
  input.mouseDown = false;
  input.secondaryDown = false;
  sounds.switchWeapon();
  return true;
}

export function throwGrenade(kind: GrenadeKind): boolean {
  if (!throwing || throwing.kind !== kind || throwing.released) return false;
  throwing.released = true;
  throwing.t = 0;
  trajectory.visible = false;
  release(kind);
  return true;
}

function updateTrajectory(kind: GrenadeKind): void {
  const direction = new THREE.Vector3(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch),
  );
  const origin = player.pos.clone().addScaledVector(direction, 0.35);
  origin.y -= 0.1;
  if (isSolidPoint(origin.x, origin.y, origin.z)) origin.copy(player.pos);
  const velocity = direction.multiplyScalar(GRENADE_THROW_SPEED);
  velocity.y += 2.2;
  const b: GrenadeBody = {
    x: origin.x,
    y: origin.y,
    z: origin.z,
    vx: velocity.x,
    vy: velocity.y,
    vz: velocity.z,
    rolling: false,
  };
  const points = [origin.clone()];
  const steps = Math.ceil(GRENADES[kind].fuse / GRENADE_STEP);
  for (let i = 0; i < steps; i++) {
    stepGrenade(b, world);
    if (i % 6 === 0 || i === steps - 1) points.push(new THREE.Vector3(b.x, b.y, b.z));
  }
  // Start beside the view instead of directly on its centre line, then smoothly
  // converge on the physical path so the predicted landing point stays exact.
  const offset = new THREE.Vector3(0.32, -0.3, 0).applyQuaternion(camera.quaternion);
  for (let i = 0; i < points.length; i++) {
    const blend = Math.max(0, 1 - i / 12);
    points[i]?.addScaledVector(offset, blend * blend);
  }
  const previous = trajectory.geometry;
  trajectory.geometry = new THREE.TubeGeometry(
    new THREE.CatmullRomCurve3(points),
    64,
    0.035,
    6,
    false,
  );
  previous.dispose();
  trajectory.visible = true;
}

function release(kind: GrenadeKind): void {
  game.grenades[kind]--;
  updateHUD();
  // Throw from the eye along the view, with a little loft.
  _dir.set(
    -Math.sin(player.yaw) * Math.cos(player.pitch),
    Math.sin(player.pitch),
    -Math.cos(player.yaw) * Math.cos(player.pitch),
  );
  const origin = _a.copy(player.pos).addScaledVector(_dir, 0.35);
  origin.y -= 0.1;
  if (isSolidPoint(origin.x, origin.y, origin.z)) origin.copy(player.pos);
  const v = _b.copy(_dir).multiplyScalar(GRENADE_THROW_SPEED);
  v.y += 2.2;
  addGrenade(kind, origin, v, true);
  mpThrowGrenade(kind, origin, v);
  playTone(500, 0.06, 'triangle', 0.06);
}

function addGrenade(kind: GrenadeKind, o: THREE.Vector3, v: THREE.Vector3, local: boolean): void {
  const mesh = createGrenadeMesh(kind);
  mesh.position.copy(o);
  scene.add(mesh);
  live.push({
    kind,
    body: { x: o.x, y: o.y, z: o.z, vx: v.x, vy: v.y, vz: v.z, rolling: false },
    fuse: GRENADES[kind].fuse,
    acc: 0,
    mesh,
    local,
  });
}

/** A grenade thrown by another player (relayed by the host). */
export function spawnRemoteGrenade(m: {
  kind: GrenadeKind;
  ox: number;
  oy: number;
  oz: number;
  vx: number;
  vy: number;
  vz: number;
}): void {
  addGrenade(
    m.kind,
    new THREE.Vector3(m.ox, m.oy, m.oz),
    new THREE.Vector3(m.vx, m.vy, m.vz),
    false,
  );
}

function updateThrow(dt: number): void {
  if (throwing) {
    throwing.t += dt;
    if (throwing.released && throwing.t >= THROW_TIME - RELEASE_AT) cancelGrenadeThrow();
  }
  const target = throwing ? 1 : 0;
  lowerBlend += (target - lowerBlend) * (1 - Math.exp(-LOWER_RATE * dt));
  if (lowerBlend < 1e-3) lowerBlend = 0;

  // Hand-held grenade: rises, winds back and is thrown forward out of view.
  if (!throwing || throwing.released) {
    handRoot.visible = false;
    return;
  }
  updateTrajectory(throwing.kind);
  let mesh = handGrenades.get(throwing.kind);
  if (!mesh) {
    mesh = createGrenadeMesh(throwing.kind);
    mesh.visible = false;
    handGrenades.set(throwing.kind, mesh);
    handRoot.add(mesh);
  }
  for (const [kind, m] of handGrenades) m.visible = kind === throwing.kind;
  const u = Math.min(1, throwing.t / RELEASE_AT);
  handRoot.visible = true;
  handRoot.position.set(
    0.18 - u * 0.06,
    -0.32 + Math.sin(u * Math.PI * 0.6) * 0.2,
    -0.45 + u * 0.12,
  );
  handRoot.rotation.set(-u * 0.9, 0, 0.2);
}

// ---------------------------------------------------------------- simulation & detonation

export function updateGrenades(dt: number): void {
  updateThrow(dt);
  for (let i = spentSmoke.length - 1; i >= 0; i--) {
    const entry = spentSmoke[i]!;
    entry.time -= dt;
    if (entry.time <= 0) {
      entry.mesh.removeFromParent();
      spentSmoke.splice(i, 1);
    }
  }
  for (let i = live.length - 1; i >= 0; i--) {
    const g = live[i]!;
    g.acc += dt;
    let bounced = false;
    while (g.acc >= GRENADE_STEP && g.fuse > 0) {
      g.acc -= GRENADE_STEP;
      g.fuse -= GRENADE_STEP;
      const before = new THREE.Vector3(g.body.x, g.body.y, g.body.z);
      bounced = stepGrenade(g.body, world) || bounced;
      const after = new THREE.Vector3(g.body.x, g.body.y, g.body.z);
      const travel = after.sub(before);
      const distance = travel.length();
      if (distance > 0 && glassTargets.length) {
        travel.multiplyScalar(1 / distance);
        raycaster.set(before, travel);
        raycaster.far = distance;
        const hits = raycaster.intersectObjects(glassTargets, false);
        for (const hit of hits) damageGlass(hit.object, hit.point, travel);
      }
    }
    const b = g.body;
    g.mesh.position.set(b.x, b.y, b.z);
    const spin = Math.hypot(b.vx, b.vz) * dt * 3;
    g.mesh.rotation.x += spin;
    g.mesh.rotation.z += spin * 0.6;
    if (bounced) playTone(1500, 0.04, 'triangle', 0.05, true, toListenerSpace(b));
    if (g.fuse <= 0) {
      live.splice(i, 1);
      if (g.kind === 'smoke') spentSmoke.push({ mesh: g.mesh, time: SMOKE_DURATION });
      else g.mesh.removeFromParent();
      detonate(g);
    }
  }
  updateGrenadeEffects(dt);
}

function hasLineOfSight(from: THREE.Vector3, to: THREE.Vector3): boolean {
  _dir.subVectors(to, from);
  const dist = _dir.length();
  if (dist < 0.05) return true;
  raycaster.set(from, _dir.multiplyScalar(1 / dist));
  raycaster.far = dist;
  const hit = raycaster.intersectObjects(mapColliders, false)[0];
  return !hit || hit.distance >= dist - 0.3;
}

/** Window panes can sit behind the wall's front face; allow that last bit of wall,
 * but never allow a floor or ceiling to transmit a blast to another storey. */
function hasBlastSightToGlass(from: THREE.Vector3, to: THREE.Vector3): boolean {
  const direction = to.clone().sub(from);
  const distance = direction.length();
  if (distance < 0.05) return true;
  raycaster.set(from, direction.multiplyScalar(1 / distance));
  raycaster.far = distance;
  const hit = raycaster.intersectObjects(mapColliders, false)[0];
  if (!hit || hit.distance >= distance - 0.05) return true;
  if (distance - hit.distance > 1.2 || !hit.face) return false;
  const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
  return Math.abs(normal.y) < 0.5;
}

function detonate(g: LiveGrenade): void {
  const at = new THREE.Vector3(g.body.x, g.body.y, g.body.z);
  if (g.kind === 'smoke') {
    spawnSmokeCloud(at);
    sounds.reloadStart(toListenerSpace(at));
    return;
  }
  // Lift the blast point off the floor so rays clear the surface it rests on.
  const blast = at.clone();
  blast.y += 0.25;
  if (g.kind === 'explosive') {
    spawnExplosion(at);
    blastGlass(blast, HE_RADIUS, hasBlastSightToGlass);
    if (g.local) applyHeDamage(blast);
    if (game.mode === 'solo') alertEnemiesNear(at, BLAST_HEARING);
    return;
  }
  popFlash(at);
  flashViewer(blast);
  if (game.mode === 'solo') flashEnemies(blast);
}

function applyHeDamage(blast: THREE.Vector3): void {
  const self = player.pos.clone();
  const selfDamage = heDamage(blast.distanceTo(self));
  if (selfDamage > 0 && hasLineOfSight(blast, self)) {
    if (game.mode === 'mp') mpRegisterGrenadeSelfHit(selfDamage);
    else damagePlayer(selfDamage, blast, 'YOUR GRENADE');
  }
  if (game.mode === 'mp') {
    for (const t of getMultiplayerEnemyTargets()) {
      _b.set(t.pos.x, t.pos.y + 1, t.pos.z);
      const damage = heDamage(blast.distanceTo(_b));
      if (damage > 0 && hasLineOfSight(blast, _b)) mpRegisterGrenadeHit(t.id, damage);
    }
    return;
  }
  for (const e of [...enemies]) {
    const u = e.userData as EnemyUserData;
    if (u.dead) continue;
    _b.set(e.position.x, e.position.y + 1, e.position.z);
    const distance = blast.distanceTo(_b);
    if (distance >= HE_RADIUS || !hasLineOfSight(blast, _b)) continue;
    const dir = _b.clone().sub(blast).setY(0.4).normalize();
    damageSoloEnemy(e, heDamage(distance), false, { dir, damage: heDamage(distance) * 2 });
  }
}

function flashViewer(flash: THREE.Vector3): void {
  if (game.gameOver || isLocalDead()) return;
  const eye = camera.getWorldPosition(_a);
  const distance = eye.distanceTo(flash);
  if (distance >= FLASH_RADIUS || !hasLineOfSight(flash, eye)) return;
  camera.getWorldDirection(_b);
  const facing = _dir.subVectors(flash, eye).normalize().dot(_b);
  blindLocalPlayer(flashStrength(distance, facing), FLASH_MAX_BLIND);
}

function flashEnemies(flash: THREE.Vector3): void {
  for (const e of enemies) {
    const u = e.userData as EnemyUserData;
    if (u.dead) continue;
    _a.set(e.position.x, e.position.y + 1.5, e.position.z);
    const distance = _a.distanceTo(flash);
    if (distance >= FLASH_RADIUS || !hasLineOfSight(flash, _a)) continue;
    _b.set(Math.sin(e.rotation.y), 0, Math.cos(e.rotation.y));
    const facing = _dir.subVectors(flash, _a).normalize().dot(_b);
    const strength = flashStrength(distance, facing);
    u.blindT = Math.max(u.blindT ?? 0, FLASH_MAX_BLIND * strength);
  }
}
