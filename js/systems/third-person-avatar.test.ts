import * as THREE from 'three';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const h = vi.hoisted(() => ({
  body: null as unknown,
  animateWalk: vi.fn(),
  poseUpper: vi.fn(),
  displayFirearm: vi.fn(),
  game: {
    weapon: {
      ammo: 30,
      reloading: false,
      switching: false,
      recoil: 0,
      knifeAttack: null as 'slash' | 'stab' | null,
    },
  },
  equipped: vi.fn<() => 'ar' | 'knife' | null>(() => 'ar'),
  armorProgress: vi.fn(() => 0),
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
vi.mock('./armor.ts', () => ({ getArmorUseProgress: h.armorProgress }));
vi.mock('../models/weapons/firearms.ts', () => ({ displayHeldFirearm: h.displayFirearm }));
vi.mock('../models/weapons/knife.ts', async () => {
  const THREE = await import('three');
  return { buildKnife: () => new THREE.Group() };
});
vi.mock('./ads.ts', () => ({ getAds: () => 0 }));
vi.mock('./input.ts', () => ({ input: { mouseDown: false } }));

import { scene } from '../core/scene.ts';
import { player } from '../entities/player.ts';
import { updateThirdPersonAvatar } from './third-person-avatar.ts';
import { resetViewModeForSolo, setMatchCameraMode } from './view-mode.ts';

const body = (): THREE.Group => h.body as THREE.Group;

describe('local third-person avatar', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetViewModeForSolo();
    h.game.weapon.ammo = 30;
    h.game.weapon.reloading = false;
    h.game.weapon.switching = false;
    h.game.weapon.recoil = 0;
    h.game.weapon.knifeAttack = null;
    h.equipped.mockReturnValue('ar');
    h.armorProgress.mockReturnValue(0);
    player.pos.set(2, 1.6, 3);
    player.yaw = 1.2;
    player.pitch = 0;
    player.stance = 'standing';
    player.stanceHeight = 1.6;
    player.sliding = false;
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
});
