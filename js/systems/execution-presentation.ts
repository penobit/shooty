import * as THREE from 'three';
import type { EnemyUserData } from './enemy-ai.ts';
import { lookQuat, solveArm } from './enemy-rig.ts';
import { ARM } from '../models/characters/enemy.ts';

/** Presentation-only identifiers; callers map their gameplay execution type to these. */
export type ExecutionStyle = 'neck-snap' | 'kick-pistol' | 'knife';
export type ExecutionRole = 'attacker' | 'victim';

interface Pose {
  lean: number;
  headX: number;
  headY: number;
  armL: number;
  armR: number;
  elbowL: number;
  elbowR: number;
  legL: number;
  legR: number;
  kneeL: number;
  kneeR: number;
}

const neutral: Pose = {
  lean: 0,
  headX: 0,
  headY: 0,
  armL: -0.3,
  armR: -0.3,
  elbowL: -0.4,
  elbowR: -0.4,
  legL: 0,
  legR: 0,
  kneeL: 0.1,
  kneeR: 0.1,
};
type Key = readonly [number, Partial<Pose>];
const keys: Record<ExecutionStyle, Record<ExecutionRole, readonly Key[]>> = {
  'neck-snap': {
    attacker: [
      [0, {}],
      [0.12, { lean: 0.12, legL: -0.5, legR: 0.24, kneeL: 0.72 }],
      [0.23, { lean: 0.16, legL: 0.18, legR: -0.45, kneeR: 0.62, armL: -0.65, armR: -0.65 }],
      [0.36, { lean: 0.14, armL: -1.4, armR: -1.4 }],
      [0.54, { lean: 0.14, armL: -1.4, armR: -1.4 }],
      [0.63, { lean: 0.2, headY: 0.25, armL: -1.4, armR: -1.4 }],
      [0.78, { lean: 0.12, armL: -0.75, armR: -0.7 }],
      [1, {}],
    ],
    victim: [
      [0, {}],
      [0.3, { headX: -0.2, armL: -0.8, armR: -0.8 }],
      [0.54, { lean: -0.07, headY: 0.2, armL: -1.2, armR: -1.2 }],
      [0.63, { lean: -0.04, headY: -0.9, armL: -0.9, armR: -0.8 }],
      [0.8, { lean: 0.6, headY: -0.9, kneeL: 0.8, kneeR: 0.8 }],
      [1, { lean: 1.15, headY: -0.9, kneeL: 1.3, kneeR: 1.3 }],
    ],
  },
  'kick-pistol': {
    attacker: [
      [0, {}],
      [0.11, { lean: 0.1, legL: -0.4, kneeL: 0.6 }],
      [0.2, { lean: -0.13, legR: -1.15, kneeR: 1.35, armL: -0.6 }],
      [0.27, { lean: -0.17, legR: -1.52, kneeR: 0.12, armL: -0.6 }],
      [0.37, {}],
      [0.5, { lean: 0.1, legL: -0.5, legR: 0.24, kneeL: 0.67 }],
      [0.59, { lean: 0.12, legL: 0.23, legR: -0.45, kneeR: 0.61 }],
      [0.68, { lean: 0.39, headX: 0.35, armR: -0.4, elbowR: -0.25 }],
      [0.83, { lean: 0.39, headX: 0.35, armR: -0.4, elbowR: -0.25 }],
      [0.91, { lean: 0.18 }],
      [0.945, { legL: 0.36, legR: -0.15, kneeL: 0.48 }],
      [0.975, { legL: -0.18, legR: 0.3, kneeR: 0.42 }],
      [1, {}],
    ],
    victim: [
      [0, {}],
      [0.26, {}],
      [0.37, { armL: -1.25, armR: -1.45, elbowL: -0.35, elbowR: -0.45, kneeL: 0.45, kneeR: 0.25 }],
      [0.46, { armL: -0.48, armR: -0.42, elbowL: -0.05, elbowR: -0.05 }],
      [0.82, { armL: -0.48, armR: -0.42, elbowL: -0.05, elbowR: -0.05 }],
      [0.85, { armL: -0.48, armR: -0.42, headY: 0.18 }],
      [1, { armL: -0.48, armR: -0.42, elbowL: -0.05, elbowR: -0.05 }],
    ],
  },
  knife: {
    attacker: [
      [0, {}],
      [0.13, { lean: 0.12, legL: -0.48, kneeL: 0.6 }],
      [0.24, { lean: 0.18, legR: -0.38, kneeR: 0.55, armL: -1, armR: -0.68 }],
      [0.38, { lean: 0.19, armL: -1.4, armR: -0.9 }],
      [0.66, { lean: 0.19, armL: -1.4, armR: -0.9 }],
      [0.8, { lean: 0.1, armL: -0.65, armR: -0.55 }],
      [1, {}],
    ],
    victim: [
      [0, {}],
      [0.3, { lean: -0.08, armL: -0.6, armR: -0.8 }],
      [0.52, { lean: -0.05, headX: -0.28, armL: -0.55, armR: -0.8 }],
      [0.65, { lean: -0.04, headX: -0.22, headY: 0.23, armL: -0.7, armR: -0.9 }],
      [0.8, { lean: 0.8, kneeL: 0.9, kneeR: 1.1 }],
      [1, { lean: 1.15, headX: 0.5, kneeL: 1.4, kneeR: 1.4 }],
    ],
  },
};

/** Sample a fresh pose at normalized progress; safe to retain between calls. */
export function sampleExecutionPose(
  style: ExecutionStyle,
  role: ExecutionRole,
  progress: number,
): Readonly<Pose> {
  const frames = keys[style][role];
  const t = THREE.MathUtils.clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  let i = 1;
  while (i < frames.length - 1 && t > frames[i]![0]) i++;
  const a = frames[i - 1]!;
  const b = frames[i]!;
  const x = THREE.MathUtils.smoothstep(t, a[0], b[0]);
  const from = { ...neutral, ...a[1] };
  const to = { ...neutral, ...b[1] };
  const pose = { ...neutral };
  for (const name of Object.keys(pose) as (keyof Pose)[])
    pose[name] = THREE.MathUtils.lerp(from[name], to[name], x);
  return pose;
}

const euler = new THREE.Euler();
const quaternion = new THREE.Quaternion();
const WAIST_Y = 0.92;
const HEAD_PIVOT = new THREE.Vector3(0, 1.48, 0);
export const EXECUTION_PISTOL_SHOT = 0.81;

export function executionFall(progress: number): number {
  return THREE.MathUtils.smoothstep(progress, 0.26, 0.46) * (Math.PI / 2 - 0.035);
}

export function executionVictimPosition(
  style: ExecutionStyle,
  progress: number,
  position: THREE.Vector3,
  yaw: number,
): THREE.Vector3 {
  if (style !== 'kick-pistol') return position;
  const fall = executionFall(progress);
  const travel = 0.87 * THREE.MathUtils.smoothstep(progress, 0.26, 0.48);
  return position
    .clone()
    .add(
      new THREE.Vector3(-Math.sin(yaw) * travel, 0.21 * Math.sin(fall), -Math.cos(yaw) * travel),
    );
}

export function executionHeadPoint(
  style: ExecutionStyle,
  progress: number,
  position: THREE.Vector3,
  yaw: number,
  offset: THREE.Vector3,
): THREE.Vector3 {
  const p = sampleExecutionPose(style, 'victim', progress);
  return offset
    .clone()
    .applyEuler(new THREE.Euler(p.headX, p.headY, 0))
    .add(HEAD_PIVOT)
    .sub(new THREE.Vector3(0, WAIST_Y, 0))
    .applyEuler(new THREE.Euler(p.lean, 0, 0))
    .add(new THREE.Vector3(0, WAIST_Y - hipDrop(p), 0))
    .applyEuler(
      new THREE.Euler(
        style === 'kick-pistol' ? executionFall(progress) : 0,
        yaw + Math.PI,
        0,
        'YXZ',
      ),
    )
    .add(position);
}

function reach(
  rig: EnemyUserData,
  side: 1 | -1,
  wrist: THREE.Vector3,
  blend: number,
  orientation?: THREE.Quaternion,
): void {
  const [shoulder, elbow, hand] =
    side === 1 ? [rig.armL, rig.elbowL, rig.handL] : [rig.armR, rig.elbowR, rig.handR];
  const upper = new THREE.Quaternion();
  const forearm = new THREE.Quaternion();
  solveArm(
    shoulder.position,
    wrist,
    new THREE.Vector3(side * 0.6, -1, 0),
    ARM.upper,
    ARM.fore,
    upper,
    forearm,
    new THREE.Vector3(),
  );
  shoulder.quaternion.slerp(upper, blend);
  elbow.quaternion.slerp(upper.invert().multiply(forearm), blend);
  if (orientation) hand.quaternion.slerp(forearm.invert().multiply(orientation), blend);
}

export function applySlitThroatGrip(
  rig: EnemyUserData,
  progress: number,
  position: THREE.Vector3,
  yaw: number,
): void {
  const grip =
    THREE.MathUtils.smoothstep(progress, 0.19, 0.37) *
    (1 - THREE.MathUtils.smoothstep(progress, 0.66, 0.8));
  if (!grip) return;
  rig.upper.updateWorldMatrix(true, false);
  const inverse = rig.upper.matrixWorld.clone().invert();
  const head = (offset: THREE.Vector3) =>
    executionHeadPoint('knife', progress, position, yaw, offset).applyMatrix4(inverse);
  reach(rig, 1, head(new THREE.Vector3(0.1, 0.16, -0.02)), grip);

  const cut = THREE.MathUtils.smoothstep(progress, 0.48, 0.64);
  const bladeContact = head(
    new THREE.Vector3(THREE.MathUtils.lerp(0.075, -0.075, cut), 0.055, 0.065),
  );
  const bladeBase = head(
    new THREE.Vector3(THREE.MathUtils.lerp(-0.075, -0.24, cut), 0.055, -0.085),
  );
  const bladeDirection = bladeContact.clone().sub(bladeBase).normalize();
  const wrist = bladeContact.clone().addScaledVector(bladeDirection, -0.22);
  reach(rig, -1, wrist, grip, lookQuat(bladeDirection, new THREE.Quaternion()));
}

/** Use the pistol mount's muzzle as the sight line while keeping the hand on the grip. */
export function applyExecutionPistol(
  rig: EnemyUserData,
  progress: number,
  position: THREE.Vector3,
  yaw: number,
): void {
  const aim =
    THREE.MathUtils.smoothstep(progress, 0.63, 0.76) *
    (1 - THREE.MathUtils.smoothstep(progress, 0.9, 0.97));
  rig.upper.updateWorldMatrix(true, false);
  const head = rig.upper.worldToLocal(
    executionHeadPoint('kick-pistol', progress, position, yaw, new THREE.Vector3(0, 0.16, 0)),
  );
  const wrist = rig.armR.position.clone().add(new THREE.Vector3(0.03, -0.45, 0.11 + 0.19 * aim));
  const muzzle = rig.muzzle.position.clone().sub(rig.gripR.position);
  const direction = head.clone().sub(wrist).normalize();
  const orientation = new THREE.Quaternion();
  // The barrel sits above the grip. Iterate the small offset in the weapon's rotated frame.
  for (let i = 0; i < 6; i++) {
    lookQuat(direction, orientation);
    const offset = new THREE.Vector3(muzzle.x, muzzle.y, 0).applyQuaternion(orientation);
    direction.copy(head).sub(wrist).sub(offset).normalize();
  }
  lookQuat(direction.lerp(new THREE.Vector3(0, -0.8, 0.6), 1 - aim).normalize(), orientation);
  const recoil =
    THREE.MathUtils.smoothstep(progress, EXECUTION_PISTOL_SHOT, 0.825) *
    (1 - THREE.MathUtils.smoothstep(progress, 0.825, 0.88));
  wrist.addScaledVector(direction, -0.045 * recoil);
  rig.gun.quaternion.copy(orientation);
  rig.gun.position.copy(wrist).sub(rig.gripR.position.clone().applyQuaternion(orientation));
  reach(rig, -1, wrist, 1, orientation);
}

/** Step up behind the victim for the grab, then blend back to gameplay position. */
export function neckSnapAlignment(progress: number): number {
  return (
    THREE.MathUtils.smoothstep(progress, 0, 0.32) *
    (1 - THREE.MathUtils.smoothstep(progress, 0.79, 1))
  );
}

export function applyNeckSnapGrip(
  rig: EnemyUserData,
  progress: number,
  victimPosition: THREE.Vector3,
  victimYaw: number,
): void {
  const grip =
    THREE.MathUtils.smoothstep(progress, 0.17, 0.36) *
    (1 - THREE.MathUtils.smoothstep(progress, 0.64, 0.77));
  if (!grip) return;
  const p = sampleExecutionPose('neck-snap', 'victim', progress);
  const headRotation = new THREE.Euler(p.headX, p.headY, 0);
  const upperRotation = new THREE.Euler(p.lean, 0, 0);
  const modelRotation = new THREE.Euler(0, victimYaw + Math.PI, 0);
  rig.upper.updateWorldMatrix(true, false);
  const inverse = rig.upper.matrixWorld.clone().invert();
  for (const [side, shoulder, elbow] of [
    [1, rig.armL, rig.elbowL],
    [-1, rig.armR, rig.elbowR],
  ] as const) {
    const wrist = new THREE.Vector3(side * 0.11, 0.14, -0.015)
      .applyEuler(headRotation)
      .add(HEAD_PIVOT)
      .sub(new THREE.Vector3(0, WAIST_Y, 0))
      .applyEuler(upperRotation)
      .add(new THREE.Vector3(0, WAIST_Y - hipDrop(p), 0))
      .applyEuler(modelRotation)
      .add(victimPosition)
      .applyMatrix4(inverse);
    const upper = new THREE.Quaternion();
    const forearm = new THREE.Quaternion();
    solveArm(
      shoulder.position,
      wrist,
      new THREE.Vector3(side * 0.6, -1, 0),
      ARM.upper,
      ARM.fore,
      upper,
      forearm,
      new THREE.Vector3(),
    );
    shoulder.quaternion.slerp(upper, grip);
    elbow.quaternion.slerp(upper.invert().multiply(forearm), grip);
  }
}

function hipDrop(pose: Pose): number {
  return 0.56 * (1 - Math.cos((pose.kneeL + pose.kneeR) * 0.25));
}
function arm(object: THREE.Object3D, x: number, weight: number): void {
  quaternion.setFromEuler(euler.set(x, 0, 0));
  object.quaternion.slerp(quaternion, weight);
}

/** Apply after normal locomotion/aim posing, on either local or remote rig. */
export function applyExecutionPose(
  rig: EnemyUserData,
  style: ExecutionStyle,
  role: ExecutionRole,
  progress: number,
  weight = 1,
): void {
  const w = THREE.MathUtils.clamp(Number.isFinite(weight) ? weight : 0, 0, 1);
  if (!w) return;
  const p = sampleExecutionPose(style, role, progress);
  const hipsY = -hipDrop(p);
  rig.hips.position.y = THREE.MathUtils.lerp(rig.hips.position.y, hipsY, w);
  rig.upper.rotation.x = THREE.MathUtils.lerp(rig.upper.rotation.x, p.lean, w);
  rig.upper.rotation.y = THREE.MathUtils.lerp(rig.upper.rotation.y, 0, w);
  rig.upper.rotation.z = THREE.MathUtils.lerp(rig.upper.rotation.z, 0, w);
  rig.upper.position.x *= 1 - w;
  rig.upper.position.y = THREE.MathUtils.lerp(
    rig.upper.position.y,
    hipsY + WAIST_Y * (1 - Math.cos(p.lean)),
    w,
  );
  rig.upper.position.z = THREE.MathUtils.lerp(rig.upper.position.z, -WAIST_Y * Math.sin(p.lean), w);
  rig.head.rotation.x = THREE.MathUtils.lerp(rig.head.rotation.x, p.headX, w);
  rig.head.rotation.y = THREE.MathUtils.lerp(rig.head.rotation.y, p.headY, w);
  rig.head.rotation.z *= 1 - w;
  arm(rig.armL, p.armL, w);
  arm(rig.armR, p.armR, w);
  arm(rig.elbowL, p.elbowL, w);
  arm(rig.elbowR, p.elbowR, w);
  rig.legL.rotation.x = THREE.MathUtils.lerp(rig.legL.rotation.x, p.legL, w);
  rig.legR.rotation.x = THREE.MathUtils.lerp(rig.legR.rotation.x, p.legR, w);
  rig.kneeL.rotation.x = THREE.MathUtils.lerp(rig.kneeL.rotation.x, p.kneeL, w);
  rig.kneeR.rotation.x = THREE.MathUtils.lerp(rig.kneeR.rotation.x, p.kneeR, w);
}

/** Place a cinematic camera around the midpoint of the two actors. `yaw` is attacker facing. */
export function positionExecutionCamera(
  camera: THREE.PerspectiveCamera,
  style: ExecutionStyle,
  progress: number,
  attacker: THREE.Vector3,
  victim: THREE.Vector3,
  yaw: number,
  colliders: THREE.Object3D[] = [],
): void {
  const t = THREE.MathUtils.clamp(Number.isFinite(progress) ? progress : 0, 0, 1);
  const forward = new THREE.Vector3(-Math.sin(yaw), 0, -Math.cos(yaw));
  const right = new THREE.Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const target = new THREE.Vector3()
    .addVectors(attacker, victim)
    .multiplyScalar(0.5)
    .add(
      new THREE.Vector3(
        0,
        style === 'kick-pistol'
          ? 1.05 - 0.38 * THREE.MathUtils.smoothstep(t, 0.28, 0.62)
          : style === 'knife'
            ? 1.38
            : 1.15,
        0,
      ),
    );
  const offsets =
    style === 'neck-snap'
      ? [2.4, -1.5, 0.45]
      : style === 'kick-pistol'
        ? [3.1, -0.9, 0.8]
        : [0.65, 2.4, 0.18];
  const desired = target
    .clone()
    .addScaledVector(right, offsets[0]! + t * 0.3)
    .addScaledVector(forward, offsets[1]!)
    .add(new THREE.Vector3(0, offsets[2]!, 0));
  const direction = desired.clone().sub(target);
  const distance = direction.length();
  if (distance > 0 && colliders.length) {
    direction.multiplyScalar(1 / distance);
    const ray = new THREE.Raycaster(target, direction, 0, distance);
    const hit = ray.intersectObjects(colliders, false)[0];
    if (hit) desired.copy(target).addScaledVector(direction, Math.max(0.1, hit.distance - 0.16));
  }
  camera.position.copy(desired);
  camera.lookAt(target);
}
