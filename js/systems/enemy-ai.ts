import * as THREE from 'three';
import { isSmokeBetween } from './grenade-effects.ts';
import { raycaster } from '../core/raycaster.ts';
import { player } from '../entities/player.ts';
import { enemies, spawnEnemies } from '../entities/enemies.ts';
import { game } from '../state.ts';
import { sounds } from '../audio/sounds.ts';
import { toListenerSpace } from '../audio/spatial.ts';
import { ENEMY_STEP_RANGE } from '../audio/footsteps.ts';
import { updateHUD, dmgFlashEl, showDamageDirection } from '../ui/hud.ts';
import { collidesWithWall, getGroundHeight } from '../world/collision.ts';
import { getMapHalf, mapColliders } from '../world/map.ts';
import { blocksCharacterMove, type CharacterBody } from '../world/character-collision.ts';
import { endGame } from './game-flow.ts';
import { damageLocalPlayer } from './player-vitals.ts';
import { killEnemy } from './corpses.ts';
import { solveArm, lookQuat } from './enemy-rig.ts';
import { WEAPONS } from '../weapons/definitions.ts';
import { FIREARM_CATALOG, type FirearmKey } from '../weapons/catalog.ts';
import { selectWorldPistolMuzzle } from '../models/weapons/firearms.ts';
import { getDualPistolHand } from '../weapons/inventory.ts';

import { setEnemyHitFlash, LEG, ARM } from '../models/characters/enemy.ts';

// Eye lenses on the goggles (userData.eyes)
export type EnemyEye = THREE.Mesh<
  THREE.BufferGeometry,
  THREE.MeshBasicMaterial | THREE.MeshStandardMaterial
>;

// Shape of enemy.userData: the rig parts built in models/characters/enemy.js plus the AI state.
export interface EnemyUserData {
  blindT?: number;
  hp: number;
  maxHp: number;
  /** Armor points soaked before hp (see systems/vitals.ts applyDamage); absent = none. */
  armor?: number;
  maxArmor?: number;
  speed: number;
  shootTimer: number;
  ammo: number;
  weapon: FirearmKey;
  walkPhase: number;
  walkW: number;
  radius: number;
  stepTimer: number;
  baseY: number;
  velY?: number;
  hitFlash: number;
  dead?: boolean;
  alert: boolean; // aware of the player (otherwise idles / wanders)
  awareness: number; // 0..1, fills while the player is in view
  canSee: boolean;
  losT: number;
  lostT: number; // seconds since the player was last seen
  lastSeen: THREE.Vector3;
  idleT: number;
  idleWalk: boolean;
  wanderYaw: number;
  lookPhase: number;
  aimBlend: number;
  sinceShot: number;
  recoilT: number;
  flashT: number;
  holdT: number;
  engaged: boolean;
  headYaw: number;
  headPitch: number;
  stepIdx?: number;
  // Tactical movement / fire control (all optional: set lazily by the AI)
  sprinting?: boolean;
  slideT?: number;
  slideCd?: number;
  slideDx?: number;
  slideDz?: number;
  jumpCd?: number;
  strafeDir?: number;
  strafeT?: number;
  steerT?: number;
  steerAng?: number;
  stuckT?: number;
  trackT?: number;
  burstLeft?: number;
  burstIdx?: number;
  hips: THREE.Object3D;
  upper: THREE.Object3D;
  head: THREE.Object3D;
  legL: THREE.Object3D;
  legR: THREE.Object3D;
  kneeL: THREE.Object3D;
  kneeR: THREE.Object3D;
  footL: THREE.Object3D;
  footR: THREE.Object3D;
  armL: THREE.Object3D;
  armR: THREE.Object3D;
  elbowL: THREE.Object3D;
  elbowR: THREE.Object3D;
  handL: THREE.Object3D;
  handR: THREE.Object3D;
  gun: THREE.Object3D;
  gripR: THREE.Object3D;
  gripL: THREE.Object3D;
  stockPoint: THREE.Object3D;
  muzzle: THREE.Object3D;
  muzzleFlash: THREE.Object3D;
  eyes: EnemyEye[];
}

interface LegAngles {
  hip: number;
  knee: number;
  foot: number;
}

interface LegChain {
  hip: THREE.Object3D;
  knee: THREE.Object3D;
  foot: THREE.Object3D;
  off: number;
  stanceZ: number;
}

const PLAYER_HIT_RADIUS = 0.5;

// Combat / movement tuning
const SHOOT_RANGE = 18; // shoots and aims inside this distance
const HOLD_RANGE = 10; // stops to shoot once inside this distance...
const HOLD_RESET = 12; // ...and re-arms the stop only after backing out past this
const ADVANCE_STOP = 4; // keeps closing in until this close
const SHOOT_SOON = 0.6; // aims this long before a shot
const SHOT_WINDOW = 1.5; // stays shouldered this long after a shot
const RUN_MUL = 1.35; // chasing / closing in
const SPRINT_MUL = 2.1; // far from the target
const SLIDE_MUL = 2.6;
const SLIDE_TIME = 0.7;
const SPRINT_RANGE = 12; // sprints while the target is further than this
const SLIDE_MAX = 16; // may slide into cover/combat while sprinting inside this
const JUMP_SPEED = 6.5;
const GRAVITY = 20;
const AIM_BLEND_RATE = 8; // 1 - exp(-rate * dt): settles in ~0.25 s

// Rifle poses
const AIM_PITCH_MAX = 0.61; // 35 degrees down at most
const AIM_PITCH_UP_MAX = 0.1; // ...but never more than ~6 degrees up
const LOW_PITCH = -0.44; // muzzle 25 degrees down in low ready
const TORSO_TURN = -0.44; // shooter's stance: torso turned 25 degrees to the right
const HEAD_YAW_MAX = 1.047; // +-60 degrees
const HEAD_PITCH_MAX = 0.4;
const CHEEK_TILT = 0.12; // head tilts toward the stock
const RECOIL_TIME = 0.12;
const RECOIL_KICK = 0.04; // metres back along the rifle axis
const RECOIL_PITCH = 0.052; // ~3 degrees muzzle up
const FLASH_TIME = 0.06;

// Prone: the rig pivots around its feet, so the body is laid flat and lifted a
// little so the limbs and weapon rest on top of the floor instead of through it.
export const PRONE_BODY_ANGLE = 1.42;
export const PRONE_BODY_LIFT = 0.3;

export interface UpperPoseOptions {
  /** Local aim pitch limits; third person needs to aim along the rotated body. */
  aimPitchMin?: number;
  aimPitchMax?: number;
  /** Torso yaw override (radians). Defaults to the shooter's stance turn. */
  torsoYaw?: number;
  /** Extra torso pitch/lean (radians, positive leans forward). */
  torsoPitch?: number;
  /** Torso roll (radians). */
  torsoRoll?: number;
  /**
   * Rotate the torso about its waist (at this height in the torso frame) instead of
   * the rig origin on the ground, which otherwise slides a leaning torso off the hips.
   */
  torsoPivotY?: number;
  /** Vertical torso offset applied together with torsoPivotY. */
  torsoBaseY?: number;
}

export interface WalkOptions {
  /** +1 forward, -1 backpedal (reverses the gait phase). */
  direction?: number;
  /** Stride length multiplier. */
  stride?: number;
  /** Foot clearance multiplier. */
  lift?: number;
  /** Pelvis lowering multiplier (longer strides need a lower pelvis to stay reachable). */
  drop?: number;
}

// Pocket = where the butt of the stock sits (upper-frame coordinates)
const POCKET_AIM = new THREE.Vector3(-0.11, 1.46, 0.08); // right shoulder, in front of the collarbone
const POCKET_LOW = new THREE.Vector3(-0.11, 1.4, 0.05); // stock against the right shoulder
// Elbow poles: the elbows bend down and slightly out (aim) or tucked (low ready)
const POLE_AIM_R = new THREE.Vector3(-0.35, -1, -0.25);
const POLE_LOW_R = new THREE.Vector3(-0.15, -1, -0.3);
const POLE_AIM_L = new THREE.Vector3(0.45, -1, 0);
const POLE_LOW_L = new THREE.Vector3(0.15, -1, -0.25);

const HEAD_PIVOT = new THREE.Vector3(0, 1.48, 0);
const AXIS_X = new THREE.Vector3(1, 0, 0);
const AXIS_Y = new THREE.Vector3(0, 1, 0);
const _soundPos = new THREE.Vector3();

// Walk cycle tuning (also used by net/remotePlayers.ts)
const WALK_STRIDE = 0.3; // how far each foot reaches fore/aft of its hip
const WALK_LIFT = 0.1; // foot clearance at mid-swing
const WALK_DROP = 0.06; // pelvis lowering while walking (keeps stance legs from overstretching)
const WALK_FULL_SPEED = 0.5;

const clamp1 = (v: number): number => Math.max(-1, Math.min(1, v));

// Two-bone IK in the sagittal plane. Hip sits at (z=0, y=hipY) in the group
// frame; the ankle is driven to (zt, yt). Returns joint angles using the same
// sign convention as the model: positive hip/knee rotation.x swings the limb
// backwards (-Z), and the foot angle cancels the shin so the boot stays level.
function solveLeg(zt: number, yt: number, hipY: number): LegAngles {
  const L1 = LEG.thigh,
    L2 = LEG.shin;
  const maxD = L1 + L2 - 1e-6;
  let dz = zt,
    dy = yt - hipY; // dy is negative (target below hip)
  let d = Math.hypot(dz, dy);
  if (d > maxD) {
    const k = maxD / d;
    dz *= k;
    dy *= k;
    d = maxD;
  }
  const down = -dy;
  const phiT = Math.atan2(dz, down); // forward angle of hip->ankle line
  const alpha = Math.acos(clamp1((L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const beta = Math.acos(clamp1((L2 * L2 + d * d - L1 * L1) / (2 * L2 * d)));
  return {
    hip: -(phiT + alpha), // thigh forward angle is phiT + alpha
    knee: alpha + beta, // knee flexion (shin folds back)
    foot: phiT - beta, // shin forward angle; cancelled by the ankle
  };
}

// Walk cycle for the legs, hips and footfall sounds. Standing shooters are
// planted in a stance (left foot forward) that fades in with aimBlend.
export function animateWalk(
  e: THREE.Group,
  dt: number,
  speed: number,
  dist: number,
  options: WalkOptions = {},
): void {
  const direction = options.direction ?? 1;
  const strideLen = WALK_STRIDE * (options.stride ?? 1);
  const liftLen = WALK_LIFT * (options.lift ?? 1);
  const dropLen = WALK_DROP * (options.drop ?? 1);
  const u = e.userData as EnemyUserData;
  const target = Math.min(1, speed / WALK_FULL_SPEED);
  u.walkW += (target - u.walkW) * Math.min(1, dt * 8);
  const w = u.walkW;
  const stance = u.aimBlend * (1 - w);

  // One stance phase (pi) covers 2*STRIDE of ground, so phase rate = v*pi/(2*STRIDE).
  u.walkPhase += (direction * speed * dt * Math.PI) / (2 * strideLen);
  const p = u.walkPhase;

  // Pelvis lowers and bobs (lowest when the feet are furthest apart).
  u.hips.position.y = w * (-dropLen - 0.015 * Math.cos(2 * p));
  const hipY = LEG.hipY + u.hips.position.y;

  const legs: LegChain[] = [
    { hip: u.legL, knee: u.kneeL, foot: u.footL, off: 0, stanceZ: 0.07 },
    { hip: u.legR, knee: u.kneeR, foot: u.footR, off: Math.PI, stanceZ: -0.04 },
  ];
  for (const leg of legs) {
    const q = p + leg.off;
    const s = Math.sin(q);
    const c = Math.cos(q);
    // Stance (s > 0): foot slides back along the ground. Swing (s < 0): foot lifts and reaches forward.
    const swing = Math.max(0, -s);
    const zt = w * strideLen * c + stance * leg.stanceZ;
    const sol = solveLeg(zt, LEG.ankleY + w * liftLen * swing, hipY);
    leg.hip.rotation.x = sol.hip;
    leg.knee.rotation.x = sol.knee;
    leg.foot.rotation.x = sol.foot + w * 0.3 * swing; // toes dip while the foot is in the air
  }

  // One footfall per half cycle.
  const stepIdx = Math.floor(p / Math.PI);
  if (stepIdx !== u.stepIdx) {
    u.stepIdx = stepIdx;
    if (w > 0.5 && dist < ENEMY_STEP_RANGE) {
      const world = e.getWorldPosition(_soundPos);
      sounds.enemyStep(toListenerSpace(world));
    }
  }
}

// Two-bone arm IK: the wrist goes to the grip, the hand takes the gun's orientation.
function armIK(
  shoulder: THREE.Object3D,
  elbow: THREE.Object3D,
  hand: THREE.Object3D,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  gunQ: THREE.Quaternion,
): void {
  const upperQ = new THREE.Quaternion();
  const foreQ = new THREE.Quaternion();
  const E = new THREE.Vector3();
  solveArm(shoulder.position, target, pole, ARM.upper, ARM.fore, upperQ, foreQ, E);
  shoulder.quaternion.copy(upperQ);
  elbow.quaternion.copy(upperQ).invert().multiply(foreQ);
  hand.quaternion.copy(foreQ).invert().multiply(gunQ);
}

const _torsoPivot = new THREE.Vector3();
const _torsoOffset = new THREE.Vector3();

// Poses the torso, head, rifle and both arms in the torso frame, blending
// between low ready (b = 0) and shouldered (b = 1).
// camG is the player's head position in the enemy group frame.
export function poseUpper(
  e: THREE.Group,
  dt: number,
  camG: THREE.Vector3,
  knifeReach?: number,
  options: UpperPoseOptions = {},
): void {
  const u = e.userData as EnemyUserData;
  const b = u.aimBlend;
  const w = u.walkW;
  const p = u.walkPhase;
  const sway = Math.sin(p) * w;
  const lowW = 1 - b;
  const pitchMin = options.aimPitchMin ?? -AIM_PITCH_MAX;
  const pitchMax = options.aimPitchMax ?? AIM_PITCH_UP_MAX;

  // Torso: slight walk lean; turns right into the shot.
  u.upper.rotation.set(
    0.03 * w + (options.torsoPitch ?? 0),
    (options.torsoYaw ?? TORSO_TURN * b) + 0.05 * sway * (1 - 0.5 * b),
    options.torsoRoll ?? 0,
  );
  if (options.torsoPivotY !== undefined) {
    // position = pivot - R * pivot, so the waist stays put while the torso turns
    _torsoPivot.set(0, options.torsoPivotY, 0);
    _torsoOffset.copy(_torsoPivot).applyEuler(u.upper.rotation);
    u.upper.position.set(
      -_torsoOffset.x,
      (options.torsoBaseY ?? 0) + _torsoPivot.y - _torsoOffset.y,
      -_torsoOffset.z,
    );
  }
  u.upper.updateMatrix();
  const invUpper = u.upper.matrix.clone().invert();

  const camU = camG.clone().applyMatrix4(invUpper);

  // Head: look at the player (yaw limited), tilt the cheek toward the stock when shouldered.
  const hd = camU.clone().sub(HEAD_PIVOT);
  const hYaw = THREE.MathUtils.clamp(Math.atan2(hd.x, hd.z), -HEAD_YAW_MAX, HEAD_YAW_MAX);
  const hPitch = THREE.MathUtils.clamp(
    Math.atan2(hd.y, Math.hypot(hd.x, hd.z)),
    -HEAD_PITCH_MAX,
    HEAD_PITCH_MAX,
  );
  const k = 1 - Math.exp(-dt * 8);
  u.headYaw += (hYaw - u.headYaw) * k;
  u.headPitch += (hPitch - u.headPitch) * k;
  u.head.rotation.set(-u.headPitch, u.headYaw, CHEEK_TILT * b);

  // Shouldered: muzzle on the player's head, pitch clamped.
  const dA = camU.clone().sub(POCKET_AIM);
  const yawA = Math.atan2(dA.x, dA.z);
  const pitchA = THREE.MathUtils.clamp(
    Math.atan2(dA.y, Math.hypot(dA.x, dA.z)),
    pitchMin,
    pitchMax,
  );
  const fAim = new THREE.Vector3(
    Math.sin(yawA) * Math.cos(pitchA),
    Math.sin(pitchA),
    Math.cos(yawA) * Math.cos(pitchA),
  );

  // Low ready: muzzle 25 degrees down toward the player, plus walk sway.
  const yawG = Math.atan2(camG.x, camG.z);
  const fLow = new THREE.Vector3(
    Math.sin(yawG) * Math.cos(LOW_PITCH),
    Math.sin(LOW_PITCH),
    Math.cos(yawG) * Math.cos(LOW_PITCH),
  ).transformDirection(invUpper);
  fLow.x += 0.03 * sway * lowW;

  const f = fLow.lerp(fAim, b).normalize();
  const pocket = POCKET_LOW.clone().lerp(POCKET_AIM, b);
  pocket.y += 0.012 * Math.cos(2 * p) * w * lowW;

  // Rifle orientation plus recoil (pitch up, kick back along the axis).
  const gunQ = lookQuat(f, new THREE.Quaternion());
  const kick = Math.max(0, u.recoilT) / RECOIL_TIME;
  gunQ.multiply(new THREE.Quaternion().setFromAxisAngle(AXIS_X, -RECOIL_PITCH * kick));

  // Gun origin: the stock butt (stockPoint) sits at the pocket.
  const origin = pocket
    .clone()
    .addScaledVector(u.stockPoint.position.clone().applyQuaternion(gunQ), -1)
    .add(new THREE.Vector3(0, 0, -RECOIL_KICK * kick).applyQuaternion(gunQ));
  u.gun.position.copy(origin);
  u.gun.quaternion.copy(gunQ);

  // Grips in the torso frame (the arms IK to these).
  const gR = u.gripR.position.clone().applyQuaternion(gunQ).add(origin);
  const gL = u.gripL.position.clone().applyQuaternion(gunQ).add(origin);
  if (knifeReach !== undefined) {
    gR.addScaledVector(f, 0.17 * knifeReach);
    gR.y += 0.09 * knifeReach;
    gL.addScaledVector(f, -0.13);
    gL.y -= 0.04;
  }

  armIK(u.armR, u.elbowR, u.handR, gR, POLE_LOW_R.clone().lerp(POLE_AIM_R, b), gunQ);
  armIK(u.armL, u.elbowL, u.handL, gL, POLE_LOW_L.clone().lerp(POLE_AIM_L, b), gunQ);
}

export function damagePlayer(amount: number, from: THREE.Vector3, killerName?: string): void {
  if (game.gameOver) return; // already dying: the kill cam is showing, not another hit
  showDamageDirection(from);
  damageLocalPlayer(amount);
  dmgFlashEl.style.opacity = '1';
  setTimeout(() => (dmgFlashEl.style.opacity = '0'), 120);
  sounds.damage();
  updateHUD();
  if (player.hp <= 0) endGame(from, killerName);
}

// Starts the recoil kick and the muzzle flash.
export function triggerShotFx(e: THREE.Group): void {
  const u = e.userData as EnemyUserData;
  u.sinceShot = 0;
  u.recoilT = RECOIL_TIME;
  u.flashT = FLASH_TIME;
  e.userData.lastShotAt = performance.now() / 1000; // minimap reveal
}

// True when no wall or platform lies between the enemy's muzzle and the player's eye.
export function hasClearShot(enemy: THREE.Group): boolean {
  const from = enemy.position.clone();
  from.y += 1.2;
  const toEye = player.pos.clone().sub(from);
  const dist = toEye.length();
  raycaster.set(from, toEye.normalize());
  raycaster.far = dist;
  const hits = raycaster.intersectObjects(mapColliders, false);
  return !(hits.length > 0 && hits[0]!.distance < dist - 0.5);
}

// Hitscan: the shot resolves immediately. Walls block it; otherwise it hits
// when the (slightly spread) line passes close enough to the player.
export function enemyShoot(enemy: THREE.Group, spreadMul = 1): void {
  const u = enemy.userData as EnemyUserData;
  // Bots reload between their normal shots, so their combat cadence stays the same.
  const weapon = WEAPONS[u.weapon];
  if (u.ammo === 0) u.ammo = weapon.magSize;
  if (u.weapon === 'elites') selectWorldPistolMuzzle(u.gun, getDualPistolHand(u.ammo));
  u.ammo--;
  triggerShotFx(enemy);

  const from = enemy.position.clone();
  from.y += 1.2;
  const eye = player.pos.clone();
  const toEye = eye.clone().sub(from);
  const dist = toEye.length();

  const dir = toEye.clone().normalize();
  const spread = (0.055 + weapon.hipSpread * 0.35) * spreadMul;
  dir.x += (Math.random() - 0.5) * spread;
  dir.y += (Math.random() - 0.5) * spread;
  dir.z += (Math.random() - 0.5) * spread;
  dir.normalize();

  raycaster.set(from, dir);
  raycaster.far = dist;
  const wallHits = raycaster.intersectObjects(mapColliders, false);
  const blocked = wallHits.length > 0 && wallHits[0]!.distance < dist - 0.5;
  const world = enemy.getWorldPosition(_soundPos);
  weapon.sound(toListenerSpace(world));
  if (blocked) return;

  const along = eye.clone().sub(from).dot(dir);
  const missDist = eye.clone().sub(from).sub(dir.clone().multiplyScalar(along)).length();
  if (along > 0 && missDist < PLAYER_HIT_RADIUS) {
    const damage = Math.max(5, Math.min(20, weapon.damage * (weapon.pellets ? 0.85 : 0.44)));
    damagePlayer(Math.round(damage), enemy.position, enemy.name);
  }
}

/** Rifles, SMGs, machine guns and the Glock 18 fire full-auto; the rest are semi-auto. */
export function isAutomatic(key: FirearmKey): boolean {
  const entry = FIREARM_CATALOG[key];
  return (
    entry.category === 'SMGs' ||
    entry.category === 'Rifles' ||
    entry.category === 'Machine guns' ||
    key === 'glock'
  );
}

// ---- perception ----
const SIGHT_RANGE = 24; // how far an unalerted enemy can spot the player
const FOV_COS = Math.cos(THREE.MathUtils.degToRad(55)); // 110 degree view cone
const NOTICE_NEAR = 4.5; // closer than this they notice you from any angle
const LOSE_TIME = 12; // alerted enemies give up searching after this long
const SEARCH_REACHED = 1.2;
const IDLE_SPEED = 0.45; // wander speed relative to full speed

const _dir = new THREE.Vector3();

// Puts an enemy into combat mode, aware of where the player is right now.
export function alertEnemy(e: THREE.Group): void {
  const u = e.userData as EnemyUserData;
  if (u.dead) return;
  if (!u.alert) u.shootTimer = Math.max(u.shootTimer, 0.5 + Math.random() * 0.5); // reaction time
  u.alert = true;
  u.awareness = 1;
  u.lostT = 0;
  u.canSee = true;
  u.lastSeen.copy(player.pos);
}

// A loud noise (a gunshot) alerts everyone within earshot.
export function alertEnemiesNear(pos: THREE.Vector3, radius: number): void {
  for (const e of enemies) {
    if (Math.hypot(e.position.x - pos.x, e.position.z - pos.z) < radius) alertEnemy(e);
  }
}

function canSeePlayer(
  e: THREE.Group,
  u: EnemyUserData,
  dist: number,
  toPlayer: THREE.Vector3,
): boolean {
  if (dist > SIGHT_RANGE) return false;
  if (!u.alert && dist >= NOTICE_NEAR) {
    // unaware enemies only see what is inside their view cone
    const facing = toPlayer.x * Math.sin(e.rotation.y) + toPlayer.z * Math.cos(e.rotation.y);
    if (facing < FOV_COS) return false;
  }
  if (isSmokeBetween(new THREE.Vector3(e.position.x, e.position.y + 1.5, e.position.z), player.pos))
    return false;
  return hasClearShot(e);
}

function turnTo(e: THREE.Group, angle: number, rate: number, dt: number): number {
  let diff = angle - e.rotation.y;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  e.rotation.y += diff * Math.min(1, dt * rate);
  return diff;
}

// Moves toward (dx, dz), sliding along walls. Careful movers also refuse ledges.
function moveEnemy(e: THREE.Group, dx: number, dz: number, careful: boolean): boolean {
  const nx = e.position.x + dx;
  const nz = e.position.z + dz;
  const mapLimit = getMapHalf() - 1.5;
  const proneOffset = player.stance === 'prone' ? 0.7 : 0;
  const bodies: CharacterBody[] = [
    {
      x: player.pos.x - Math.sin(player.yaw) * proneOffset,
      y: player.pos.y - player.stanceHeight,
      z: player.pos.z - Math.cos(player.yaw) * proneOffset,
      radius: player.radius + (player.stance === 'prone' ? 0.35 : 0),
      height: Math.max(0.7, player.stanceHeight + 0.2),
    },
    ...enemies
      .filter((other) => other !== e && other.userData.dead !== true)
      .map((other) => ({
        x: other.position.x,
        y: other.position.y,
        z: other.position.z,
        radius: 0.5,
        height: 1.8,
      })),
  ];
  const ok = (x: number, z: number): boolean =>
    !collidesWithWall(x, z, 0.5, e.position.y) &&
    !blocksCharacterMove(e.position.x, e.position.z, x, z, e.position.y, 0.5, 1.8, bodies) &&
    (!careful ||
      (Math.abs(x) < mapLimit &&
        Math.abs(z) < mapLimit &&
        Math.abs(getGroundHeight(x, z, e.position.y) - e.position.y) < 0.35));
  let moved = false;
  if (ok(nx, e.position.z)) {
    e.position.x = nx;
    moved = true;
  }
  if (ok(e.position.x, nz)) {
    e.position.z = nz;
    moved = true;
  }
  return moved;
}

export function updateEnemies(dt: number): void {
  for (const e of enemies) {
    const u = e.userData as EnemyUserData;
    const toPlayer = new THREE.Vector3().subVectors(player.pos, e.position);
    toPlayer.y = 0;
    const dist = toPlayer.length();
    toPlayer.normalize();

    // ---- perception (line of sight is re-checked a few times a second) ----
    u.losT -= dt;
    if ((u.blindT ?? 0) > 0) {
      u.blindT = Math.max(0, (u.blindT ?? 0) - dt);
      u.canSee = false;
      u.losT = 0;
    } else if (u.losT <= 0) {
      u.losT = 0.15;
      u.canSee = canSeePlayer(e, u, dist, toPlayer);
    }
    if (u.canSee) {
      if (!u.alert) {
        u.awareness = Math.min(1, u.awareness + dt * 2.5 * (1.2 - dist / SIGHT_RANGE));
        if (u.awareness >= 1) alertEnemy(e);
      } else {
        u.lastSeen.copy(player.pos);
        u.lostT = 0;
      }
    } else if (u.alert) {
      u.lostT += dt;
      if (u.lostT > LOSE_TIME) {
        u.alert = false;
        u.awareness = 0;
        u.idleT = 0;
      }
    } else {
      u.awareness = Math.max(0, u.awareness - dt * 0.4);
    }

    const startX = e.position.x;
    const startZ = e.position.z;
    let holding = false;
    const engagedNow = u.alert && u.canSee;

    const groundNow = getGroundHeight(e.position.x, e.position.z, e.position.y);
    const grounded = (u.velY ?? 0) <= 0 && e.position.y <= groundNow + 0.05;
    u.slideCd = (u.slideCd ?? 0) - dt;
    u.jumpCd = (u.jumpCd ?? 0) - dt;
    u.strafeT = (u.strafeT ?? 0) - dt;
    u.steerT = (u.steerT ?? 0) - dt;
    u.trackT = (u.trackT ?? 0) - dt;
    let sprinting = false;
    let sliding = false;

    if (u.alert) {
      // Keep following the player: while the trail is warm, re-read their position.
      if (!u.canSee && u.trackT <= 0 && dist < 45) {
        u.lastSeen.copy(player.pos);
        u.trackT = 1.2;
      }
      // Face and approach the player, or the last place they were seen.
      const tgt = u.canSee ? player.pos : u.lastSeen;
      _dir.set(tgt.x - e.position.x, 0, tgt.z - e.position.z);
      const tdist = _dir.length();
      _dir.normalize();
      turnTo(e, Math.atan2(_dir.x, _dir.z), 6, dt);

      let mx = _dir.x;
      let mz = _dir.z;
      let spd = 0;
      if ((u.slideT ?? 0) > 0) {
        u.slideT = (u.slideT ?? 0) - dt;
        sliding = true;
        mx = u.slideDx ?? mx;
        mz = u.slideDz ?? mz;
        spd = u.speed * SLIDE_MUL * (0.4 + 0.6 * Math.max(0, (u.slideT ?? 0) / SLIDE_TIME));
      } else if (engagedNow) {
        // Stop and shoot for 0.6-1.2 s once inside HOLD_RANGE, then keep closing in.
        if (dist > HOLD_RESET) u.engaged = false;
        if (!u.engaged && dist < HOLD_RANGE) {
          u.engaged = true;
          u.holdT = 0.6 + Math.random() * 0.6;
        }
        holding = u.holdT > 0;
        if (holding) u.holdT -= dt;
        if (holding || dist <= ADVANCE_STOP) {
          // Circle-strafe instead of standing still.
          if (u.strafeT <= 0) {
            u.strafeDir = Math.random() < 0.5 ? -1 : 1;
            u.strafeT = 0.8 + Math.random() * 1.4;
          }
          const side = u.strafeDir ?? 1;
          mx = _dir.z * side;
          mz = -_dir.x * side;
          spd = u.speed * 0.6;
        } else {
          sprinting = dist > SPRINT_RANGE;
          spd = u.speed * (sprinting ? SPRINT_MUL : RUN_MUL);
          if (
            sprinting &&
            dist < SLIDE_MAX &&
            u.slideCd <= 0 &&
            grounded &&
            Math.random() < dt * 1.5
          ) {
            u.slideT = SLIDE_TIME;
            u.slideCd = 4 + Math.random() * 3;
            u.slideDx = mx;
            u.slideDz = mz;
          }
        }
        // Dodge-hop in a fight.
        if (grounded && u.jumpCd <= 0 && dist > 3 && Math.random() < dt * 0.6) {
          u.velY = JUMP_SPEED;
          u.jumpCd = 2.5 + Math.random() * 2.5;
        }
      } else {
        u.engaged = false;
        u.holdT = 0;
        if (tdist > SEARCH_REACHED) {
          sprinting = tdist > 8;
          spd = u.speed * (sprinting ? SPRINT_MUL : RUN_MUL);
        }
      }

      // Get around obstacles: sidestep after being stuck, and hop low ones.
      if (u.steerT > 0 && !sliding) {
        const a = u.steerAng ?? 0;
        const c = Math.cos(a);
        const s = Math.sin(a);
        const rx = mx * c - mz * s;
        mz = mx * s + mz * c;
        mx = rx;
      }
      if (spd > 0) {
        const sx = e.position.x;
        const sz = e.position.z;
        moveEnemy(e, mx * spd * dt, mz * spd * dt, false);
        const got = Math.hypot(e.position.x - sx, e.position.z - sz);
        if (got < spd * dt * 0.3) {
          u.stuckT = (u.stuckT ?? 0) + dt;
          if (u.stuckT > 0.2) {
            u.stuckT = 0;
            u.steerT = 0.6 + Math.random() * 0.6;
            u.steerAng = (Math.random() < 0.5 ? -1 : 1) * (0.8 + Math.random() * 0.8);
            if (grounded && u.jumpCd <= 0) {
              u.velY = JUMP_SPEED;
              u.jumpCd = 1;
            }
          }
        } else {
          u.stuckT = 0;
        }
      }
    } else {
      // Unaware: stand around, look about, and wander slowly.
      u.engaged = false;
      u.holdT = 0;
      u.idleT -= dt;
      if (u.idleT <= 0) {
        u.idleWalk = Math.random() < 0.55;
        u.idleT = 2 + Math.random() * 3;
        u.wanderYaw = e.rotation.y + (Math.random() - 0.5) * 2.4;
      }
      const diff = turnTo(e, u.wanderYaw, 2.5, dt);
      if (u.idleWalk && Math.abs(diff) < 0.5) {
        const sp = u.speed * IDLE_SPEED * dt;
        const blockedMove = !moveEnemy(
          e,
          Math.sin(e.rotation.y) * sp,
          Math.cos(e.rotation.y) * sp,
          true,
        );
        if (blockedMove) {
          u.idleT = 0.4 + Math.random() * 0.6;
          u.idleWalk = false;
          u.wanderYaw = e.rotation.y + Math.PI * (0.6 + Math.random() * 0.8);
        }
      }
    }

    // Gravity: fall when walking off an edge, snap up ramps.
    const groundY = getGroundHeight(e.position.x, e.position.z, e.position.y);
    let vy = u.velY ?? 0;
    if (vy > 0 || e.position.y > groundY + 0.05) {
      vy -= GRAVITY * dt;
      e.position.y = Math.max(groundY, e.position.y + vy * dt);
      if (e.position.y === groundY) vy = 0;
    } else {
      e.position.y = groundY;
      vy = 0;
    }
    u.velY = vy;

    // Drive the walk cycle from the distance actually covered this frame,
    // so blocked or stopped enemies settle back into the idle pose.
    const covered = Math.hypot(e.position.x - startX, e.position.z - startZ);

    u.shootTimer -= dt;
    u.sinceShot += dt;
    u.recoilT -= dt;
    u.flashT -= dt;
    u.sprinting = sprinting;
    if (!engagedNow) u.burstLeft = 0;
    if (engagedNow && !sprinting && dist < SHOOT_RANGE && u.shootTimer <= 0 && hasClearShot(e)) {
      const weapon = WEAPONS[u.weapon];
      if (isAutomatic(u.weapon)) {
        // Bursts of 3-8 rounds at the weapon's cyclic rate, with bloom as the burst climbs.
        if ((u.burstLeft ?? 0) <= 0) {
          u.burstLeft = 3 + Math.floor(Math.random() * 6);
          u.burstIdx = 0;
        }
        enemyShoot(e, 1 + (u.burstIdx ?? 0) * 0.12);
        u.burstIdx = (u.burstIdx ?? 0) + 1;
        const left = (u.burstLeft ?? 1) - 1;
        u.burstLeft = left;
        u.shootTimer = left > 0 ? weapon.fireRate * 1.1 : 0.4 + Math.random() * 0.8;
      } else {
        // Semi-auto: one pull per shot, paced by the weapon and a human trigger finger.
        enemyShoot(e);
        u.shootTimer = Math.max(weapon.fireRate, 0.3 + Math.random() * 0.4);
      }
      if (u.ammo === 0) u.shootTimer = Math.max(u.shootTimer, weapon.reloadTime * 0.6);
      for (const eye of u.eyes) eye.material.color.setHex(0xff8800);
      setTimeout(() => {
        const eu = e.userData as EnemyUserData;
        if (e.userData && eu.eyes && !eu.dead) {
          for (const eye of eu.eyes) eye.material.color.setHex(0xff2020);
        }
      }, 150);
    }

    // Shouldered when in range and about to shoot, shooting, or holding position.
    const aiming =
      engagedNow &&
      dist < SHOOT_RANGE &&
      !sprinting &&
      !sliding &&
      (holding || u.shootTimer < SHOOT_SOON || u.sinceShot < SHOT_WINDOW || (u.burstLeft ?? 0) > 0);
    u.aimBlend += ((aiming ? 1 : 0) - u.aimBlend) * (1 - Math.exp(-dt * AIM_BLEND_RATE));

    const gait: WalkOptions = sliding
      ? { stride: 0.3, lift: 0.2, drop: 6 }
      : sprinting
        ? { stride: 1.6, lift: 1.5, drop: 1.4 }
        : {};
    animateWalk(e, dt, dt > 0 ? covered / dt : 0, dist, gait);

    // Target point in the enemy's own frame: the player (or last sighting) when alert.
    const camG = new THREE.Vector3();
    if (u.alert) {
      camG
        .subVectors(u.canSee ? player.pos : u.lastSeen, e.position)
        .applyAxisAngle(AXIS_Y, -e.rotation.y);
    } else {
      // Unaware: eyes sweep slowly left and right ahead of them.
      u.lookPhase += dt * 0.7;
      camG.set(Math.sin(u.lookPhase) * 2.2, 1.4, 5);
    }
    poseUpper(e, dt, camG, undefined, {
      torsoPitch: sliding ? -0.35 : sprinting ? 0.2 : 0,
    });

    u.muzzleFlash.visible = u.flashT > 0;
    if (u.muzzleFlash.visible) u.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.4);

    if (!game.gameOver && u.alert && dist < 1.3) {
      damageLocalPlayer(15 * dt * 4);
      showDamageDirection(e.position);
      dmgFlashEl.style.opacity = '0.7';
      setTimeout(() => (dmgFlashEl.style.opacity = '0'), 80);
      updateHUD();
      if (player.hp <= 0) endGame(e.position, e.name);
    }

    if (u.hitFlash > 0) {
      u.hitFlash -= dt;
      const intensity = Math.max(0, u.hitFlash / 0.1);
      setEnemyHitFlash(e, intensity);
    }

    if (u.hp <= 0) {
      killEnemy(e);
      const idx = enemies.indexOf(e);
      if (idx !== -1) enemies.splice(idx, 1);
      game.score += 25;
      updateHUD();
      if (enemies.length === 0) setTimeout(spawnEnemies, 600);
    }
  }
}
