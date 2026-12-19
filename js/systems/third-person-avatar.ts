import * as THREE from 'three';
import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { game, getEquippedWeapon } from '../state.ts';
import { buildEnemyModel, disposeEnemyModel, ARM } from '../models/characters/enemy.ts';
import { getProfile } from '../storage/store.ts';
import type { SkinKey } from '../skins/definitions.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { animateWalk, poseUpper, PRONE_BODY_ANGLE, PRONE_BODY_LIFT } from './enemy-ai.ts';
import { solveArm } from './enemy-rig.ts';
import { applyTraversalPose } from './traversal-pose.ts';
import type { TraversalKind } from './traversal.ts';
import { ledgeRelativeToFeet, type LedgeTarget } from './traversal-path.ts';
import { displayHeldFirearm } from '../models/weapons/firearms.ts';
import { buildKnife } from '../models/weapons/knife.ts';
import { makePlateGeometry } from '../models/armor-plate.ts';
import { getWeaponHandSide } from '../models/weapons/weapon-hand.ts';
import { getAds } from './ads.ts';
import { getArmorUseProgress } from './armor.ts';
import { input } from './input.ts';
import { movementState } from './movement-physics.ts';
import { getThirdPersonCameraCloseness } from './third-person-camera.ts';
import { updateLiveAimPoint } from './third-person-aim.ts';
import { isThirdPerson, onViewModeChange } from './view-mode.ts';
import { isLocalDowned } from './downed-state.ts';
import { getActiveHoldAction } from './hold-action.ts';
import { applyDownedPose, applyRevivePose } from './downed-pose.ts';

// Local third-person body. It reuses the enemy character rig, but is driven by the
// local player state instead of AI, and is only rendered while the camera is in TPP.

const RECOIL_TIME = 0.12;
const FLASH_TIME = 0.06;
const KNIFE_SWING_TIME = 0.3;
const ARMOR_BLEND_RATE = 10;
/** Waist height in the torso frame; the torso leans and twists about this point. */
const TORSO_PIVOT_Y = 0.92;
/** Torso may twist this far from the legs before the hips turn to follow. */
export const TORSO_TWIST_LIMIT = Math.PI / 4;
const TURN_RECENTER_RATE = 1.6;
const FOLLOW_RATE = 12;
const MAX_LEAN_SPEED = 7;
const MAX_LANDING_DIP = 0.28;

const plateMat = new THREE.MeshStandardMaterial({
  color: 0x8a7650,
  roughness: 0.85,
  metalness: 0.05,
});
const platePanelMat = new THREE.MeshStandardMaterial({
  color: 0x23282c,
  roughness: 0.4,
  metalness: 0.55,
});

interface LocalAvatar {
  group: THREE.Group;
  body: THREE.Group;
  knife: THREE.Group;
  plate: THREE.Group;
  lastWeapon: string;
  lastAmmo: number;
  wasAttacking: boolean;
  knifeSwing: number;
  crouchBlend: number;
  proneBlend: number;
  slideBlend: number;
  armorBlend: number;
  traversalBlend: number;
  travKind: TraversalKind;
  travT: number;
  travYaw: number;
  lastX: number;
  lastZ: number;
  bodyYaw: number;
  speedSm: number;
  moveDir: number;
  phaseDir: number;
  relSm: number;
  leanF: number;
  leanS: number;
  turnRate: number;
  yawStable: number;
  lastYaw: number;
  sprintBlend: number;
  adsBlend: number;
  reloadBlend: number;
  switchBlend: number;
  reloadT0: number;
  kick: number;
  airTime: number;
  airBlend: number;
  riseBlend: number;
  takeoffBlend: number;
  landSquash: number;
  squash: number;
  wasOnGround: boolean;
  lastVelY: number;
  alpha: number;
  fadeMaterials: THREE.Material[];
  aimPoint: THREE.Vector3;
  /** Knock-down / hold-action (revive, plant, defuse) pose weights and their clock. */
  downedBlend: number;
  actionBlend: number;
  animTime: number;
}

export type ThirdPersonAvatarState = Readonly<
  Pick<
    LocalAvatar,
    | 'bodyYaw'
    | 'sprintBlend'
    | 'adsBlend'
    | 'reloadBlend'
    | 'switchBlend'
    | 'airBlend'
    | 'traversalBlend'
    | 'squash'
    | 'kick'
    | 'phaseDir'
    | 'alpha'
    | 'downedBlend'
    | 'actionBlend'
  >
> & { twist: number };

let avatar: LocalAvatar | null = null;
let avatarSkin: SkinKey | null = null;

function createAvatar(): LocalAvatar {
  const body = buildEnemyModel(getProfile().skin);
  const group = new THREE.Group();
  group.add(body);
  scene.add(group);

  const u = body.userData as EnemyUserData;
  // Values createEnemy() normally initialises; the pose helpers rely on them.
  u.walkPhase = 0;
  u.walkW = 0;
  u.stepIdx = 0;
  u.aimBlend = 0;
  u.headYaw = 0;
  u.headPitch = 0;
  u.holdT = 0;
  u.engaged = false;
  u.sinceShot = 99;
  u.recoilT = 0;
  u.flashT = 0;
  u.stepTimer = 0;
  u.baseY = 0;
  u.hitFlash = 0;
  u.radius = 0.5;
  u.muzzleFlash.visible = false;

  const knife = new THREE.Group();
  const knifeModel = buildKnife();
  knifeModel.rotation.y = Math.PI;
  knifeModel.position.z = 0.025;
  knife.add(knifeModel);
  knife.visible = false;
  // The hand mesh is scaled into a palm shape; cancel that at the grip.
  knife.scale.set(1 / u.handR.scale.x, 1 / u.handR.scale.y, 1 / u.handR.scale.z);
  u.handR.add(knife);

  // Ballistic plate used by the third-person armor animation.
  const plate = new THREE.Group();
  plate.add(new THREE.Mesh(makePlateGeometry(0.17, 0.22, 0.03, 0.008), plateMat));
  const panel = new THREE.Mesh(makePlateGeometry(0.13, 0.17, 0.012, 0.004), platePanelMat);
  panel.position.z = 0.017;
  plate.add(panel);
  plate.visible = false;
  u.upper.add(plate);

  group.visible = false;
  return {
    group,
    body,
    knife,
    plate,
    lastWeapon: '',
    lastAmmo: -1,
    wasAttacking: false,
    knifeSwing: 0,
    crouchBlend: 0,
    proneBlend: 0,
    slideBlend: 0,
    armorBlend: 0,
    traversalBlend: 0,
    travKind: 'vault',
    travT: 0,
    travYaw: player.yaw,
    lastX: player.pos.x,
    lastZ: player.pos.z,
    bodyYaw: player.yaw,
    speedSm: 0,
    moveDir: 1,
    phaseDir: 1,
    relSm: 0,
    leanF: 0,
    leanS: 0,
    turnRate: 0,
    yawStable: 0,
    lastYaw: player.yaw,
    sprintBlend: 0,
    adsBlend: 0,
    reloadBlend: 0,
    switchBlend: 0,
    reloadT0: 0,
    kick: 0,
    airTime: 0,
    airBlend: 0,
    riseBlend: 0,
    takeoffBlend: 0,
    landSquash: 0,
    squash: 0,
    wasOnGround: true,
    lastVelY: 0,
    alpha: 1,
    fadeMaterials: collectMaterials(body),
    aimPoint: new THREE.Vector3(),
    downedBlend: 0,
    actionBlend: 0,
    animTime: 0,
  };
}

function collectMaterials(root: THREE.Object3D): THREE.Material[] {
  const set = new Set<THREE.Material>();
  root.traverse((o) => {
    const mesh = o as THREE.Mesh;
    if (!mesh.isMesh) return;
    for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) set.add(m);
  });
  return [...set];
}

function ensureAvatar(): LocalAvatar {
  const skin = getProfile().skin;
  if (avatar && avatarSkin !== skin) {
    scene.remove(avatar.group);
    disposeEnemyModel(avatar.body);
    avatar = null;
  }
  avatar ??= createAvatar();
  avatarSkin = skin;
  return avatar;
}

const ledgeScratch: LedgeTarget = { up: 0, fwd: 0 };

export function hideThirdPersonAvatar(): void {
  if (avatar) avatar.group.visible = false;
}

function syncWeapon(av: LocalAvatar, equipped: ReturnType<typeof getEquippedWeapon>): void {
  const key = equipped ?? 'unarmed';
  if (key === av.lastWeapon) {
    if (key !== 'knife' && key !== 'unarmed' && game.weaponCustomizations?.[key])
      displayHeldFirearm(
        av.body.userData.gun as THREE.Object3D,
        key,
        game.weaponCustomizations[key],
      );
    return;
  }
  av.lastWeapon = key;
  av.lastAmmo = -1; // a new weapon must not look like a shot
  const u = av.body.userData as EnemyUserData;
  const holdingKnife = key === 'knife';
  u.gun.visible = !holdingKnife && key !== 'unarmed';
  av.knife.visible = holdingKnife;
  if (!holdingKnife && key !== 'unarmed') {
    const build = game.weaponCustomizations?.[key];
    if (build) displayHeldFirearm(u.gun, key, build);
    else displayHeldFirearm(u.gun, key);
  }
  if (holdingKnife) av.knifeSwing = 0;
}

function triggerLocalShot(av: LocalAvatar): void {
  const u = av.body.userData as EnemyUserData;
  u.recoilT = RECOIL_TIME;
  u.flashT = FLASH_TIME;
}

const TWO_PI = Math.PI * 2;

function wrapAngle(a: number): number {
  return a - TWO_PI * Math.round(a / TWO_PI);
}

function expK(dt: number, rate: number): number {
  return 1 - Math.exp(-dt * rate);
}

/** Leg joints (hip, knee, foot x-rotations) for the airborne pose. */
const AIR_RISE_L = [-1.0, 1.5, -0.6] as const;
const AIR_RISE_R = [-0.35, 0.95, -0.35] as const;
const AIR_FALL_L = [-0.3, 0.4, -0.1] as const;
const AIR_FALL_R = [0.05, 0.25, -0.05] as const;
const AIR_FALL_EXT_L = [-0.12, 0.12, 0.05] as const;
const AIR_FALL_EXT_R = [0.12, 0.1, 0.05] as const;
const TAKEOFF_L = [0.15, 0.15, 0.5] as const;
const TAKEOFF_R = [0.2, 0.12, 0.5] as const;

function airJoint(
  rise: readonly number[],
  fall: readonly number[],
  ext: readonly number[],
  tk: readonly number[],
  i: number,
  riseW: number,
  extW: number,
  takeoffW: number,
): number {
  const f = THREE.MathUtils.lerp(fall[i]!, ext[i]!, extW);
  const v = THREE.MathUtils.lerp(f, rise[i]!, riseW);
  return THREE.MathUtils.lerp(v, tk[i]!, takeoffW);
}

/**
 * Stance, slide, landing and airborne leg pose. Runs after animateWalk so it can
 * adjust the walk cycle; returns the torso pitch (radians, forward positive) it wants.
 */
function updateLimbPose(av: LocalAvatar, dt: number): number {
  const u = av.body.userData as EnemyUserData;
  const body = av.body;
  const sliding = player.sliding;
  const crouchTarget = sliding
    ? 0.9
    : player.stance === 'prone'
      ? 1
      : player.stance === 'crouching'
        ? 0.5
        : 0;
  av.crouchBlend += (crouchTarget - av.crouchBlend) * Math.min(1, dt * (sliding ? 18 : 10));
  av.slideBlend += ((sliding ? 1 : 0) - av.slideBlend) * (1 - Math.exp(-dt * 14));
  av.proneBlend += ((player.stance === 'prone' ? 1 : 0) - av.proneBlend) * (1 - Math.exp(-dt * 7));

  const crouchPose = Math.max(av.crouchBlend * (1 - av.slideBlend), av.squash * 0.9);
  const slidePose = av.slideBlend;
  body.scale.y = 1 - av.proneBlend * 0.04;
  body.rotation.x = av.proneBlend * PRONE_BODY_ANGLE;
  body.position.y = av.proneBlend * PRONE_BODY_LIFT;

  // Same stance/slide joint offsets the remote avatars use, so poses read consistently.
  u.hips.position.y -= crouchPose * 0.18;
  u.legL.rotation.x += crouchPose * -0.5;
  u.legR.rotation.x += crouchPose * -0.5;
  u.kneeL.rotation.x += crouchPose * 1.05;
  u.kneeR.rotation.x += crouchPose * 1.05;
  u.footL.rotation.x += crouchPose * -0.55;
  u.footR.rotation.x += crouchPose * -0.55;
  u.upper.position.y = -crouchPose * 0.16;
  u.upper.position.y = THREE.MathUtils.lerp(u.upper.position.y, -0.48, slidePose);
  u.hips.position.y = THREE.MathUtils.lerp(u.hips.position.y, -0.48, slidePose);
  u.legL.rotation.x = THREE.MathUtils.lerp(u.legL.rotation.x, -1.28, slidePose);
  u.legR.rotation.x = THREE.MathUtils.lerp(u.legR.rotation.x, -1.18, slidePose);
  u.kneeL.rotation.x = THREE.MathUtils.lerp(u.kneeL.rotation.x, 0.3, slidePose);
  u.kneeR.rotation.x = THREE.MathUtils.lerp(u.kneeR.rotation.x, 0.34, slidePose);
  u.footL.rotation.x = THREE.MathUtils.lerp(u.footL.rotation.x, 0.98, slidePose);
  u.footR.rotation.x = THREE.MathUtils.lerp(u.footR.rotation.x, 0.84, slidePose);

  // Airborne: knees tuck on the way up, legs reach out while falling.
  const air = av.airBlend * (1 - slidePose);
  if (air > 0.002) {
    const extW = THREE.MathUtils.clamp(-player.velY / 12, 0, 1);
    const r = av.riseBlend;
    const t = av.takeoffBlend;
    const joints: [THREE.Object3D, THREE.Object3D, THREE.Object3D, boolean][] = [
      [u.legL, u.kneeL, u.footL, true],
      [u.legR, u.kneeR, u.footR, false],
    ];
    for (const [hip, knee, foot, left] of joints) {
      const rise = left ? AIR_RISE_L : AIR_RISE_R;
      const fall = left ? AIR_FALL_L : AIR_FALL_R;
      const ext = left ? AIR_FALL_EXT_L : AIR_FALL_EXT_R;
      const tk = left ? TAKEOFF_L : TAKEOFF_R;
      hip.rotation.x = THREE.MathUtils.lerp(
        hip.rotation.x,
        airJoint(rise, fall, ext, tk, 0, r, extW, t),
        air,
      );
      knee.rotation.x = THREE.MathUtils.lerp(
        knee.rotation.x,
        airJoint(rise, fall, ext, tk, 1, r, extW, t),
        air,
      );
      foot.rotation.x = THREE.MathUtils.lerp(
        foot.rotation.x,
        airJoint(rise, fall, ext, tk, 2, r, extW, t),
        air,
      );
    }
    u.hips.position.y = THREE.MathUtils.lerp(u.hips.position.y, 0.04 * r, air);
  }

  // Torso: slight forward lean when crouched / landing, lean back through a slide.
  const crouchLean = crouchPose * 0.08 + av.squash * 0.22;
  return THREE.MathUtils.lerp(crouchLean, -0.38, slidePose);
}

// Plate path in the torso frame while the armor is fitted. Negative X is the
// character's right side, +Z is in front of the chest.
const PLATE_KEYS: readonly [number, number, number, number][] = [
  [0, -0.38, 1.02, 0.12],
  [0.12, -0.46, 1.34, 0.32],
  [0.32, -0.24, 1.32, 0.4],
  [0.56, 0.0, 1.2, 0.29],
  [0.64, 0.0, 1.18, 0.23],
  [1, 0.0, 1.18, 0.2],
];
const LEFT_HAND_KEYS: readonly [number, number, number, number][] = [
  [0, 0.24, 1.02, 0.16],
  [0.15, 0.18, 1.2, 0.3],
  [0.5, 0.16, 1.2, 0.3],
  [0.66, 0.2, 1.04, 0.2],
  [1, 0.24, 0.98, 0.12],
];

function smooth(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

function sampleKeyframes(
  keys: readonly [number, number, number, number][],
  q: number,
  out: THREE.Vector3,
): THREE.Vector3 {
  const t = THREE.MathUtils.clamp(q, 0, 1);
  for (let i = 1; i < keys.length; i++) {
    const b = keys[i]!;
    if (t <= b[0]) {
      const a = keys[i - 1]!;
      const u = smooth((t - a[0]) / Math.max(1e-5, b[0] - a[0]));
      out.set(
        THREE.MathUtils.lerp(a[1], b[1], u),
        THREE.MathUtils.lerp(a[2], b[2], u),
        THREE.MathUtils.lerp(a[3], b[3], u),
      );
      return out;
    }
  }
  const last = keys[keys.length - 1]!;
  out.set(last[1], last[2], last[3]);
  return out;
}

const targetR = new THREE.Vector3();
const targetL = new THREE.Vector3();
const restR = new THREE.Vector3();
const restL = new THREE.Vector3();
const worldTmp = new THREE.Vector3();
const upperQ = new THREE.Quaternion();
const foreQ = new THREE.Quaternion();
const elbowQ = new THREE.Quaternion();
const handQ = new THREE.Quaternion();
const elbowTarget = new THREE.Vector3();
const POLE_R = new THREE.Vector3(-0.5, -1, 0.2);
const POLE_L = new THREE.Vector3(0.5, -1, 0.2);

function poseArm(
  shoulder: THREE.Object3D,
  elbow: THREE.Object3D,
  hand: THREE.Object3D,
  target: THREE.Vector3,
  pole: THREE.Vector3,
  blend: number,
): void {
  solveArm(shoulder.position, target, pole, ARM.upper, ARM.fore, upperQ, foreQ, elbowTarget);
  shoulder.quaternion.slerp(upperQ, blend);
  elbowQ.copy(upperQ).invert().multiply(foreQ);
  elbow.quaternion.slerp(elbowQ, blend);
  hand.quaternion.slerp(handQ, blend);
}

// Third-person armor fitting: both hands pull a plate from the side, present it,
// then press it into the chest. Runs after poseUpper so it overrides the gun grip.
function poseArmor(av: LocalAvatar, q: number): void {
  const u = av.body.userData as EnemyUserData;
  const blend = av.armorBlend;
  if (blend < 0.001) {
    av.plate.visible = false;
    return;
  }

  // Current grip pose, so the arms ease out of and back into the weapon hold.
  u.upper.updateWorldMatrix(true, true);
  restR.copy(u.upper.worldToLocal(u.handR.getWorldPosition(worldTmp)));
  restL.copy(u.upper.worldToLocal(u.handL.getWorldPosition(worldTmp)));

  sampleKeyframes(PLATE_KEYS, q, targetR);
  sampleKeyframes(LEFT_HAND_KEYS, q, targetL);

  targetR.lerpVectors(restR, targetR, blend);
  targetL.lerpVectors(restL, targetL, blend);
  poseArm(u.armR, u.elbowR, u.handR, targetR, POLE_R, blend);
  poseArm(u.armL, u.elbowL, u.handL, targetL, POLE_L, blend);

  sampleKeyframes(PLATE_KEYS, q, av.plate.position);
  av.plate.visible = blend > 0.03 && q < 0.655;
  av.plate.rotation.set(0.15 * (1 - q), -0.2 * (1 - q), 0.05);
}

const gunP = new THREE.Vector3();
const gunQ = new THREE.Quaternion();
const dqTmp = new THREE.Quaternion();
const eulerTmp = new THREE.Euler();
const gripTmpR = new THREE.Vector3();
const gripTmpL = new THREE.Vector3();
const magTmp = new THREE.Vector3();
const poleTmpR = new THREE.Vector3();
const poleTmpL = new THREE.Vector3();
const MAG_LOCAL = new THREE.Vector3(0, -0.12, 0.05);
const MAG_PULL = new THREE.Vector3(0.02, -0.26, -0.06);
const POLE_ADS_R = new THREE.Vector3(-0.1, -1, -0.3);
const POLE_HIP_R = new THREE.Vector3(-0.35, -1, -0.25);
const POLE_ADS_L = new THREE.Vector3(0.15, -1, -0.1);
const POLE_HIP_L = new THREE.Vector3(0.45, -1, 0);

/** 0..1 weight of the off-hand being at the magazine during a reload (progress 0..1). */
export function magHandWeight(progress: number): number {
  const p = THREE.MathUtils.clamp(progress, 0, 1);
  const reach = smooth(p / 0.2);
  const back = 1 - smooth((p - 0.78) / 0.22);
  return Math.min(reach, back);
}

function magPull(progress: number): number {
  const p = THREE.MathUtils.clamp(progress, 0, 1);
  return smooth((p - 0.2) / 0.25) * (1 - smooth((p - 0.5) / 0.2));
}

function solveGripArm(
  shoulder: THREE.Object3D,
  elbow: THREE.Object3D,
  hand: THREE.Object3D,
  target: THREE.Vector3,
  pole: THREE.Vector3,
): void {
  solveArm(shoulder.position, target, pole, ARM.upper, ARM.fore, upperQ, foreQ, elbowTarget);
  shoulder.quaternion.copy(upperQ);
  elbow.quaternion.copy(upperQ).invert().multiply(foreQ);
  hand.quaternion.copy(foreQ).invert().multiply(gunQ);
}

/**
 * Weapon-action layer on top of poseUpper: ADS cheek weld, per-shot kick, sprint
 * carry, reload and weapon-switch motion. Moves the gun about the shoulder pocket
 * and re-solves both arms to the grips.
 */
function poseWeaponActions(av: LocalAvatar): void {
  const u = av.body.userData as EnemyUserData;
  if (!u.gun.visible) return;
  const ads = av.adsBlend * (1 - av.sprintBlend);
  const rel = av.reloadBlend;
  const sw = av.switchBlend;
  const sp = av.sprintBlend;
  const k = av.kick;
  if (ads + rel + sw + sp + Math.abs(k) < 0.01) return;

  const progress =
    av.reloadT0 > 0 ? 1 - THREE.MathUtils.clamp(game.weapon.reloadTimer / av.reloadT0, 0, 1) : 0.5;

  // Pocket (stock butt) before and after the offset.
  gunQ.copy(u.gun.quaternion);
  gunP.copy(u.stockPoint.position).applyQuaternion(gunQ).add(u.gun.position);

  // Angle the gun in the torso frame: positive pitch = muzzle down.
  const pitch = 0.95 * sw + 0.5 * sp + 0.28 * rel - 0.16 * k - 0.03 * ads;
  const roll = 0.55 * sp - 0.4 * rel;
  const yaw = 0.35 * sp;
  dqTmp.setFromEuler(eulerTmp.set(pitch, yaw, roll, 'YXZ'));
  gunQ.premultiply(dqTmp);
  gunP.x += 0.055 * ads - 0.05 * sp;
  gunP.y += 0.03 * ads - 0.13 * sw - 0.08 * sp - 0.04 * rel;
  gunP.z += 0.03 * ads - 0.07 * k - 0.05 * rel - 0.03 * sw;

  u.gun.quaternion.copy(gunQ);
  u.gun.position.copy(u.stockPoint.position).applyQuaternion(gunQ).negate().add(gunP);

  gripTmpR.copy(u.gripR.position).applyQuaternion(gunQ).add(u.gun.position);
  gripTmpL.copy(u.gripL.position).applyQuaternion(gunQ).add(u.gun.position);
  if (rel > 0.001) {
    const w = rel * magHandWeight(progress);
    magTmp.copy(MAG_LOCAL).addScaledVector(MAG_PULL, magPull(progress));
    magTmp.applyQuaternion(gunQ).add(u.gun.position);
    gripTmpL.lerp(magTmp, w);
  }

  poleTmpR.lerpVectors(POLE_HIP_R, POLE_ADS_R, ads);
  poleTmpL.lerpVectors(POLE_HIP_L, POLE_ADS_L, ads);
  solveGripArm(u.armR, u.elbowR, u.handR, gripTmpR, poleTmpR);
  solveGripArm(u.armL, u.elbowL, u.handL, gripTmpL, poleTmpL);
}

const aimTmp = new THREE.Vector3();
const bodyAim = new THREE.Vector3();
const MIN_AIM_DISTANCE = 2;

/** World aim point -> the rig's local frame (group yaw, mirror, prone tilt). */
function aimToBodyFrame(av: LocalAvatar, world: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const g = av.group;
  const body = av.body;
  const dx = world.x - g.position.x;
  const dy = world.y - g.position.y;
  const dz = world.z - g.position.z;
  const th = g.rotation.y;
  const c = Math.cos(th);
  const s = Math.sin(th);
  const lx = (dx * c - dz * s) * body.scale.x;
  const lz = dx * s + dz * c;
  const ly = dy - body.position.y;
  const a = body.rotation.x;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  return out.set(lx, ly * ca + lz * sa, -ly * sa + lz * ca);
}

/** Fades the avatar (0 hidden, 1 opaque), e.g. when the camera is very close. */
export function setThirdPersonAvatarOpacity(alpha: number): void {
  const a = THREE.MathUtils.clamp(alpha, 0, 1);
  const av = ensureAvatar();
  if (Math.abs(a - av.alpha) < 0.005) return;
  av.alpha = a;
  for (const m of av.fadeMaterials) {
    m.transparent = a < 0.999;
    m.opacity = a;
    m.depthWrite = a >= 0.5;
    m.needsUpdate = true;
  }
}

/** Current animation blends, for tests and debugging. Null until the avatar exists. */
export function getThirdPersonAvatarState(): ThirdPersonAvatarState | null {
  if (!avatar) return null;
  return Object.assign({}, avatar, {
    twist: wrapAngle(player.yaw - avatar.bodyYaw),
  }) as ThirdPersonAvatarState;
}

export function updateThirdPersonAvatar(dt: number, _moving: boolean, sprinting: boolean): void {
  if (!isThirdPerson()) {
    hideThirdPersonAvatar();
    return;
  }
  const av = ensureAvatar();
  const u = av.body.userData as EnemyUserData;
  const body = av.body;
  const g = av.group;
  const equipped = getEquippedWeapon();
  const unarmed = equipped === null;
  const holdingKnife = equipped === 'knife';
  const side = getWeaponHandSide();

  syncWeapon(av, equipped);
  setThirdPersonAvatarOpacity(
    1 - THREE.MathUtils.clamp((getThirdPersonCameraCloseness() - 0.4) / 0.5, 0, 1),
  );

  const downed = isLocalDowned();
  const actionKind = !downed ? getActiveHoldAction()?.kind : undefined;
  const holdAction = actionKind !== undefined;
  av.animTime += dt;
  av.downedBlend += ((downed ? 1 : 0) - av.downedBlend) * expK(dt, 6);
  av.actionBlend += ((holdAction ? 1 : 0) - av.actionBlend) * expK(dt, 8);
  if (!downed && av.downedBlend < 0.001) av.downedBlend = 0;
  if (!holdAction && av.actionBlend < 0.001) av.actionBlend = 0;
  // Downed or busy with a hold action: the weapon is put away.
  const handsBusy = downed || holdAction;

  const armorProgress = getArmorUseProgress();
  av.armorBlend +=
    ((armorProgress > 0 ? 1 : 0) - av.armorBlend) * (1 - Math.exp(-dt * ARMOR_BLEND_RATE));

  // ---- motion relative to facing ----
  const dxm = player.pos.x - av.lastX;
  const dzm = player.pos.z - av.lastZ;
  const teleported = Math.hypot(dxm, dzm) > 4;
  av.lastX = player.pos.x;
  av.lastZ = player.pos.z;
  let vx = teleported ? 0 : player.velX;
  let vz = teleported ? 0 : player.velZ;
  if (!teleported && dt > 0 && Math.hypot(vx, vz) < 0.01) {
    // no momentum data (e.g. scripted movement): fall back to the measured displacement
    vx = dxm / dt;
    vz = dzm / dt;
  }
  const hSpeed = Math.hypot(vx, vz);
  const onGround = player.onGround;

  // Traversal (vault / climb / window): remember the move so the pose can blend out.
  const trav = player.traversal;
  if (trav) {
    av.travKind = trav.kind;
    av.travT = trav.duration > 0 ? THREE.MathUtils.clamp(trav.elapsed / trav.duration, 0, 1) : 1;
    av.travYaw = Math.atan2(-trav.dirX, -trav.dirZ);
  }
  av.traversalBlend += ((trav ? 1 : 0) - av.traversalBlend) * expK(dt, trav ? 25 : 10);
  if (!trav && av.traversalBlend < 0.001) av.traversalBlend = 0;
  const travActive = av.traversalBlend > 0.001;

  // Air state, takeoff and landing impact.
  if (trav) {
    // The move owns the body: no air pose, takeoff or landing squash from it.
    av.airTime = 0;
    av.wasOnGround = true;
    av.lastVelY = 0;
    av.landSquash = 0;
    av.takeoffBlend = 0;
  } else if (!onGround) {
    av.airTime += dt;
    if (av.wasOnGround && player.velY > 2.5) av.takeoffBlend = 1;
    av.lastVelY = player.velY;
  } else {
    if (!av.wasOnGround && av.airTime > 0.08) {
      const impact = Math.max(0, -av.lastVelY);
      av.landSquash = Math.max(av.landSquash, THREE.MathUtils.clamp((impact - 2) / 10, 0, 1));
    }
    av.airTime = 0;
  }
  if (!trav) av.wasOnGround = onGround;
  const dip = THREE.MathUtils.clamp(-movementState.landing.offset / MAX_LANDING_DIP, 0, 1);
  av.landSquash *= Math.exp(-dt * 6);
  const squashTarget = Math.max(av.landSquash, dip * 0.8) * (1 - av.traversalBlend);
  av.squash += (squashTarget - av.squash) * expK(dt, 30);
  av.takeoffBlend *= Math.exp(-dt * 9);
  const airTarget = !trav && !onGround && av.airTime > 0.1 && !player.sliding ? 1 : 0;
  av.airBlend += (airTarget - av.airBlend) * expK(dt, airTarget > 0 ? 14 : 12);
  av.riseBlend +=
    (THREE.MathUtils.clamp((player.velY + 1.5) / 5, 0, 1) - av.riseBlend) * expK(dt, 12);

  const grounded = airTarget === 0;
  const sprintNow = sprinting && hSpeed > 2 && grounded && !player.sliding;
  av.sprintBlend += ((sprintNow ? 1 : 0) - av.sprintBlend) * expK(dt, 9);

  // Gait speed eases in and out so the legs never snap between idle and walk.
  const gaitTarget = grounded && !player.sliding ? hSpeed : 0;
  av.speedSm += (gaitTarget - av.speedSm) * expK(dt, gaitTarget > av.speedSm ? 10 : 8);

  // Velocity relative to the aim: forward/back picks the gait direction (with a little
  // hysteresis), the remainder becomes a sideways stance of the legs.
  const moving = hSpeed > 0.4;
  let relTarget = 0;
  if (moving) {
    const rel = wrapAngle(Math.atan2(-vx, -vz) - player.yaw);
    const aRel = Math.abs(rel);
    if (av.moveDir > 0 && aRel > Math.PI / 2 + 0.25) av.moveDir = -1;
    else if (av.moveDir < 0 && aRel < Math.PI / 2 - 0.25) av.moveDir = 1;
    relTarget = av.moveDir > 0 ? rel : wrapAngle(rel + Math.PI);
  } else {
    av.moveDir = 1;
  }
  av.relSm += (relTarget - av.relSm) * expK(dt, 10);
  av.phaseDir += (av.moveDir - av.phaseDir) * expK(dt, 14);
  const moveW = THREE.MathUtils.clamp(av.speedSm / 1.5, 0, 1);

  // ---- legs vs torso yaw ----
  const yawRate = dt > 0 ? Math.abs(wrapAngle(player.yaw - av.lastYaw)) / dt : 0;
  av.lastYaw = player.yaw;
  av.yawStable = yawRate < 0.15 ? av.yawStable + dt : 0;
  const prevBodyYaw = av.bodyYaw;
  if (travActive) {
    // Face the direction of the move, then ease back to the aim once it is over.
    const goal = trav ? av.travYaw : player.yaw;
    av.bodyYaw += wrapAngle(goal - av.bodyYaw) * expK(dt, FOLLOW_RATE);
  } else if (moving || !grounded || player.sliding) {
    const targetYaw = player.yaw + av.relSm * 0.5 * moveW;
    av.bodyYaw += wrapAngle(targetYaw - av.bodyYaw) * expK(dt, FOLLOW_RATE);
  } else {
    // Standing: the torso twists freely; the legs only follow once the limit is hit
    // (plus a slow re-centre that reads as a turn-in-place step).
    const twist0 = wrapAngle(player.yaw - av.bodyYaw);
    const steady = av.yawStable > 0.4;
    if (Math.abs(twist0) > TORSO_TWIST_LIMIT * 0.45 || (steady && Math.abs(twist0) > 0.01)) {
      av.bodyYaw += twist0 * expK(dt, steady ? 2.5 : TURN_RECENTER_RATE);
    }
  }
  const twistNow = wrapAngle(player.yaw - av.bodyYaw);
  const excess = twistNow - THREE.MathUtils.clamp(twistNow, -TORSO_TWIST_LIMIT, TORSO_TWIST_LIMIT);
  if (!travActive) av.bodyYaw = wrapAngle(av.bodyYaw + excess);
  const twist = wrapAngle(player.yaw - av.bodyYaw);
  const turnSpeed = dt > 0 ? Math.abs(wrapAngle(av.bodyYaw - prevBodyYaw)) / dt : 0;
  av.turnRate += (turnSpeed - av.turnRate) * expK(dt, 10);

  g.visible = av.alpha > 0.02;
  g.position.set(player.pos.x, player.pos.y - player.stanceHeight, player.pos.z);
  g.rotation.y = av.bodyYaw + Math.PI; // model faces +Z; player forward is -Z at yaw 0
  body.scale.x = side; // mirror the whole rig when the weapon is in the left hand

  // Body-frame velocity -> lean toward the direction of travel.
  const cy = Math.cos(av.bodyYaw);
  const sy = Math.sin(av.bodyYaw);
  const velF = -vx * sy - vz * cy;
  const velS = vx * cy - vz * sy;
  av.leanF += (velF / MAX_LEAN_SPEED - av.leanF) * expK(dt, 6);
  av.leanS += (velS / MAX_LEAN_SPEED - av.leanS) * expK(dt, 6);
  const leanFwd = THREE.MathUtils.clamp(av.leanF, -1, 1) * 0.16 * (grounded ? 1 : 0.5);
  const leanRoll = THREE.MathUtils.clamp(av.leanS, -1, 1) * 0.14 * side * (grounded ? 1 : 0.5);

  // ---- weapon state ----
  const ammo = game.weapon.ammo;
  if (!unarmed && !holdingKnife && av.lastAmmo >= 0 && ammo < av.lastAmmo) {
    triggerLocalShot(av);
    const kickScale = game.weapon.recoilVel > 0 ? game.weapon.recoilVel / 0.05 : 0.6;
    av.kick = Math.min(1.6, av.kick + THREE.MathUtils.clamp(kickScale, 0.3, 1.4));
  }
  av.lastAmmo = ammo;
  av.kick *= Math.exp(-dt * 13);

  const attacking = game.weapon.knifeAttack !== null;
  if (attacking && !av.wasAttacking) av.knifeSwing = KNIFE_SWING_TIME;
  av.wasAttacking = attacking;

  u.sinceShot += dt;
  u.recoilT -= dt;
  u.flashT -= dt;

  const adsT = getAds();
  const reloading = game.weapon.reloading;
  if (reloading && av.reloadT0 === 0) av.reloadT0 = Math.max(0.1, game.weapon.reloadTimer);
  if (!reloading) av.reloadT0 = 0;
  av.reloadBlend += ((reloading ? 1 : 0) - av.reloadBlend) * expK(dt, 9);
  av.switchBlend += ((game.weapon.switching ? 1 : 0) - av.switchBlend) * expK(dt, 9);
  av.adsBlend += (adsT - av.adsBlend) * expK(dt, 16);

  const aiming = adsT > 0.15 || input.mouseDown || game.weapon.recoil > 0.05;
  const proneAim = player.stance === 'prone' && !unarmed && !holdingKnife;
  const aimTarget =
    unarmed || holdingKnife || av.sprintBlend > 0.5 || player.sliding || travActive || handsBusy
      ? 0
      : proneAim || aiming
        ? 1
        : 0.55;
  const reloadDrop = (reloading || game.weapon.switching ? 0.5 : 0) + av.armorBlend;
  u.aimBlend += (Math.max(0, aimTarget - reloadDrop) - u.aimBlend) * (1 - Math.exp(-dt * 8));

  // Both hands are busy with the plate during the armor animation.
  u.gun.visible = !holdingKnife && !unarmed && !handsBusy && av.armorBlend < 0.35 && av.alpha > 0.5;
  av.knife.visible = holdingKnife && !handsBusy && av.armorBlend < 0.35 && av.alpha > 0.5;

  // ---- legs ----
  // Turn-in-place shuffles the feet; crouching and crawling shorten the stride, sprinting lengthens it.
  const shuffle = grounded && !moving && !player.sliding ? Math.min(1.2, av.turnRate * 0.35) : 0;
  const gait = Math.max(av.speedSm, shuffle);
  const stride = (1 + 0.35 * av.sprintBlend) * (1 - 0.7 * av.crouchBlend * (1 - av.slideBlend));
  animateWalk(body, dt, gait, Infinity, {
    direction: av.phaseDir,
    stride,
    lift: 1 + 0.5 * av.sprintBlend,
    drop: 1 + 1.3 * av.sprintBlend,
  });
  u.hips.rotation.y = av.relSm * 0.3 * moveW * side;
  const gaitDrop = u.hips.position.y; // pelvis drop/bob from the walk cycle only
  const limbLean = updateLimbPose(av, dt);
  // The torso rides the pelvis bob so the waist never separates from the hips.
  const torsoBaseY = u.upper.position.y + gaitDrop * (1 - av.slideBlend);

  // ---- aim-driven upper body ----
  updateLiveAimPoint(dt, av.aimPoint);
  aimTmp.copy(av.aimPoint);
  const ex = aimTmp.x - player.pos.x;
  const ey = aimTmp.y - player.pos.y;
  const ez = aimTmp.z - player.pos.z;
  const eLen = Math.hypot(ex, ey, ez);
  if (eLen < MIN_AIM_DISTANCE) {
    // too close to the body for the arms to resolve: aim along the same ray further out
    const k = eLen > 1e-4 ? MIN_AIM_DISTANCE / eLen : 0;
    aimTmp.set(
      player.pos.x + (eLen > 1e-4 ? ex * k : -Math.sin(player.yaw)),
      player.pos.y + (eLen > 1e-4 ? ey * k : 0),
      player.pos.z + (eLen > 1e-4 ? ez * k : -Math.cos(player.yaw) * MIN_AIM_DISTANCE),
    );
  }
  aimToBodyFrame(av, aimTmp, bodyAim);

  const spinePitch = THREE.MathUtils.clamp(-player.pitch * 0.35, -0.5, 0.5);
  const kickLean = -0.05 * av.kick * (holdingKnife || unarmed ? 0 : 1);
  const torsoPitch =
    limbLean + leanFwd + 0.2 * av.sprintBlend + spinePitch * (1 - av.slideBlend) + kickLean;
  const knifeReach = holdingKnife
    ? Math.sin((av.knifeSwing / KNIFE_SWING_TIME) * Math.PI)
    : undefined;
  poseUpper(body, dt, bodyAim, knifeReach, {
    aimPitchMin: -1.6,
    aimPitchMax: 1.6,
    torsoYaw: twist * side,
    torsoPitch,
    torsoRoll: leanRoll,
    torsoPivotY: TORSO_PIVOT_Y,
    torsoBaseY,
  });
  av.knifeSwing = Math.max(0, av.knifeSwing - dt);

  if (!travActive) {
    poseWeaponActions(av);
    poseArmor(av, armorProgress);
  }
  // Last: the traversal pose overrides the aim / weapon / stance posing above.
  if (travActive) {
    const ledge =
      trav && (trav.kind === 'climb' || trav.kind === 'vault')
        ? ledgeRelativeToFeet(trav, av.travT, ledgeScratch)
        : undefined;
    applyTraversalPose(u, av.travKind, av.travT, av.traversalBlend, ledge);
  }
  // Knock-down / revive poses override everything above (systems/downed.ts).
  applyDownedPose(u, body, av.downedBlend, av.animTime, Math.min(1, hSpeed / 0.4));
  if (av.actionBlend > 0) applyRevivePose(u, body, av.actionBlend, av.animTime, actionKind);

  u.muzzleFlash.visible = u.flashT > 0;
  if (u.muzzleFlash.visible) u.muzzleFlash.scale.setScalar(0.8 + Math.random() * 0.4);
}

// Hide the body immediately when the camera returns to first person, so it never
// flashes across the view on the frame of the switch.
onViewModeChange((mode) => {
  if (mode === 'fpp') hideThirdPersonAvatar();
});
