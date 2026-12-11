import * as THREE from 'three';
import { onViewModeChange } from './view-mode.ts';

// Camera rig for third person. The camera sits on a boom behind the player's eye,
// offset toward a shoulder (the weapon hand's by default, swappable). Aiming down sights
// shortens the boom so the view tucks in close behind that shoulder.
//
// Only the camera *position* is smoothed. The rotation is always exactly the yaw/pitch that
// the caller passes in (which already contains recoil), so aiming never lags.

const HIP_DISTANCE = 3.2;
const ADS_DISTANCE = 1.15;
const HIP_SHOULDER = 0.62;
const ADS_SHOULDER = 0.4;
const PIVOT_LIFT = 0.12;
const MIN_DISTANCE = 0.45;
const WALL_MARGIN = 0.16;
const CAST_RADIUS = 0.2;

const SCOPED_DISTANCE_MUL = 0.8;
const SCOPED_SHOULDER_MUL = 0.8;
const SPRINT_DISTANCE_MUL = 0.1;
const PRONE_DISTANCE_MUL = 0.78;

const PIVOT_OMEGA = 20; // vertical follow spring (critically damped)
const ADS_OMEGA = 14;
const SHOULDER_RATE = 18; // ~0.2s swap
const CLEAR_RATE = 12; // ~0.25s to ease back out after an obstruction
const STATE_RATE = 8; // stance / sprint / slide blending
const BOB_RATE = 6;
const TELEPORT_DISTANCE = 4;

const FOV_RATE = 9;
const SPRINT_FOV_TPP = 5;
const SLIDE_FOV_TPP = 6;
const KICK_FOV_FPP = 3;

export type ThirdPersonStance = 'standing' | 'crouching' | 'prone';

export interface ThirdPersonCameraParams {
  eye: THREE.Vector3;
  stanceHeight: number;
  yaw: number;
  pitch: number;
  adsT: number;
  handSide: 1 | -1;
  colliders: THREE.Object3D[];
  /** Frame time in seconds; all smoothing is frame-rate independent. */
  dt: number;
  stance?: ThirdPersonStance;
  sprinting?: boolean;
  sliding?: boolean;
  /** Horizontal speed in m/s, drives the subtle camera bob. */
  speed?: number;
  /** Upward view kick in radians (recoil); used as a position-only shake signal. */
  recoilKick?: number;
  /** Scoped weapons tuck the boom in further while aiming. */
  scoped?: boolean;
}

interface Spring {
  x: number;
  v: number;
}

const ray = new THREE.Raycaster();
const pivot = new THREE.Vector3();
const desired = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3();
const boom = new THREE.Vector3();
const castDir = new THREE.Vector3();

const pivotY: Spring = { x: 0, v: 0 };
const adsSpring: Spring = { x: 0, v: 0 };
let initialized = false;
let shoulderSign: 1 | -1 = 1;
let sideValue = 1;
let clearFraction = 1;
let closeness = 0;
let stanceBlend = 0; // 0 standing, 1 crouch
let proneBlend = 0;
let slideBlend = 0;
let sprintBlend = 0;
let bobAmp = 0;
let bobPhase = 0;
let shakeTime = 0;
let fovKick = 0;

function smoothstep(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

/** Exponential approach, exact for any dt. */
function approach(current: number, target: number, rate: number, dt: number): number {
  return target + (current - target) * Math.exp(-rate * dt);
}

/** Exact critically-damped spring step (identical result for one big or many small steps). */
function springStep(s: Spring, target: number, omega: number, dt: number): void {
  const d = s.x - target;
  const e = Math.exp(-omega * dt);
  const k = s.v + omega * d;
  s.x = target + (d + k * dt) * e;
  s.v = (s.v - omega * k * dt) * e;
}

export function thirdPersonCameraDistance(adsT: number): number {
  return THREE.MathUtils.lerp(HIP_DISTANCE, ADS_DISTANCE, smoothstep(adsT));
}

export function thirdPersonShoulderOffset(adsT: number, handSide: 1 | -1): number {
  return THREE.MathUtils.lerp(HIP_SHOULDER, ADS_SHOULDER, smoothstep(adsT)) * handSide;
}

/** Flips the camera to the other shoulder (smoothly). Returns the new swap state. */
export function toggleThirdPersonShoulder(): boolean {
  shoulderSign = shoulderSign === 1 ? -1 : 1;
  return shoulderSign === -1;
}

export function resetThirdPersonShoulder(): void {
  shoulderSign = 1;
  sideValue = 1;
}

export function isThirdPersonShoulderSwapped(): boolean {
  return shoulderSign === -1;
}

/** 0..1: how much the camera has been forced into the player (1 = practically inside). */
export function getThirdPersonCameraCloseness(): number {
  return closeness;
}

/** Snaps all smoothing state (view toggle, respawn, teleport). */
export function resetThirdPersonCamera(): void {
  initialized = false;
  clearFraction = 1;
  closeness = 0;
  bobAmp = 0;
  bobPhase = 0;
  fovKick = 0;
  pivotY.v = 0;
  adsSpring.v = 0;
}

onViewModeChange(() => resetThirdPersonCamera());

/** Third-person ADS FOV. Scoped weapons zoom further, halfway toward their scope FOV. */
export function thirdPersonFov(
  hipFov: number,
  adsFov: number,
  scopeFov: number | undefined,
  scoped: boolean,
  adsT: number,
): number {
  const target =
    scoped && scopeFov !== undefined ? THREE.MathUtils.lerp(adsFov, scopeFov, 0.5) : adsFov;
  return THREE.MathUtils.lerp(hipFov, target, adsT);
}

/** Smoothed sprint/slide FOV kick in degrees (larger in third person than first). */
export function updateFovKick(
  dt: number,
  sprinting: boolean,
  sliding: boolean,
  thirdPerson: boolean,
): number {
  let target = 0;
  if (thirdPerson) target = sliding ? SLIDE_FOV_TPP : sprinting ? SPRINT_FOV_TPP : 0;
  else target = sliding || sprinting ? KICK_FOV_FPP : 0;
  fovKick = approach(fovKick, target, FOV_RATE, dt);
  if (Math.abs(fovKick - target) < 0.005) fovKick = target;
  return fovKick;
}

function castFraction(colliders: THREE.Object3D[], length: number, rx: number, ry: number): number {
  // Aim from the pivot at a point offset from the desired camera spot; the hit fraction
  // along that ray maps directly to a fraction of the boom.
  castDir.copy(boom).multiplyScalar(length).addScaledVector(right, rx).addScaledVector(up, ry);
  const castLength = castDir.length();
  if (castLength < 1e-4) return 1;
  castDir.multiplyScalar(1 / castLength);
  ray.set(pivot, castDir);
  ray.far = castLength;
  const hit = ray.intersectObjects(colliders, false)[0];
  if (!hit || hit.distance >= castLength) return 1;
  return hit.distance / castLength;
}

export function positionThirdPersonCamera(
  camera: THREE.PerspectiveCamera,
  params: ThirdPersonCameraParams,
): void {
  const { eye, stanceHeight, yaw, pitch, adsT, handSide, colliders } = params;
  const dt = Math.max(0, Math.min(params.dt, 0.25));
  const stance = params.stance ?? 'standing';
  const sprinting = params.sprinting ?? false;
  const sliding = params.sliding ?? false;
  const speed = params.speed ?? 0;
  const kick = Math.max(0, params.recoilKick ?? 0);
  const scoped = params.scoped ?? false;

  const cosPitch = Math.cos(pitch);
  forward.set(-Math.sin(yaw) * cosPitch, Math.sin(pitch), -Math.cos(yaw) * cosPitch);
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));
  up.crossVectors(right, forward);

  // Snap on first use / after a reset / after a teleport.
  const snap = !initialized || Math.abs(pivotY.x - eye.y) > TELEPORT_DISTANCE;
  if (snap) {
    initialized = true;
    pivotY.x = eye.y;
    pivotY.v = 0;
    adsSpring.x = adsT;
    adsSpring.v = 0;
    sideValue = handSide * shoulderSign;
    clearFraction = 1;
    stanceBlend = stance === 'crouching' ? 1 : 0;
    proneBlend = stance === 'prone' ? 1 : 0;
    slideBlend = sliding ? 1 : 0;
    sprintBlend = sprinting ? 1 : 0;
  }

  // Blend states.
  stanceBlend = approach(stanceBlend, stance === 'crouching' ? 1 : 0, STATE_RATE, dt);
  proneBlend = approach(proneBlend, stance === 'prone' ? 1 : 0, STATE_RATE, dt);
  slideBlend = approach(slideBlend, sliding ? 1 : 0, STATE_RATE, dt);
  sprintBlend = approach(sprintBlend, sprinting && !sliding ? 1 : 0, STATE_RATE, dt);
  sideValue = approach(sideValue, handSide * shoulderSign, SHOULDER_RATE, dt);
  if (Math.abs(sideValue - handSide * shoulderSign) < 1e-3) sideValue = handSide * shoulderSign;

  // ADS: critically damped (no overshoot), clamped for safety.
  springStep(adsSpring, THREE.MathUtils.clamp(adsT, 0, 1), ADS_OMEGA, dt);
  adsSpring.x = THREE.MathUtils.clamp(adsSpring.x, 0, 1);
  const ads = adsSpring.x;
  const scopedT = scoped ? smoothstep(ads) : 0;

  // Pivot: vertical follows through a spring, horizontal is locked to the player.
  const lowering = -0.06 * stanceBlend - 0.12 * proneBlend - 0.2 * slideBlend;
  springStep(pivotY, eye.y, PIVOT_OMEGA, dt);
  pivot.set(eye.x, pivotY.x + PIVOT_LIFT + lowering, eye.z);

  let distance = thirdPersonCameraDistance(ads);
  distance *= 1 + SPRINT_DISTANCE_MUL * sprintBlend * (1 - smoothstep(ads));
  distance *= THREE.MathUtils.lerp(1, PRONE_DISTANCE_MUL, proneBlend);
  distance *= THREE.MathUtils.lerp(1, SCOPED_DISTANCE_MUL, scopedT);
  const shoulderMag =
    thirdPersonShoulderOffset(ads, 1) * THREE.MathUtils.lerp(1, SCOPED_SHOULDER_MUL, scopedT);
  const shoulder = shoulderMag * sideValue;

  desired.copy(pivot).addScaledVector(forward, -distance).addScaledVector(right, shoulder);
  boom.subVectors(desired, pivot);
  const boomLength = boom.length();

  // Sphere-cast style wall check: centre ray plus four offset rays; obstruction pulls the
  // camera in instantly, clearing eases it back out.
  let fraction = 1;
  if (boomLength > 1e-4) {
    boom.multiplyScalar(1 / boomLength);
    if (colliders.length > 0) {
      fraction = Math.min(
        castFraction(colliders, boomLength, 0, 0),
        castFraction(colliders, boomLength, CAST_RADIUS, 0),
        castFraction(colliders, boomLength, -CAST_RADIUS, 0),
        castFraction(colliders, boomLength, 0, CAST_RADIUS),
        castFraction(colliders, boomLength, 0, -CAST_RADIUS),
      );
      const allowed = Math.max(
        Math.min(MIN_DISTANCE, boomLength),
        fraction * boomLength - WALL_MARGIN,
      );
      fraction = Math.min(1, allowed / boomLength);
    }
  }
  if (fraction < clearFraction || snap) clearFraction = fraction;
  else clearFraction = approach(clearFraction, fraction, CLEAR_RATE, dt);
  const finalLength = boomLength * clearFraction;
  desired.copy(pivot).addScaledVector(boom, finalLength);

  closeness = 1 - smoothstep((finalLength - MIN_DISTANCE) / 0.5);

  // Subtle movement bob (far smaller than first person).
  bobAmp = approach(bobAmp, Math.min(1, speed / 6), BOB_RATE, dt);
  bobPhase += speed * dt * 1.6;
  const bobY = Math.sin(bobPhase * 2) * 0.012 * bobAmp;
  const bobX = Math.sin(bobPhase) * 0.007 * bobAmp;
  desired.addScaledVector(up, bobY).addScaledVector(right, bobX);

  // Recoil shake: position only.
  shakeTime += dt;
  if (kick > 0) {
    const mag = Math.min(kick * 1.5, 0.12);
    desired.addScaledVector(forward, -mag);
    desired.addScaledVector(up, mag * 0.25);
    desired.addScaledVector(right, Math.sin(shakeTime * 70) * mag * 0.2);
  }

  // Never dip the camera below the player's feet (looking up on stairs / while prone).
  desired.y = Math.max(desired.y, eye.y - stanceHeight + 0.35);

  camera.position.copy(desired);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}
