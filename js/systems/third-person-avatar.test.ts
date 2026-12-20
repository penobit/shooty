import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  body: null as unknown,
  animateWalk: vi.fn(),
  poseUpper: vi.fn(),
  applyTraversal: vi.fn(),
  displayFirearm: vi.fn(),
  game: {
    weapon: {
      ammo: 30,
      reloading: false,
      switching: false,
      recoil: 0,
      recoilVel: 0,
      reloadTimer: 0,
      knifeAttack: null as 'slash' | 'stab' | null,
    },
  },
  equipped: vi.fn<() => 'ar' | 'knife' | null>(() => 'ar'),
  armorProgress: vi.fn(() => 0),
  closeness: vi.fn(() => 0),
}));

vi.mock('../core/scene.ts', async () => {
  const THREE = await import('three');
  return { scene: new THREE.Scene() };
});
vi.mock('../entities/player.ts', async () => {
  const THREE = await import('three');
  return {
    player: {
      pos: new THREE.Vector3(2, 1.6, 3),
      yaw: 1.2,
      pitch: 0,
      stance: 'standing',
      stanceHeight: 1.6,
      sliding: false,
      velX: 0,
      velZ: 0,
      velY: 0,
      onGround: true,
      traversal: null as Partial<TraversalState> | null,
    },
  };
});
vi.mock('../state.ts', () => ({ game: h.game, getEquippedWeapon: h.equipped }));
vi.mock('../models/characters/enemy.ts', async () => {
  const THREE = await import('three');
  const joint = (): THREE.Group => new THREE.Group();
  const body = new THREE.Group();
  body.userData = {
    hips: joint(),
    upper: joint(),
    head: joint(),
    legL: joint(),
    legR: joint(),
    kneeL: joint(),
    kneeR: joint(),
    footL: joint(),
    footR: joint(),
    armL: joint(),
    armR: joint(),
    elbowL: joint(),
    elbowR: joint(),
    handL: joint(),
    handR: joint(),
    gun: joint(),
    stockPoint: joint(),
    gripR: joint(),
    gripL: joint(),
    muzzleFlash: joint(),
  };
  h.body = body;
  return { buildEnemyModel: () => body, ARM: { upper: 0.3, fore: 0.3 } };
});
vi.mock('./enemy-ai.ts', () => ({
  animateWalk: h.animateWalk,
  poseUpper: h.poseUpper,
  PRONE_BODY_ANGLE: 1.42,
  PRONE_BODY_LIFT: 0.3,
}));
vi.mock('./traversal-pose.ts', () => ({ applyTraversalPose: h.applyTraversal }));
vi.mock('./armor.ts', () => ({ getArmorUseProgress: h.armorProgress }));
vi.mock('../models/weapons/firearms.ts', () => ({
  displayHeldFirearm: h.displayFirearm,
}));
vi.mock('../models/weapons/knife.ts', async () => {
  const THREE = await import('three');
  return { buildKnife: () => new THREE.Group() };
});
vi.mock('./third-person-aim.ts', () => ({
  updateLiveAimPoint: (_dt: number, out: THREE.Vector3) => out.set(2, 1.6, 3 - 10),
}));
vi.mock('./third-person-camera.ts', () => ({ getThirdPersonCameraCloseness: h.closeness }));
vi.mock('./ads.ts', () => ({ getAds: () => 0 }));
vi.mock('./input.ts', () => ({ input: { mouseDown: false } }));

import type { TraversalState } from './traversal.ts';
import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import {
  getThirdPersonAvatarState,
  magHandWeight,
  setThirdPersonAvatarOpacity,
  TORSO_TWIST_LIMIT,
  updateThirdPersonAvatar,
} from './third-person-avatar.ts';
import { resetViewModeForSolo, setMatchCameraMode } from './view-mode.ts';
import { setLocalDownedFlag } from './downed-state.ts';
import {
  beginHoldAction,
  registerHoldActionProvider,
  resetHoldActions,
  setHoldActionSender,
} from './hold-action.ts';

const body = (): THREE.Group => h.body as THREE.Group;

describe('local third-person avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewModeForSolo();
    h.game.weapon.ammo = 30;
    h.game.weapon.reloading = false;
    h.game.weapon.switching = false;
    h.game.weapon.recoil = 0;
    h.game.weapon.recoilVel = 0;
    h.game.weapon.knifeAttack = null;
    h.equipped.mockReturnValue('ar');
    h.armorProgress.mockReturnValue(0);
    player.pos.set(2, 1.6, 3);
    player.yaw = 1.2;
    player.pitch = 0;
    player.stance = 'standing';
    player.stanceHeight = 1.6;
    player.sliding = false;
    player.velX = 0;
    player.velZ = 0;
    player.velY = 0;
    player.onGround = true;
    player.traversal = null;
    h.game.weapon.reloadTimer = 0;
    h.closeness.mockReturnValue(0);
  });

  it('only builds and shows the body in third person', () => {
    updateThirdPersonAvatar(0.1, false, false);
    expect(scene.children).toHaveLength(0);

    setMatchCameraMode('tpp');
    updateThirdPersonAvatar(0.1, true, false);

    const group = scene.children[0] as THREE.Group;
    expect(group).toBeDefined();
    expect(group.visible).toBe(true);
    expect(group.position.x).toBeCloseTo(2);
    expect(group.position.y).toBeCloseTo(0);
    expect(group.position.z).toBeCloseTo(3);
    expect(group.rotation.y).toBeCloseTo(Math.PI + 1.2);
    expect(h.animateWalk).toHaveBeenCalled();
    expect(h.poseUpper).toHaveBeenCalled();
    expect(h.displayFirearm).toHaveBeenCalledWith(expect.anything(), 'ar');
    expect(body().userData).toMatchObject({ aimBlend: expect.any(Number) });
  });

  it('hides the body again for first person', () => {
    setMatchCameraMode('tpp');
    updateThirdPersonAvatar(0.1, false, false);
    const group = scene.children[0] as THREE.Group;

    setMatchCameraMode('fpp');
    expect(group.visible).toBe(false);
  });

  it('shows the plate and moves the arms during armor use', () => {
    setMatchCameraMode('tpp');
    updateThirdPersonAvatar(0.1, false, false);
    h.armorProgress.mockReturnValue(0.3);
    updateThirdPersonAvatar(0.5, false, false);

    const upper = body().userData.upper as THREE.Group;
    expect(upper.children).toHaveLength(1);
    expect(upper.children[0]?.visible).toBe(true);
  });
  const run = (frames: number, dt = 0.05): void => {
    for (let i = 0; i < frames; i++) updateThirdPersonAvatar(dt, false, false);
  };
  const lastPoseOptions = (): { torsoYaw: number } =>
    h.poseUpper.mock.calls.at(-1)?.[4] as { torsoYaw: number };
  const lastWalkOptions = (): { direction: number; stride: number } =>
    h.animateWalk.mock.calls.at(-1)?.[4] as {
      direction: number;
      stride: number;
    };

  it('limits the torso twist and turns the legs once it is exceeded', () => {
    setMatchCameraMode('tpp');
    player.yaw = 0;
    run(120);
    expect(Math.abs(getThirdPersonAvatarState()?.twist ?? 9)).toBeLessThan(0.02);

    player.yaw = 0.3;
    updateThirdPersonAvatar(0.016, false, false);
    expect(lastPoseOptions().torsoYaw).toBeCloseTo(0.3, 1);

    player.yaw = 2;
    updateThirdPersonAvatar(0.016, false, false);
    const state = getThirdPersonAvatarState();
    expect(Math.abs(state?.twist ?? 9)).toBeLessThanOrEqual(TORSO_TWIST_LIMIT + 1e-6);
    // legs turned by the excess
    expect(state?.bodyYaw ?? 0).toBeCloseTo(2 - TORSO_TWIST_LIMIT, 3);

    run(80, 0.05); // eventually re-centres under the aim
    expect(Math.abs(getThirdPersonAvatarState()?.twist ?? 9)).toBeLessThan(0.5);
  });

  it('plays the walk cycle in reverse when backpedalling', () => {
    setMatchCameraMode('tpp');
    player.yaw = 0;
    player.pos.set(0, 1.6, 0);
    // forward is -Z at yaw 0
    player.velZ = -5;
    for (let i = 0; i < 5; i++) {
      player.pos.z -= 0.2;
      updateThirdPersonAvatar(0.05, true, false);
    }
    expect(lastWalkOptions().direction).toBeGreaterThan(0.9);

    player.velZ = 5;
    for (let i = 0; i < 8; i++) {
      player.pos.z += 0.2;
      updateThirdPersonAvatar(0.05, true, false);
    }
    expect(lastWalkOptions().direction).toBeLessThan(-0.9);
  });

  it('lengthens the stride when sprinting and shortens it when crouched', () => {
    setMatchCameraMode('tpp');
    player.velZ = -6;
    for (let i = 0; i < 20; i++) {
      player.pos.z -= 0.3;
      updateThirdPersonAvatar(0.05, true, true);
    }
    const sprintStride = lastWalkOptions().stride;
    expect(sprintStride).toBeGreaterThan(1.2);
    player.stance = 'crouching';
    for (let i = 0; i < 30; i++) {
      player.pos.z -= 0.1;
      updateThirdPersonAvatar(0.05, true, false);
    }
    expect(lastWalkOptions().stride).toBeLessThan(0.8);
  });

  it('poses the legs differently while airborne', () => {
    setMatchCameraMode('tpp');
    const legL = (): number => (body().userData.legL as THREE.Group).rotation.x;
    run(4);
    const grounded = legL();
    player.onGround = false;
    player.velY = 6;
    run(10);
    const rising = legL();
    expect(Math.abs(rising - grounded)).toBeGreaterThan(0.3);
    expect(getThirdPersonAvatarState()?.airBlend).toBeGreaterThan(0.9);
    player.velY = -10;
    run(10);
    expect(legL()).not.toBeCloseTo(rising, 1);
  });

  it('blends in the traversal pose, faces the move and skips landing squash', () => {
    setMatchCameraMode('tpp');
    run(2);
    player.onGround = false;
    player.velY = -12;
    player.traversal = {
      kind: 'climb',
      elapsed: 0.5,
      duration: 1,
      dirX: 1,
      dirZ: 0,
      start: new THREE.Vector3(0, 0, 0),
      end: new THREE.Vector3(1, 1, 0),
      obstacleTopY: 1,
      gripX: 0.5,
      gripZ: 0,
    } as TraversalState;
    run(10);
    const st = getThirdPersonAvatarState();
    expect(st?.traversalBlend).toBeGreaterThan(0.95);
    expect(st?.airBlend).toBeLessThan(0.01);
    expect(h.applyTraversal).toHaveBeenLastCalledWith(
      body().userData,
      'climb',
      0.5,
      expect.any(Number),
      expect.objectContaining({ up: expect.any(Number), fwd: expect.any(Number) }),
    );
    expect(st?.bodyYaw).toBeCloseTo(Math.atan2(-1, 0), 1);
    player.traversal = null;
    player.onGround = true;
    player.velY = 0;
    run(2);
    expect(getThirdPersonAvatarState()?.squash).toBeLessThan(0.05);
    run(60);
    expect(getThirdPersonAvatarState()?.traversalBlend).toBe(0);
  });

  it('squashes on a hard landing and recovers', () => {
    setMatchCameraMode('tpp');
    player.onGround = false;
    player.velY = -12;
    run(8);
    player.onGround = true;
    player.velY = 0;
    run(1);
    expect(getThirdPersonAvatarState()?.squash).toBeGreaterThan(0.3);
    run(40);
    expect(getThirdPersonAvatarState()?.squash).toBeLessThan(0.05);
  });

  it('blends reload and weapon switch in and back out', () => {
    setMatchCameraMode('tpp');
    run(2);
    h.game.weapon.reloading = true;
    h.game.weapon.reloadTimer = 2;
    h.game.weapon.switching = true;
    run(40);
    expect(getThirdPersonAvatarState()?.reloadBlend).toBeGreaterThan(0.95);
    expect(getThirdPersonAvatarState()?.switchBlend).toBeGreaterThan(0.95);
    h.game.weapon.reloading = false;
    h.game.weapon.switching = false;
    run(40);
    expect(getThirdPersonAvatarState()?.reloadBlend).toBeLessThan(0.05);
    expect(getThirdPersonAvatarState()?.switchBlend).toBeLessThan(0.05);
  });

  it('kicks per shot and reaches for the magazine mid reload', () => {
    setMatchCameraMode('tpp');
    run(2);
    h.game.weapon.ammo = 29;
    h.game.weapon.recoilVel = 0.03;
    updateThirdPersonAvatar(0.016, false, false);
    expect(getThirdPersonAvatarState()?.kick).toBeGreaterThan(0.3);
    run(30);
    expect(getThirdPersonAvatarState()?.kick).toBeLessThan(0.05);
    expect(magHandWeight(0)).toBeCloseTo(0, 3);
    expect(magHandWeight(0.4)).toBeCloseTo(1, 3);
    expect(magHandWeight(1)).toBeCloseTo(0, 3);
  });

  it('switches held models without interpreting the new ammo count as a shot', () => {
    setMatchCameraMode('tpp');
    run(2);
    const gun = body().userData.gun as THREE.Group;
    expect(gun.visible).toBe(true);

    h.equipped.mockReturnValue('knife');
    h.game.weapon.ammo = 0;
    run(1);
    expect(gun.visible).toBe(false);
    expect(getThirdPersonAvatarState()?.kick).toBeCloseTo(0, 5);

    h.equipped.mockReturnValue('ar');
    h.game.weapon.ammo = 5;
    run(1);
    expect(gun.visible).toBe(true);
    expect(getThirdPersonAvatarState()?.kick).toBeCloseTo(0, 5);
  });

  it('fades the body when the camera closes in on the player', () => {
    setMatchCameraMode('tpp');
    run(1);
    h.closeness.mockReturnValue(1);
    run(1);
    expect((scene.children[0] as THREE.Group).visible).toBe(false);
    expect(getThirdPersonAvatarState()?.alpha).toBe(0);
    h.closeness.mockReturnValue(0.65);
    run(1);
    expect(getThirdPersonAvatarState()?.alpha).toBeCloseTo(0.5, 1);
    h.closeness.mockReturnValue(0);
    run(1);
    expect((scene.children[0] as THREE.Group).visible).toBe(true);
    setThirdPersonAvatarOpacity(0.25);
    expect(getThirdPersonAvatarState()?.alpha).toBe(0.25);
  });

  it('lies rolled on its side with the weapon put away while downed', () => {
    setMatchCameraMode('tpp');
    player.stance = 'prone';
    setLocalDownedFlag(true);
    for (let i = 0; i < 30; i++) updateThirdPersonAvatar(0.05, false, false);
    const u = body().userData as { gun: THREE.Object3D };
    expect(getThirdPersonAvatarState()?.downedBlend).toBeGreaterThan(0.9);
    expect(u.gun.visible).toBe(false);
    expect(body().rotation.x).toBeGreaterThan(1);
    expect(body().rotation.y).toBeGreaterThan(0.3);
    setLocalDownedFlag(false);
    for (let i = 0; i < 60; i++) updateThirdPersonAvatar(0.05, false, false);
    expect(getThirdPersonAvatarState()?.downedBlend).toBe(0);
    expect(body().rotation.y).toBe(0);
  });

  it('kneels with the weapon put away while reviving', () => {
    setMatchCameraMode('tpp');
    resetHoldActions();
    setHoldActionSender({ start: vi.fn(), cancel: vi.fn() });
    registerHoldActionProvider(() => ({ kind: 'revive', target: 'a', label: 'REVIVE A' }));
    beginHoldAction();
    for (let i = 0; i < 30; i++) updateThirdPersonAvatar(0.05, false, false);
    const u = body().userData as { gun: THREE.Object3D; hips: THREE.Object3D };
    expect(getThirdPersonAvatarState()?.actionBlend).toBeGreaterThan(0.9);
    expect(u.gun.visible).toBe(false);
    expect(u.hips.position.y).toBeLessThan(-0.3);
    resetHoldActions();
  });
});
vi.mock('./execution-coordinator.ts', () => ({ getLocalExecutionActor: () => null }));
