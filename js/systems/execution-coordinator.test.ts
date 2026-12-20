import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';

vi.mock('../core/scene.ts', () => ({ camera: new THREE.PerspectiveCamera() }));
vi.mock('../entities/player.ts', () => ({
  player: { pos: new THREE.Vector3(0, 1.6, 0), stanceHeight: 1.6, yaw: 0 },
}));
vi.mock('../models/weapons/viewmodel.ts', () => ({ gunGroup: new THREE.Group() }));
vi.mock('../net/remote-players.ts', () => ({
  getAvatar: (id: string) =>
    id === 'other'
      ? {
          hasPose: true,
          group: { position: new THREE.Vector3(0, 0, -1), rotation: new THREE.Euler() },
        }
      : undefined,
}));
vi.mock('../world/map.ts', () => ({ mapColliders: [] }));
vi.mock('../ui/scope.ts', () => ({ updateScope: vi.fn() }));
vi.mock('../audio/sounds.ts', () => ({ sounds: { pistolShot: vi.fn() } }));
vi.mock('./ads.ts', () => ({ HIP_FOV: 75 }));
vi.mock('./third-person-camera.ts', () => ({ resetThirdPersonCamera: vi.fn() }));

import { gunGroup } from '../models/weapons/viewmodel.ts';
import { camera } from '../core/scene.ts';
import { updateScope } from '../ui/scope.ts';
import { sounds } from '../audio/sounds.ts';
import { resetThirdPersonCamera } from './third-person-camera.ts';
import {
  cancelExecutionPresentation,
  getExecutionActor,
  getLocalExecutionActor,
  startExecutionPresentation,
  updateExecutionPresentation,
  startSoloExecutionPresentation,
  poseSoloExecutionTarget,
  cancelExecutionActor,
} from './execution-coordinator.ts';

describe('execution presentation coordinator', () => {
  beforeEach(() => {
    cancelExecutionPresentation();
    gunGroup.visible = true;
    vi.clearAllMocks();
  });
  it('runs both actors through the timeline and restores the camera', () => {
    expect(
      startExecutionPresentation(
        { t: 'execution', attacker: 'local', target: 'other', kind: 'knife' },
        'local',
      ),
    ).toBe(true);
    expect(getLocalExecutionActor()?.role).toBe('attacker');
    expect(getExecutionActor('other')?.role).toBe('victim');
    updateExecutionPresentation(1);
    expect(gunGroup.visible).toBe(false);
    expect(getExecutionActor('other')?.progress).toBe(0.5);
    updateExecutionPresentation(1);
    expect(getLocalExecutionActor()).toBeNull();
    expect(gunGroup.visible).toBe(true);
    expect(resetThirdPersonCamera).toHaveBeenCalledOnce();
  });
  it('does not restore the viewmodel for a killed local victim', () => {
    camera.position.set(12, 4, 8);
    startExecutionPresentation(
      { t: 'execution', attacker: 'other', target: 'local', kind: 'neck-snap' },
      'local',
    );
    expect(getLocalExecutionActor()?.role).toBe('victim');
    updateExecutionPresentation(1);
    expect(camera.position.distanceTo(new THREE.Vector3(12, 4, 8))).toBeGreaterThan(1);
    expect(updateScope).toHaveBeenCalledWith(0, 0);
    expect(getLocalExecutionActor()?.progress).toBe(0.5);
    updateExecutionPresentation(1);
    expect(getLocalExecutionActor()).toBeNull();
    expect(gunGroup.visible).toBe(false);
  });
  it('ignores events without both actors', () => {
    expect(
      startExecutionPresentation(
        { t: 'execution', attacker: 'missing', target: 'local', kind: 'knife' },
        'local',
      ),
    ).toBe(false);
  });
  it('knocks the victim down, moves the attacker toward their head, then fires once', () => {
    camera.position.set(0, 2, 4);
    startExecutionPresentation(
      {
        t: 'execution',
        attacker: 'a',
        target: 'b',
        kind: 'kick-pistol',
        start: { attacker: { x: 0, y: 0, z: 1.3, yaw: 0 }, target: { x: 0, y: 0, z: 0, yaw: 0 } },
      },
      'spectator',
    );
    updateExecutionPresentation(0.65);
    expect(getExecutionActor('b')?.bodyPitch).toBe(0);
    expect(getExecutionActor('a')?.pistolVisible).toBe(false);
    const kickPosition = getExecutionActor('a')!.position.clone();
    updateExecutionPresentation(1.3);
    expect(getExecutionActor('b')?.bodyPitch).toBeGreaterThan(1.5);
    expect(getExecutionActor('b')?.position.z).toBeLessThan(-0.8);
    expect(getExecutionActor('a')!.position.distanceTo(kickPosition)).toBeGreaterThan(1);
    expect(sounds.pistolShot).not.toHaveBeenCalled();
    updateExecutionPresentation(0.22);
    expect(getExecutionActor('a')?.pistolFlash).toBe(true);
    updateExecutionPresentation(0.4);
    expect(getExecutionActor('a')?.pistolFlash).toBe(false);
    expect(sounds.pistolShot).toHaveBeenCalledOnce();
  });
  it('lets bystanders stage concurrent executions from server anchors without taking their camera', () => {
    const start = {
      attacker: { x: 0.3, y: 0.25, z: 1.6, yaw: 0.2 },
      target: { x: 0, y: 0, z: 0, yaw: 0 },
    };
    const cameraPosition = camera.position.clone();
    expect(
      startExecutionPresentation(
        { t: 'execution', attacker: 'a', target: 'b', kind: 'neck-snap', start },
        'observer',
      ),
    ).toBe(true);
    expect(getExecutionActor('a')?.position.toArray()).toEqual([0.3, 0.25, 1.6]);
    startExecutionPresentation(
      { t: 'execution', attacker: 'c', target: 'd', kind: 'knife', start },
      'observer',
    );
    updateExecutionPresentation(0.9);
    expect(getExecutionActor('a')?.position.distanceTo(new THREE.Vector3(0, 0, 0.43))).toBeLessThan(
      0.001,
    );
    expect(getExecutionActor('a')?.yaw).toBeCloseTo(0);
    expect(getExecutionActor('b')?.role).toBe('victim');
    expect(getExecutionActor('c')?.progress).toBeCloseTo(0.45);
    expect(getLocalExecutionActor()).toBeNull();
    expect(camera.position.equals(cameraPosition)).toBe(true);
    expect(gunGroup.visible).toBe(true);
    cancelExecutionActor('b');
    expect(getExecutionActor('a')).toBeNull();
    expect(getExecutionActor('c')).not.toBeNull();
    updateExecutionPresentation(1.1);
    expect(getExecutionActor('c')).toBeNull();
  });
  it('animates the solo target and completes once, but cancellation never kills', () => {
    const target = new THREE.Group();
    const make = (): THREE.Object3D => new THREE.Object3D();
    target.userData = {
      gun: make(),
      upper: make(),
      hips: make(),
      head: make(),
      armL: make(),
      armR: make(),
      elbowL: make(),
      elbowR: make(),
      legL: make(),
      legR: make(),
      kneeL: make(),
      kneeR: make(),
    };
    const complete = vi.fn();
    expect(startSoloExecutionPresentation(target, 'knife', complete)).toBe(true);
    expect(startSoloExecutionPresentation(target, 'knife', complete)).toBe(false);
    updateExecutionPresentation(1);
    poseSoloExecutionTarget();
    expect(target.userData.gun.visible).toBe(false);
    expect(target.userData.head.rotation.x).toBeLessThan(-0.2);
    expect(complete).not.toHaveBeenCalled();
    updateExecutionPresentation(1);
    expect(complete).toHaveBeenCalledOnce();
    expect(target.userData.gun.visible).toBe(true);
    startSoloExecutionPresentation(target, 'knife', complete);
    cancelExecutionPresentation();
    expect(complete).toHaveBeenCalledOnce();
  });
});
