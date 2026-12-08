import * as THREE from 'three';

// Camera rig for third person. The camera sits on a boom behind the player's eye,
// offset toward the shoulder of the hand holding the weapon. Aiming down sights
// shortens the boom so the view tucks in close behind that shoulder.

const HIP_DISTANCE = 3.2;
const ADS_DISTANCE = 1.15;
const HIP_SHOULDER = 0.62;
const ADS_SHOULDER = 0.4;
const PIVOT_LIFT = 0.12;
const MIN_DISTANCE = 0.45;
const WALL_MARGIN = 0.16;

export interface ThirdPersonCameraParams {
  eye: THREE.Vector3;
  stanceHeight: number;
  yaw: number;
  pitch: number;
  adsT: number;
  handSide: 1 | -1;
  colliders: THREE.Object3D[];
}

const ray = new THREE.Raycaster();
const pivot = new THREE.Vector3();
const desired = new THREE.Vector3();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const boom = new THREE.Vector3();

function smoothstep(t: number): number {
  const x = THREE.MathUtils.clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function thirdPersonCameraDistance(adsT: number): number {
  return THREE.MathUtils.lerp(HIP_DISTANCE, ADS_DISTANCE, smoothstep(adsT));
}

export function thirdPersonShoulderOffset(adsT: number, handSide: 1 | -1): number {
  return THREE.MathUtils.lerp(HIP_SHOULDER, ADS_SHOULDER, smoothstep(adsT)) * handSide;
}

export function positionThirdPersonCamera(
  camera: THREE.PerspectiveCamera,
  params: ThirdPersonCameraParams,
): void {
  const { eye, stanceHeight, yaw, pitch, adsT, handSide, colliders } = params;

  const cosPitch = Math.cos(pitch);
  forward.set(-Math.sin(yaw) * cosPitch, Math.sin(pitch), -Math.cos(yaw) * cosPitch);
  right.set(Math.cos(yaw), 0, -Math.sin(yaw));

  pivot.copy(eye);
  pivot.y += PIVOT_LIFT;

  const distance = thirdPersonCameraDistance(adsT);
  const shoulder = thirdPersonShoulderOffset(adsT, handSide);
  desired.copy(pivot).addScaledVector(forward, -distance).addScaledVector(right, shoulder);

  // Keep the boom out of walls: pull the camera in front of the first hit surface.
  boom.subVectors(desired, pivot);
  const boomLength = boom.length();
  if (boomLength > 1e-4 && colliders.length > 0) {
    boom.multiplyScalar(1 / boomLength);
    ray.set(pivot, boom);
    ray.far = boomLength;
    const hit = ray.intersectObjects(colliders, false)[0];
    if (hit && hit.distance < boomLength) {
      desired.copy(pivot).addScaledVector(boom, Math.max(MIN_DISTANCE, hit.distance - WALL_MARGIN));
    }
  }

  // Never dip the camera below the player's feet (looking up on stairs / while prone).
  desired.y = Math.max(desired.y, eye.y - stanceHeight + 0.35);

  camera.position.copy(desired);
  camera.rotation.set(pitch, yaw, 0, 'YXZ');
}
