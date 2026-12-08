import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  positionThirdPersonCamera,
  thirdPersonCameraDistance,
  thirdPersonShoulderOffset,
} from './third-person-camera.ts';

function makeCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(75);
  camera.position.set(0, 1.6, 0);
  return camera;
}

const eye = new THREE.Vector3(0, 1.6, 0);

describe('third-person camera', () => {
  it('sits behind and over the shoulder of the weapon hand', () => {
    const camera = makeCamera();
    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 0,
      handSide: 1,
      colliders: [],
    });

    expect(camera.position.z).toBeGreaterThan(eye.z + 2);
    expect(camera.position.x).toBeGreaterThan(0.5);
    expect(camera.position.y).toBeGreaterThan(eye.y);

    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 0,
      handSide: -1,
      colliders: [],
    });
    expect(camera.position.x).toBeLessThan(-0.5);
  });

  it('tucks closer to the shoulder while aiming down sights', () => {
    const camera = makeCamera();
    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 1,
      handSide: 1,
      colliders: [],
    });

    expect(thirdPersonCameraDistance(1)).toBeLessThan(thirdPersonCameraDistance(0));
    expect(Math.abs(thirdPersonShoulderOffset(1, 1))).toBeLessThan(
      Math.abs(thirdPersonShoulderOffset(0, 1)),
    );
    expect(camera.position.z).toBeLessThan(eye.z + 1.3);
    expect(camera.position.z).toBeGreaterThan(eye.z);
  });

  it('pulls the boom in front of a wall behind the player', () => {
    const wall = new THREE.Mesh(
      new THREE.PlaneGeometry(20, 20),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    );
    wall.position.set(0, 1.6, 1.2);
    wall.updateMatrixWorld(true);

    const camera = makeCamera();
    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 0,
      handSide: 1,
      colliders: [wall],
    });

    expect(camera.position.z).toBeLessThan(1.2);
  });
});
