import * as THREE from 'three';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import type { LineupAvatar as Avatar } from './lineup-avatar.ts';

vi.mock('../../audio/audio.ts', () => ({
  playTone: vi.fn(),
  playNoise: vi.fn(),
  playGunshot: vi.fn(),
}));

beforeAll(() => {
  // procedural textures draw into canvases, which the node environment doesn't have
  vi.stubGlobal('document', {
    createElement: () => ({
      width: 0,
      height: 0,
      getContext: () => ({
        createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }),
        putImageData: () => {},
        clearRect: () => {},
        beginPath: () => {},
        arc: () => {},
        moveTo: () => {},
        lineTo: () => {},
        fill: () => {},
        stroke: () => {},
        createRadialGradient: () => ({ addColorStop: () => {} }),
      }),
    }),
  });
});

function heldLength(avatar: Avatar): number {
  const held = avatar.root.getObjectByName('heldFirearm');
  if (!held) throw new Error('no held firearm');
  const copy = held.clone();
  copy.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(copy);
  return box.max.z - box.min.z;
}

describe('LineupAvatar held weapon', () => {
  it('updates the held model when customization changes on the same weapon', async () => {
    const { LineupAvatar } = await import('./lineup-avatar.ts');
    const { DEFAULT_CUSTOMIZATION } = await import('../../weapons/customization.ts');
    const avatar = new LineupAvatar('a', 0, { x: 0, z: 0, yaw: 0 });
    avatar.setWeapon('mp5');
    const original = avatar.root.getObjectByName('heldFirearm');
    avatar.setWeapon('mp5', { ...DEFAULT_CUSTOMIZATION, scope: 'reflex', camo: 'hello-kitty' });
    const customized = avatar.root.getObjectByName('heldFirearm');
    expect(customized).not.toBe(original);
    expect(customized?.getObjectByName('custom-scope')).toBeDefined();
    avatar.dispose();
  });
  it('scales a long rifle down to a believable length', async () => {
    const { LineupAvatar } = await import('./lineup-avatar.ts');
    const avatar = new LineupAvatar('a', 0, { x: 0, z: 0, yaw: 0 });
    avatar.setWeapon('ar');
    expect(heldLength(avatar)).toBeCloseTo(0.85 * 1.2, 2);
    avatar.dispose();
  });

  it('scales SMGs smaller than their original model and keeps repeated selections stable', async () => {
    const { LineupAvatar } = await import('./lineup-avatar.ts');
    const avatar = new LineupAvatar('a', 0, { x: 0, z: 0, yaw: 0 });
    avatar.setWeapon('mp5');
    const held = avatar.root.getObjectByName('heldFirearm');
    if (!held) throw new Error('no held firearm');
    expect(held.scale.x).toBeLessThanOrEqual(0.85);
    const length = heldLength(avatar);
    expect(length).toBeGreaterThan(0);
    avatar.setWeapon('mp5');
    expect(heldLength(avatar)).toBeCloseTo(length);
    avatar.dispose();
  });

  it('fits a newly selected weapon in gun space regardless of the previous pose', async () => {
    const { LineupAvatar } = await import('./lineup-avatar.ts');
    const avatar = new LineupAvatar('a', 0, { x: 2, z: 3, yaw: Math.PI / 2 });
    avatar.setWeapon('ar');
    avatar.setPose('port', true);
    avatar.update(0.1, () => 0.5);
    avatar.setWeapon('sniper');
    expect(heldLength(avatar)).toBeLessThanOrEqual(0.86);
    const body = avatar.body;
    const grip = body.userData.gripR as THREE.Object3D;
    const muzzle = body.userData.muzzle as THREE.Object3D;
    expect(muzzle.position.z).toBeGreaterThan(grip.position.z);
    avatar.dispose();
  });

  it('holds SMGs upright beside the shoulder with the other hand down in showcase', async () => {
    const { LineupAvatar } = await import('./lineup-avatar.ts');
    const avatar = new LineupAvatar('a', 0, { x: 0, z: 0, yaw: 0 }, () => 0.5);
    avatar.setWeapon('mp5');
    avatar.setPose('port', true);
    avatar.update(0.1, () => 0.5);
    const u = avatar.body.userData;
    const gun = u.gun as THREE.Group;
    const direction = new THREE.Vector3(0, 0, 1).applyQuaternion(gun.quaternion);
    expect(direction.y).toBeGreaterThan(0.95);
    const magazineDirection = new THREE.Vector3(0, -1, 0).applyQuaternion(gun.quaternion);
    expect(magazineDirection.z).toBeGreaterThan(0.9);
    const upper = u.upper as THREE.Group;
    upper.updateWorldMatrix(true, true);
    const grip = upper.worldToLocal(
      (u.gripR as THREE.Object3D).getWorldPosition(new THREE.Vector3()),
    );
    const freeHand = upper.worldToLocal(
      (u.handL as THREE.Object3D).getWorldPosition(new THREE.Vector3()),
    );
    expect(grip.x).toBeLessThan(-0.2);
    expect(grip.z).toBeGreaterThan(0.28);
    const rightHand = upper.worldToLocal(
      (u.handR as THREE.Object3D).getWorldPosition(new THREE.Vector3()),
    );
    expect(rightHand.distanceTo(grip)).toBeLessThan(0.02);
    expect(freeHand.y).toBeLessThan(1);
    avatar.setWeapon('ar');
    avatar.update(0.1, () => 0.5);
    const assaultDirection = new THREE.Vector3(0, 0, 1).applyQuaternion(gun.quaternion);
    expect(assaultDirection.y).toBeLessThan(-0.7);
    expect(assaultDirection.x).toBeGreaterThan(0.35);
    upper.updateWorldMatrix(true, true);
    const leftGrip = (u.gripL as THREE.Object3D).getWorldPosition(new THREE.Vector3());
    const leftHand = (u.handL as THREE.Object3D).getWorldPosition(new THREE.Vector3());
    expect(leftHand.distanceTo(leftGrip)).toBeLessThan(0.02);
    const assaultGrip = upper.worldToLocal(
      (u.gripR as THREE.Object3D).getWorldPosition(new THREE.Vector3()),
    );
    expect(assaultGrip.z).toBeGreaterThan(0.34);
    avatar.dispose();
  });
});
