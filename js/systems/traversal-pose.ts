import * as THREE from 'three';
import type { EnemyUserData } from './enemy-ai.ts';
import type { TraversalKind } from './traversal.ts';
import type { LedgeTarget } from './traversal-path.ts';

// Full-body vault / climb / window poses on the shared character rig. Used by
// the local third-person avatar and by remote multiplayer avatars.
//
// Conventions follow the rest of the rig: leg/knee/foot x-rotation negative swings
// the limb forward (+Z is the model's front), arms are quaternion-driven shoulder
// pivots (x negative = forward/up, -PI = straight overhead), and torso pitch is
// positive when leaning forward.

/** Waist height in the torso frame; the torso leans about this point. */
const WAIST_Y = 0.92;

interface Pose {
  hipsY: number;
  /** Pelvis roll / twist (radians). */
  hipsRz: number;
  hipsRy: number;
  /** Torso pitch (forward positive), roll and vertical offset. */
  lean: number;
  upperRz: number;
  upperY: number;
  headX: number;
  /** Whole-body roll about the waist and the travel axis (negative = head towards +X, the free-hand side). */
  roll: number;
  // Legs: hip, knee, foot x-rotation and hip abduction (outward positive).
  lLh: number;
  lLk: number;
  lLf: number;
  lLz: number;
  lRh: number;
  lRk: number;
  lRf: number;
  lRz: number;
  // Arms: shoulder x, shoulder abduction (outward positive), elbow x.
  aLx: number;
  aLz: number;
  eLx: number;
  aRx: number;
  aRz: number;
  eRx: number;
}

const NEUTRAL: Pose = {
  hipsY: 0,
  hipsRz: 0,
  hipsRy: 0,
  lean: 0,
  upperRz: 0,
  upperY: 0,
  headX: 0,
  roll: 0,
  lLh: 0,
  lLk: 0.1,
  lLf: 0,
  lLz: 0,
  lRh: 0,
  lRk: 0.1,
  lRf: 0,
  lRz: 0,
  aLx: -0.3,
  aLz: 0.15,
  eLx: -0.4,
  aRx: -0.3,
  aRz: 0.15,
  eRx: -0.4,
};

const POSE_KEYS = Object.keys(NEUTRAL) as (keyof Pose)[];

interface Keyframe {
  t: number;
  pose: Pose;
}

function key(t: number, p: Partial<Pose>): Keyframe {
  return { t, pose: { ...NEUTRAL, ...p } };
}

// Vault: a one-handed side vault. Only the free hand (the left; the weapon stays in the
// right) plants on the top. The body rolls onto its side about the waist, held out
// horizontally above the obstacle on that single straight arm, while both legs swing
// over together; then it rolls back upright for a bent-knee landing.
const VAULT_KEYS: readonly Keyframe[] = [
  key(0, {
    lean: 0.2,
    headX: -0.1,
    lLh: -0.6,
    lLk: 0.8,
    lRh: 0.3,
    lRk: 0.4,
    aLx: -1.0,
    aRx: -0.5,
    eLx: -0.3,
    eRx: -0.4,
  }),
  key(0.2, {
    hipsY: -0.25,
    roll: -0.55,
    lean: 0.25,
    headX: -0.15,
    lLh: -0.5,
    lLk: 0.6,
    lRh: -0.3,
    lRk: 0.7,
    aLx: -0.3,
    aLz: 0.55,
    eLx: -0.05,
    aRx: -0.4,
    aRz: 0.2,
    eRx: -0.4,
  }),
  key(0.45, {
    hipsY: -0.5,
    roll: -1.15,
    lean: 0.15,
    headX: -0.2,
    lLh: -0.15,
    lLk: 0.2,
    lLz: 0.1,
    lRh: -0.5,
    lRk: 1.0,
    lRf: -0.2,
    lRz: 0.1,
    aLx: -0.15,
    aLz: 1.15,
    eLx: -0.02,
    aRx: -0.5,
    aRz: 0.5,
    eRx: -0.3,
  }),
  key(0.7, {
    hipsY: -0.3,
    roll: -0.6,
    lean: 0.2,
    headX: -0.1,
    lLh: -0.5,
    lLk: 0.5,
    lRh: -0.3,
    lRk: 0.8,
    aLx: -0.3,
    aLz: 0.6,
    eLx: -0.1,
    aRx: -0.4,
    aRz: 0.2,
    eRx: -0.4,
  }),
  key(0.88, {
    hipsY: -0.14,
    roll: -0.15,
    lean: 0.3,
    lLh: -0.55,
    lLk: 0.9,
    lRh: -0.2,
    lRk: 0.8,
    aLx: -0.5,
    aLz: 0.15,
    aRx: -0.4,
  }),
  key(1, { lean: 0.08, lLh: -0.1, lLk: 0.2, lRh: 0.1, lRk: 0.2, aLx: -0.4, aRx: -0.4 }),
];

// Window: crouched dive through the opening. Hands brace on the sill, the hips rise
// and the lead leg threads through first, the trail leg follows, head kept low under
// the lintel, then a ducked step down on the far side.
const WINDOW_KEYS: readonly Keyframe[] = [
  key(0, { lean: 0.15, lLh: -0.4, lLk: 0.6, lRh: 0.2, lRk: 0.4, aLx: -0.8, aRx: -0.6 }),
  key(0.2, {
    hipsY: -0.22,
    lean: 0.55,
    headX: -0.05,
    lLh: -1.1,
    lLk: 1.4,
    lLf: -0.4,
    lLz: 0.1,
    lRh: -0.4,
    lRk: 1.7,
    aLx: -1.35,
    aRx: -1.3,
    eLx: -0.35,
    eRx: -0.3,
  }),
  key(0.46, {
    hipsY: -0.3,
    lean: 0.75,
    upperRz: 0.2,
    headX: 0.15,
    lLh: -1.3,
    lLk: 0.9,
    lLf: -0.3,
    lLz: 0.15,
    lRh: -1.3,
    lRk: 1.9,
    lRf: -0.6,
    lRz: 0.2,
    aLx: -1.4,
    aRx: -1.4,
    eLx: -0.25,
    eRx: -0.25,
  }),
  key(0.72, {
    hipsY: -0.24,
    lean: 0.5,
    headX: 0.1,
    lLh: -0.5,
    lLk: 0.6,
    lRh: -1.0,
    lRk: 1.3,
    lRf: -0.3,
    aLx: -0.8,
    aRx: -0.6,
  }),
  key(0.88, { hipsY: -0.16, lean: 0.35, lLh: -0.45, lLk: 0.9, lRh: -0.2, lRk: 0.7 }),
  key(1, { hipsY: -0.02, lean: 0.1, lLh: -0.1, lLk: 0.2, lRh: 0.1, lRk: 0.2 }),
];

// Climb / mantle, matching the body path in sampleTraversalFeet:
//  0-0.12  jump and reach for the ledge
//  0.12-0.3 hang with straight arms, head tilted up, legs dangling
//  0.3-0.55 pull: elbows bend, alternating knees scramble up the wall
//  0.55-0.75 chest over the ledge, hands press down by the hips, knee on top
//  0.75-1   step up and stand
const CLIMB_KEYS: readonly Keyframe[] = [
  key(0, { lean: 0.1, lLh: -0.2, lLk: 0.5, lRh: 0.1, lRk: 0.5, aLx: -0.6, aRx: -0.6 }),
  key(0.12, {
    lean: -0.05,
    headX: -0.25,
    lLh: -0.5,
    lLk: 1.1,
    lRh: 0.2,
    lRk: 0.9,
    aLx: -2.7,
    aLz: 0.18,
    eLx: -0.1,
    aRx: -2.6,
    aRz: 0.2,
    eRx: -0.1,
  }),
  key(0.28, {
    hipsY: 0.02,
    lean: -0.08,
    headX: -0.35,
    lLh: -0.1,
    lLk: 0.5,
    lLz: 0.06,
    lRh: 0.15,
    lRk: 0.7,
    lRz: 0.06,
    aLx: -3.0,
    aLz: 0.15,
    eLx: -0.03,
    aRx: -3.0,
    aRz: 0.15,
    eRx: -0.03,
  }),
  key(0.42, {
    hipsY: 0.04,
    lean: 0.05,
    headX: -0.3,
    lLh: -1.2,
    lLk: 1.6,
    lLf: -0.3,
    lLz: 0.12,
    lRh: 0.2,
    lRk: 0.5,
    aLx: -2.6,
    aLz: 0.2,
    eLx: -1.0,
    aRx: -2.6,
    aRz: 0.2,
    eRx: -1.0,
  }),
  key(0.56, {
    hipsY: 0.02,
    lean: 0.35,
    headX: -0.05,
    lLh: -0.4,
    lLk: 0.9,
    lRh: -1.3,
    lRk: 1.7,
    lRf: -0.3,
    lRz: 0.1,
    aLx: -1.7,
    aLz: 0.22,
    eLx: -1.9,
    aRx: -1.7,
    aRz: 0.22,
    eRx: -1.9,
  }),
  key(0.74, {
    hipsY: -0.04,
    lean: 0.65,
    upperY: 0.02,
    headX: 0.1,
    lLh: 0.2,
    lLk: 0.4,
    lRh: -1.35,
    lRk: 1.5,
    lRf: -0.4,
    aLx: -0.5,
    aLz: 0.2,
    eLx: -0.35,
    aRx: -0.5,
    aRz: 0.2,
    eRx: -0.35,
  }),
  key(0.88, {
    hipsY: -0.08,
    lean: 0.45,
    headX: 0.1,
    lLh: -0.5,
    lLk: 0.9,
    lRh: -0.3,
    lRk: 0.6,
    aLx: -0.35,
    aLz: 0.25,
    eLx: -0.25,
    aRx: -0.35,
    aRz: 0.25,
    eRx: -0.25,
  }),
  key(1, { lLk: 0.1, lRk: 0.1 }),
];

const KEYS: Record<TraversalKind, readonly Keyframe[]> = {
  vault: VAULT_KEYS,
  window: WINDOW_KEYS,
  climb: CLIMB_KEYS,
};

const scratch: Pose = { ...NEUTRAL };

/**
 * Sample the keyframes of `kind` at progress `t`. Uses cubic Hermite interpolation
 * with Catmull-Rom tangents so joints keep moving through each key instead of
 * stopping at it (which reads as robotic).
 */
export function sampleTraversalPose(kind: TraversalKind, t: number): Readonly<Pose> {
  const keys = KEYS[kind];
  const q = THREE.MathUtils.clamp(Number.isFinite(t) ? t : 0, 0, 1);
  let i = 1;
  while (i < keys.length - 1 && q > keys[i]!.t) i++;
  const a = keys[i - 1]!;
  const b = keys[i]!;
  const prev = keys[i - 2];
  const next = keys[i + 1];
  const h = Math.max(1e-5, b.t - a.t);
  const s = THREE.MathUtils.clamp((q - a.t) / h, 0, 1);
  const s2 = s * s;
  const s3 = s2 * s;
  const h00 = 2 * s3 - 3 * s2 + 1;
  const h10 = s3 - 2 * s2 + s;
  const h01 = -2 * s3 + 3 * s2;
  const h11 = s3 - s2;
  for (const name of POSE_KEYS) {
    const pa = a.pose[name];
    const pb = b.pose[name];
    const ma = prev ? ((pb - prev.pose[name]) / Math.max(1e-5, b.t - prev.t)) * h : 0;
    const mb = next ? ((next.pose[name] - pa) / Math.max(1e-5, next.t - a.t)) * h : 0;
    scratch[name] = h00 * pa + h10 * ma + h01 * pb + h11 * mb;
  }
  return scratch;
}

const GUN_SLUNG = new THREE.Vector3(-0.3, 0.95, 0.05);
const eulerTmp = new THREE.Euler();
const quatTmp = new THREE.Quaternion();

function blendQuat(target: THREE.Quaternion, x: number, y: number, z: number, w: number): void {
  quatTmp.setFromEuler(eulerTmp.set(x, y, z, 'XYZ'));
  target.slerp(quatTmp, w);
}

function blendLeg(
  hip: THREE.Object3D,
  knee: THREE.Object3D,
  foot: THREE.Object3D,
  h: number,
  k: number,
  f: number,
  z: number,
  w: number,
): void {
  hip.rotation.x = THREE.MathUtils.lerp(hip.rotation.x, h, w);
  hip.rotation.z = THREE.MathUtils.lerp(hip.rotation.z, z, w);
  knee.rotation.x = THREE.MathUtils.lerp(knee.rotation.x, k, w);
  foot.rotation.x = THREE.MathUtils.lerp(foot.rotation.x, f, w);
}

const ARM_UPPER = 0.3;
const ARM_FORE = 0.3;
const SHOULDER_X = 0.245;
const SHOULDER_Y = 1.44;
const HAND_SPREAD = 0.2;
/** Wrist rests slightly above the ledge top so the palm sits on it. */
const HAND_LIFT = 0.04;
/** How far past the grip point the hands rest on the top surface. */
const HAND_DEPTH = 0.08;

const ikTarget = new THREE.Vector3();
const ikD = new THREE.Vector3();
const ikPole = new THREE.Vector3();
const ikU1 = new THREE.Vector3();
const ikX = new THREE.Vector3();
const ikY = new THREE.Vector3();
const ikZ = new THREE.Vector3();
const ikM = new THREE.Matrix4();
const ikQ = new THREE.Quaternion();

/** Fraction of the climb during which the hands stay planted on the ledge. */
function gripWeight(t: number): number {
  const on = smoothStep(0.04, 0.14, t);
  const off = 1 - smoothStep(0.62, 0.8, t);
  return on * off;
}

function smoothStep(a: number, b: number, v: number): number {
  const c = THREE.MathUtils.clamp((v - a) / (b - a), 0, 1);
  return c * c * (3 - 2 * c);
}

/**
 * Two-bone IK that puts one wrist on the ledge. The target is given in the rig's
 * root frame (x sideways, y up, z forward) and converted to the torso frame, so the
 * hand stays on the real edge whatever the lean and body height.
 */
function gripLedge(
  u: EnemyUserData,
  side: 1 | -1,
  ledge: LedgeTarget,
  weight: number,
  roll = 0,
): void {
  const arm = side === 1 ? u.armL : u.armR;
  const elbow = side === 1 ? u.elbowL : u.elbowR;
  u.upper.updateMatrix();
  if (roll === 0) {
    ikTarget.set(side * HAND_SPREAD, ledge.up + HAND_LIFT, ledge.fwd + HAND_DEPTH);
  } else {
    // Rolled vault: plant the hand straight below where the rolled shoulder ends up.
    const cy = WAIST_Y + u.hips.position.y;
    const cr = Math.cos(roll);
    const sr = Math.sin(roll);
    const dy = SHOULDER_Y - cy;
    const sx = cr * side * SHOULDER_X - sr * dy;
    ikTarget.set(sx, ledge.up + HAND_LIFT, ledge.fwd + HAND_DEPTH);
    // Undo the roll about the waist: the arm lives in the (still unrolled) torso frame.
    const ty = ikTarget.y - cy;
    ikTarget.set(cr * ikTarget.x + sr * ty, cy - sr * ikTarget.x + cr * ty, ikTarget.z);
  }
  ikTarget.applyMatrix4(ikM.copy(u.upper.matrix).invert());
  ikD.set(ikTarget.x - side * SHOULDER_X, ikTarget.y - SHOULDER_Y, ikTarget.z);
  const reach = ARM_UPPER + ARM_FORE;
  const dist = THREE.MathUtils.clamp(ikD.length(), 0.08, reach - 1e-3);
  ikD.normalize();

  const cosAlpha = (ARM_UPPER ** 2 + dist ** 2 - ARM_FORE ** 2) / (2 * ARM_UPPER * dist);
  const alpha = Math.acos(THREE.MathUtils.clamp(cosAlpha, -1, 1));
  const cosGamma = (ARM_UPPER ** 2 + ARM_FORE ** 2 - dist ** 2) / (2 * ARM_UPPER * ARM_FORE);
  const flex = Math.PI - Math.acos(THREE.MathUtils.clamp(cosGamma, -1, 1));

  // Elbow points down, out and back (like a pull-up), perpendicular to the reach line.
  ikPole.set(side * 0.5, -1, -0.6);
  ikPole.addScaledVector(ikD, -ikPole.dot(ikD)).normalize();
  ikU1.copy(ikD).multiplyScalar(Math.cos(alpha)).addScaledVector(ikPole, Math.sin(alpha));
  // Arm frame: local -Y along the upper arm, local +Z towards the side the forearm folds.
  ikY.copy(ikU1).negate();
  ikZ.copy(ikPole).negate();
  ikZ.addScaledVector(ikU1, -ikZ.dot(ikU1)).normalize();
  ikX.crossVectors(ikY, ikZ);
  ikM.makeBasis(ikX, ikY, ikZ);
  ikQ.setFromRotationMatrix(ikM);
  arm.quaternion.slerp(ikQ, weight);
  quatTmp.setFromEuler(eulerTmp.set(-flex, 0, 0, 'XYZ'));
  elbow.quaternion.slerp(quatTmp, weight);
}

/**
 * Blend the traversal pose for `kind` at progress `t` (0..1) into the rig.
 * Call AFTER all other locomotion/stance posing for the frame. `weight` (0..1)
 * fades the pose in/out so entering and leaving a move does not pop.
 * The rig root (group) is positioned at the feet by the caller.
 */
export function applyTraversalPose(
  u: EnemyUserData,
  kind: TraversalKind,
  t: number,
  weight: number,
  ledge?: LedgeTarget,
): void {
  const w = THREE.MathUtils.clamp(weight, 0, 1);
  if (w <= 0) {
    clearRoll(u);
    return;
  }
  const p = sampleTraversalPose(kind, t);

  u.hips.position.y = THREE.MathUtils.lerp(u.hips.position.y, p.hipsY, w);
  u.hips.rotation.z = THREE.MathUtils.lerp(u.hips.rotation.z, p.hipsRz, w);
  u.hips.rotation.y = THREE.MathUtils.lerp(u.hips.rotation.y, p.hipsRy, w);

  // Lean the torso about the waist so it stays attached to the pelvis.
  const c = Math.cos(p.lean);
  const s = Math.sin(p.lean);
  u.upper.rotation.x = THREE.MathUtils.lerp(u.upper.rotation.x, p.lean, w);
  u.upper.rotation.y = THREE.MathUtils.lerp(u.upper.rotation.y, 0, w);
  u.upper.rotation.z = THREE.MathUtils.lerp(u.upper.rotation.z, p.upperRz * 0.3, w);
  u.upper.position.y = THREE.MathUtils.lerp(
    u.upper.position.y,
    p.hipsY + p.upperY + WAIST_Y * (1 - c),
    w,
  );
  u.upper.position.z = THREE.MathUtils.lerp(u.upper.position.z, -WAIST_Y * s, w);
  u.head.rotation.x = THREE.MathUtils.lerp(u.head.rotation.x, p.headX, w);
  u.head.rotation.y = THREE.MathUtils.lerp(u.head.rotation.y, 0, w);

  blendLeg(u.legL, u.kneeL, u.footL, p.lLh, p.lLk, p.lLf, p.lLz, w);
  blendLeg(u.legR, u.kneeR, u.footR, p.lRh, p.lRk, p.lRf, -p.lRz, w);

  blendQuat(u.armL.quaternion, p.aLx, 0, p.aLz, w);
  blendQuat(u.armR.quaternion, p.aRx, 0, -p.aRz, w);
  blendQuat(u.elbowL.quaternion, p.eLx, 0, 0, w);
  blendQuat(u.elbowR.quaternion, p.eRx, 0, 0, w);
  // The weapon stays in the right hand's side but is slung down and out of the way.
  u.gun.position.lerp(GUN_SLUNG, w);
  blendQuat(u.gun.quaternion, 1.35, 0, 0, w);
  if (kind === 'climb' && ledge) {
    const g = gripWeight(THREE.MathUtils.clamp(t, 0, 1)) * w;
    if (g > 0) {
      gripLedge(u, 1, ledge, g);
      gripLedge(u, -1, ledge, g);
    }
  }
  if (kind === 'vault' && ledge) {
    const g = vaultGripWeight(THREE.MathUtils.clamp(t, 0, 1)) * w;
    if (g > 0) gripLedge(u, 1, ledge, g, p.roll);
  }
  quatTmp.identity();
  u.handL.quaternion.slerp(quatTmp, w);
  u.handR.quaternion.slerp(quatTmp, w);
  rollBody(u, p.roll * w);
}

/** Undo the vault roll on the rig root (it is only ever set by rollBody). */
function clearRoll(u: EnemyUserData): void {
  const root = u.hips.parent;
  if (root && (root.rotation.z !== 0 || root.position.x !== 0)) {
    root.rotation.z = 0;
    root.position.x = 0;
    u.head.rotation.z = 0;
  }
}

/** The free hand stays planted on the obstacle through the middle of the vault. */
function vaultGripWeight(t: number): number {
  return smoothStep(0.1, 0.22, t) * (1 - smoothStep(0.56, 0.74, t));
}

/**
 * Roll the whole rig onto its side about the waist, around the travel axis. Written
 * absolutely on the rig root every frame (nothing else drives its roll or sideways
 * offset), so the roll never accumulates across frames and pelvis, torso and legs stay
 * connected. The root's x scale mirrors the rig for left-handed weapons; flipping the
 * angle with it keeps the roll the same in the rig's own frame (towards the free hand).
 */
function rollBody(u: EnemyUserData, roll: number): void {
  const root = u.hips.parent;
  if (!root) return;
  const r = roll * Math.sign(root.scale.x || 1);
  const pivotY = (WAIST_Y + u.hips.position.y) * root.scale.y;
  root.rotation.z = r;
  root.position.x = Math.sin(r) * pivotY;
  root.position.y += (1 - Math.cos(r)) * pivotY;
  // Counter-roll the head a little so the character still looks where it is going.
  u.head.rotation.z = -roll * 0.6;
}
