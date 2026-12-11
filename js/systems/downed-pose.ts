import * as THREE from 'three';
import type { EnemyUserData } from './enemy-ai.ts';

// Full-body knock-down and revive poses on the shared character rig, used by the local
// third-person avatar and by remote avatars. Conventions match systems/traversal-pose.ts:
// leg x-rotation negative swings the limb forward, arms are quaternion shoulder pivots
// (x negative = forward/up, -PI = overhead) and torso pitch is positive leaning forward.
//
// Call these AFTER the stance / aim posing for the frame; `weight` fades them in and out.

/** Waist height in the torso frame; the torso leans about this point. */
const WAIST_Y = 0.92;
/** Downed bodies lie partly on their side (radians about the spine). */
export const DOWNED_ROLL = 0.5;
const CRAWL_HZ = 0.9;
const PUMP_HZ = 1.8;

const eulerTmp = new THREE.Euler();
const quatTmp = new THREE.Quaternion();

function blendQuat(target: THREE.Quaternion, x: number, y: number, z: number, w: number): void {
  quatTmp.setFromEuler(eulerTmp.set(x, y, z, 'XYZ'));
  target.slerp(quatTmp, w);
}

function lerpTo(o: THREE.Object3D, axis: 'x' | 'y' | 'z', value: number, w: number): void {
  o.rotation[axis] = THREE.MathUtils.lerp(o.rotation[axis], value, w);
}

function blendLeg(
  hip: THREE.Object3D,
  knee: THREE.Object3D,
  foot: THREE.Object3D,
  h: number,
  k: number,
  f: number,
  w: number,
): void {
  lerpTo(hip, 'x', h, w);
  lerpTo(hip, 'z', 0, w);
  lerpTo(knee, 'x', k, w);
  lerpTo(foot, 'x', f, w);
}

function leanTorso(u: EnemyUserData, lean: number, hipsY: number, w: number): void {
  const c = Math.cos(lean);
  const s = Math.sin(lean);
  u.upper.rotation.x = THREE.MathUtils.lerp(u.upper.rotation.x, lean, w);
  u.upper.rotation.y = THREE.MathUtils.lerp(u.upper.rotation.y, 0, w);
  u.upper.rotation.z = THREE.MathUtils.lerp(u.upper.rotation.z, 0, w);
  u.upper.position.y = THREE.MathUtils.lerp(u.upper.position.y, hipsY + WAIST_Y * (1 - c), w);
  u.upper.position.z = THREE.MathUtils.lerp(u.upper.position.z, -WAIST_Y * s, w);
}

/**
 * Knocked down: lying prone (the caller tilts the body flat), rolled onto one side, the free
 * arm reaching forward along the ground and the other clutching the torso. `crawl` (0..1) is how
 * much the body is moving; `time` (s) drives the slow crawl cycle.
 */
export function applyDownedPose(
  u: EnemyUserData,
  body: THREE.Object3D,
  weight: number,
  time: number,
  crawl: number,
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0) {
    body.rotation.y = 0;
    return;
  }
  // Rotation order XYZ: the Y roll happens in the body's own frame, i.e. about the spine.
  body.rotation.y = DOWNED_ROLL * w;
  const phase = Math.sin(time * Math.PI * 2 * CRAWL_HZ) * THREE.MathUtils.clamp(crawl, 0, 1);
  u.hips.position.y = THREE.MathUtils.lerp(u.hips.position.y, 0, w);
  leanTorso(u, 0.12, 0, w);
  lerpTo(u.head, 'x', -0.45, w);
  lerpTo(u.head, 'y', 0, w);
  // Reaching arm pulls the body along; the other arm stays tucked against the chest.
  blendQuat(u.armL.quaternion, -2.55 + phase * 0.45, 0, 0.3 - phase * 0.1, w);
  blendQuat(u.elbowL.quaternion, -0.35 - Math.max(0, phase) * 0.9, 0, 0, w);
  blendQuat(u.armR.quaternion, -0.55, 0, -0.05, w);
  blendQuat(u.elbowR.quaternion, -2.0, 0, 0, w);
  // One knee draws up and pushes while crawling.
  blendLeg(u.legL, u.kneeL, u.footL, -0.35 + phase * 0.35, 0.7 - phase * 0.3, 0.3, w);
  blendLeg(u.legR, u.kneeR, u.footR, 0.08, 0.35, 0.4, w);
}

/**
 * Kneeling next to someone and pressing down with both hands (revive; also used for
 * plant / defuse). `time` (s) drives the rhythmic chest-compression pump.
 */
export function applyRevivePose(
  u: EnemyUserData,
  body: THREE.Object3D,
  weight: number,
  time: number,
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0) return;
  const pump = Math.max(0, Math.sin(time * Math.PI * 2 * PUMP_HZ));
  const hipsY = -0.5;
  // Undo any prone tilt left from the stance posing.
  body.rotation.x = THREE.MathUtils.lerp(body.rotation.x, 0, w);
  body.position.y = THREE.MathUtils.lerp(body.position.y, 0, w);
  u.hips.position.y = THREE.MathUtils.lerp(u.hips.position.y, hipsY, w);
  lerpTo(u.hips, 'y', 0, w);
  leanTorso(u, 0.6 + pump * 0.12, hipsY, w);
  lerpTo(u.head, 'x', 0.35, w);
  lerpTo(u.head, 'y', 0, w);
  // Lead leg planted (thigh level, shin down), trailing knee on the ground.
  blendLeg(u.legL, u.kneeL, u.footL, -1.45, 1.5, 0, w);
  blendLeg(u.legR, u.kneeR, u.footR, -0.1, 1.55, 0.6, w);
  // Both arms reach forward and down, elbows locking out on each compression.
  const elbow = -0.45 + pump * 0.35;
  blendQuat(u.armL.quaternion, -0.95 - pump * 0.1, 0, -0.2, w);
  blendQuat(u.armR.quaternion, -0.95 - pump * 0.1, 0, 0.2, w);
  blendQuat(u.elbowL.quaternion, elbow, 0, 0, w);
  blendQuat(u.elbowR.quaternion, elbow, 0, 0, w);
}
