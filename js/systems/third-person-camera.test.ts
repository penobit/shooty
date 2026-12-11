import * as THREE from 'three';
import { beforeEach, describe, expect, it } from 'vitest';
import {
  getThirdPersonCameraCloseness,
  positionThirdPersonCamera,
  resetThirdPersonCamera,
  resetThirdPersonShoulder,
  thirdPersonFov,
  toggleThirdPersonShoulder,
  updateFovKick,
  type ThirdPersonCameraParams,
  thirdPersonCameraDistance,
  thirdPersonShoulderOffset,
} from './third-person-camera.ts';

function makeCamera(): THREE.PerspectiveCamera {
  const camera = new THREE.PerspectiveCamera(75);
  camera.position.set(0, 1.6, 0);
  return camera;
}

const eye = new THREE.Vector3(0, 1.6, 0);

function base(overrides: Partial<ThirdPersonCameraParams> = {}): ThirdPersonCameraParams {
  return {
    eye: new THREE.Vector3(0, 1.6, 0),
    stanceHeight: 1.6,
    yaw: 0,
    pitch: 0,
    adsT: 0,
    handSide: 1,
    colliders: [],
    dt: 1 / 60,
    ...overrides,
  };
}

function makeWall(z: number): THREE.Mesh {
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(40, 40),
    new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
  );
  wall.position.set(0, 1.6, z);
  wall.updateMatrixWorld(true);
  return wall;
}

describe('third-person camera rig', () => {
  beforeEach(() => {
    resetThirdPersonCamera();
    resetThirdPersonShoulder();
  });

  it('vertical spring converges and is dt independent', () => {
    const run = (dt: number, seconds: number): number => {
      resetThirdPersonCamera();
      const cam = makeCamera();
      positionThirdPersonCamera(cam, base());
      const high = new THREE.Vector3(0, 2.6, 0);
      for (let t = 0; t < seconds - 1e-9; t += dt) {
        positionThirdPersonCamera(cam, base({ eye: high, dt }));
      }
      return cam.position.y;
    };
    const coarse = run(1 / 30, 0.2);
    const fine = run(1 / 120, 0.2);
    expect(coarse).toBeCloseTo(fine, 2);
    expect(coarse).toBeLessThan(1.6 + 1.0 + 0.2);
    expect(run(1 / 60, 2)).toBeCloseTo(2.6 + 0.12, 1);
  });

  it('keeps horizontal tight and rotation exact', () => {
    const cam = makeCamera();
    positionThirdPersonCamera(cam, base({ yaw: 0.7, pitch: -0.3 }));
    expect(cam.rotation.x).toBe(-0.3);
    expect(cam.rotation.y).toBe(0.7);
    expect(cam.rotation.z).toBe(0);
    const moved = base({ eye: new THREE.Vector3(5, 1.6, 0), yaw: 0.7, pitch: -0.3 });
    positionThirdPersonCamera(cam, moved);
    const sideDist = Math.hypot(cam.position.x - 5, cam.position.z);
    expect(sideDist).toBeLessThan(3.6);
  });

  it('pulls in instantly at a wall and eases back out', () => {
    const cam = makeCamera();
    const wall = makeWall(0.7);
    positionThirdPersonCamera(cam, base());
    positionThirdPersonCamera(cam, base({ colliders: [wall] }));
    expect(cam.position.z).toBeLessThan(0.7);
    expect(getThirdPersonCameraCloseness()).toBeGreaterThan(0.8);

    positionThirdPersonCamera(cam, base({ dt: 1 / 60 }));
    const first = cam.position.z;
    expect(first).toBeGreaterThan(0.4);
    expect(first).toBeLessThan(3);
    for (let i = 0; i < 6; i++) positionThirdPersonCamera(cam, base());
    expect(cam.position.z).toBeGreaterThan(first);
    expect(cam.position.z).toBeLessThan(3.2);
    for (let i = 0; i < 120; i++) positionThirdPersonCamera(cam, base());
    expect(cam.position.z).toBeGreaterThan(3.1);
    expect(getThirdPersonCameraCloseness()).toBe(0);
  });

  it('sphere cast catches a wall beside the centre ray', () => {
    const cam = makeCamera();
    const post = new THREE.Mesh(
      new THREE.PlaneGeometry(0.1, 20),
      new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }),
    );
    post.position.set(0.38, 1.6, 1.5);
    post.updateMatrixWorld(true);
    positionThirdPersonCamera(cam, base({ colliders: [post] }));
    expect(cam.position.z).toBeLessThan(2.5);
  });

  it('swaps shoulders smoothly', () => {
    const cam = makeCamera();
    positionThirdPersonCamera(cam, base());
    const startX = cam.position.x;
    expect(startX).toBeGreaterThan(0.5);
    toggleThirdPersonShoulder();
    positionThirdPersonCamera(cam, base());
    expect(cam.position.x).toBeLessThan(startX);
    expect(cam.position.x).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) positionThirdPersonCamera(cam, base());
    expect(cam.position.x).toBeLessThan(-0.5);
    toggleThirdPersonShoulder();
    for (let i = 0; i < 60; i++) positionThirdPersonCamera(cam, base());
    expect(cam.position.x).toBeGreaterThan(0.5);
  });

  it('tightens the boom for scoped weapons while aiming', () => {
    const plain = makeCamera();
    const scoped = makeCamera();
    for (let i = 0; i < 120; i++) positionThirdPersonCamera(plain, base({ adsT: 1 }));
    resetThirdPersonCamera();
    for (let i = 0; i < 120; i++)
      positionThirdPersonCamera(scoped, base({ adsT: 1, scoped: true }));
    expect(scoped.position.z).toBeLessThan(plain.position.z);
  });

  it('uses a narrower FOV for scoped weapons in third person', () => {
    const plainFov = thirdPersonFov(75, 50, 16, false, 1);
    const scopedFov = thirdPersonFov(75, 50, 16, true, 1);
    expect(scopedFov).toBeLessThan(plainFov);
    expect(scopedFov).toBeGreaterThan(16);
    expect(thirdPersonFov(75, 50, 16, true, 0)).toBe(75);
  });

  it('kicks FOV for sprint and slide, smaller in first person', () => {
    let tpp = 0;
    for (let i = 0; i < 120; i++) tpp = updateFovKick(1 / 60, true, false, true);
    expect(tpp).toBeCloseTo(5, 1);
    for (let i = 0; i < 120; i++) tpp = updateFovKick(1 / 60, false, true, true);
    expect(tpp).toBeCloseTo(6, 1);
    let fpp = 0;
    for (let i = 0; i < 120; i++) fpp = updateFovKick(1 / 60, true, false, false);
    expect(fpp).toBeCloseTo(3, 1);
    for (let i = 0; i < 240; i++) fpp = updateFovKick(1 / 60, false, false, false);
    expect(fpp).toBe(0);
  });

  it('recoil shakes position but never the rotation', () => {
    const a = makeCamera();
    const b = makeCamera();
    positionThirdPersonCamera(a, base({ yaw: 0.2, pitch: 0.1 }));
    resetThirdPersonCamera();
    positionThirdPersonCamera(b, base({ yaw: 0.2, pitch: 0.1, recoilKick: 0.05 }));
    expect(b.position.distanceTo(a.position)).toBeGreaterThan(0.01);
    expect(b.rotation.x).toBe(a.rotation.x);
    expect(b.rotation.y).toBe(a.rotation.y);
  });
});

describe('third-person camera', () => {
  beforeEach(() => {
    resetThirdPersonCamera();
    resetThirdPersonShoulder();
  });

  it('sits behind and over the shoulder of the weapon hand', () => {
    const camera = makeCamera();
    resetThirdPersonCamera();
    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 0,
      handSide: 1,
      colliders: [],
      dt: 1 / 60,
    });

    expect(camera.position.z).toBeGreaterThan(eye.z + 2);
    expect(camera.position.x).toBeGreaterThan(0.5);
    expect(camera.position.y).toBeGreaterThan(eye.y);

    resetThirdPersonCamera();
    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 0,
      handSide: -1,
      colliders: [],
      dt: 1 / 60,
    });
    expect(camera.position.x).toBeLessThan(-0.5);
  });

  it('tucks closer to the shoulder while aiming down sights', () => {
    const camera = makeCamera();
    resetThirdPersonCamera();
    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 1,
      handSide: 1,
      colliders: [],
      dt: 1 / 60,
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
    resetThirdPersonCamera();
    positionThirdPersonCamera(camera, {
      eye,
      stanceHeight: 1.6,
      yaw: 0,
      pitch: 0,
      adsT: 0,
      handSide: 1,
      colliders: [wall],
      dt: 1 / 60,
    });

    expect(camera.position.z).toBeLessThan(1.2);
  });
});
