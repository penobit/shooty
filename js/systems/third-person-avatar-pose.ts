import * as THREE from 'three';
import { player } from '../entities/player.ts';
import { game } from '../state.ts';
import { ARM } from '../models/characters/enemy.ts';
import type { EnemyUserData } from './enemy-ai.ts';
import { PRONE_BODY_ANGLE, PRONE_BODY_LIFT } from './enemy-ai.ts';
import { solveArm } from './enemy-rig.ts';
import type { LocalAvatar } from './third-person-avatar-types.ts';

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
export function updateLimbPose(av: LocalAvatar, dt: number): number {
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
export function poseArmor(av: LocalAvatar, q: number): void {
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
export function poseWeaponActions(av: LocalAvatar): void {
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

/** World aim point -> the rig's local frame (group yaw, mirror, prone tilt). */
export function aimToBodyFrame(
  av: LocalAvatar,
  world: THREE.Vector3,
  out: THREE.Vector3,
): THREE.Vector3 {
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
