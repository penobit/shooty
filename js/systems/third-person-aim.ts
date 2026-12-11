import * as THREE from 'three';
import { camera } from '../core/scene.ts';
import { castImpactRay, getImpactTargets } from '../core/raycaster.ts';
import { player } from '../entities/player.ts';
import { getViewAngles } from './recoil.ts';

// Third-person aiming: the crosshair is where the camera ray lands, but the bullet
// leaves from the character's eye so it can never start behind the player or pass
// through cover the character cannot see over.

export const TPP_AIM_RANGE = 100;

/** Returns the nearest hit point along a ray, or null. */
export type RayCaster = (
  origin: THREE.Vector3,
  direction: THREE.Vector3,
  far: number,
) => THREE.Vector3 | null;

export interface ThirdPersonShot {
  /** Where the real shot starts (the player's eye). */
  origin: THREE.Vector3;
  /** Unit direction from the eye toward the aim point (before spread). */
  direction: THREE.Vector3;
  /** What the crosshair is on (camera ray hit, or a far point along the view). */
  aimPoint: THREE.Vector3;
  /** True when the camera ray hit something. */
  aimHit: boolean;
}

const rayStart = new THREE.Vector3();

export function createThirdPersonShot(): ThirdPersonShot {
  return {
    origin: new THREE.Vector3(),
    direction: new THREE.Vector3(0, 0, -1),
    aimPoint: new THREE.Vector3(),
    aimHit: false,
  };
}

/**
 * Pure aim solver. The camera ray starts at the plane through the player's eye (so
 * geometry between the camera and the player is ignored), and the shot is re-aimed
 * from the eye at whatever that ray hit.
 */
export function computeThirdPersonShot(
  cameraPos: THREE.Vector3,
  viewDir: THREE.Vector3,
  eye: THREE.Vector3,
  cast: RayCaster,
  range: number = TPP_AIM_RANGE,
  out: ThirdPersonShot = createThirdPersonShot(),
): ThirdPersonShot {
  const along = Math.max(
    0,
    (eye.x - cameraPos.x) * viewDir.x +
      (eye.y - cameraPos.y) * viewDir.y +
      (eye.z - cameraPos.z) * viewDir.z,
  );
  rayStart.copy(cameraPos).addScaledVector(viewDir, along);
  const hit = cast(rayStart, viewDir, Math.max(0.01, range - along));
  out.aimHit = hit !== null;
  if (hit) out.aimPoint.copy(hit);
  else out.aimPoint.copy(rayStart).addScaledVector(viewDir, range - along);
  out.origin.copy(eye);
  out.direction.copy(out.aimPoint).sub(eye);
  if (out.direction.lengthSq() < 1e-6) out.direction.copy(viewDir);
  out.direction.normalize();
  return out;
}

const spreadQuat = new THREE.Quaternion();
const FORWARD = new THREE.Vector3(0, 0, -1);

/** Offsets `direction` (unit, mutated) by a random spread cone of the given size. */
export function applyShotSpread(
  direction: THREE.Vector3,
  spread: number,
  random: () => number = Math.random,
): THREE.Vector3 {
  if (spread === 0) return direction;
  spreadQuat.setFromUnitVectors(FORWARD, direction);
  direction
    .set((random() - 0.5) * spread, (random() - 0.5) * spread, -1)
    .applyQuaternion(spreadQuat)
    .normalize();
  return direction;
}

const eyeScratch = new THREE.Vector3();
const viewScratch = new THREE.Vector3();
const euler = new THREE.Euler(0, 0, 0, 'YXZ');
const sharedShot = createThirdPersonShot();

/** Camera ray against the world only (no actors), used by the avatar and HUD. */
const worldCast: RayCaster = (origin, direction, far) => {
  const hit = castImpactRay(origin, direction, getImpactTargets([]), far);
  return hit ? hit.point : null;
};

/** Recoiled view direction the camera shows. */
export function getViewDirection(out: THREE.Vector3): THREE.Vector3 {
  const view = getViewAngles(player.pitch, player.yaw);
  euler.set(view.pitch, view.yaw, 0);
  return out.set(0, 0, -1).applyEuler(euler);
}

/** Solves the TPP shot using live game state. Pass actor targets to include them. */
export function solveLiveThirdPersonShot(
  targets: THREE.Object3D[] | null = null,
  out: ThirdPersonShot = sharedShot,
): ThirdPersonShot {
  const cast: RayCaster = targets
    ? (origin, direction, far) => {
        const hit = castImpactRay(origin, direction, targets, far);
        return hit ? hit.point : null;
      }
    : worldCast;
  return computeThirdPersonShot(
    camera.position,
    getViewDirection(viewScratch),
    eyeScratch.copy(player.pos),
    cast,
    TPP_AIM_RANGE,
    out,
  );
}

const AIM_THROTTLE = 1 / 30;
let aimAlong = TPP_AIM_RANGE;
let aimTimer = 0;
const liveShot = createThirdPersonShot();

/**
 * Per-frame crosshair aim point for animation. The (relatively costly) world raycast is
 * throttled; between casts the point rides the current view ray at the last distance.
 */
export function updateLiveAimPoint(dt: number, out: THREE.Vector3): THREE.Vector3 {
  aimTimer -= dt;
  getViewDirection(viewScratch);
  if (aimTimer <= 0) {
    aimTimer = AIM_THROTTLE;
    solveLiveThirdPersonShot(null, liveShot);
    aimAlong = Math.max(0.5, liveShot.aimPoint.distanceTo(camera.position));
  }
  return out.copy(camera.position).addScaledVector(viewScratch, aimAlong);
}
