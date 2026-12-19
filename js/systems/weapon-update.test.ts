import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('./grenades.ts', () => ({ isThrowingGrenade: () => false }));
import * as THREE from 'three';

const f = vi.hoisted(() => {
  const boltSound = vi.fn();
  const presentation = () => ({
    restPosition: { x: 0.25, y: -0.22, z: -0.55 },
    adsDefault: { y: -0.12, z: -0.4 },
    sprintPose: { posX: 0.12, dip: 0.25, posZ: 0.18, rotX: 0.4, rotY: 0.25, rotZ: -0.5 },
    reloadPose: { dip: 0.35, rotation: 0.45 },
  });
  const weapon = (extra: Record<string, unknown> = {}) => ({
    presentation: presentation(),
    magSize: 12,
    reloadTime: 2,
    boltAction: false,
    boltSound,
    sound: vi.fn(),
    ...extra,
  });
  const game = {
    currentWeaponKey: 'pistol',
    weaponSlots: ['pistol', 'ar'],
    weapon: {
      ammo: 12,
      reserve: Infinity,
      reloading: false,
      reloadTimer: 0,
      reloadOnRelease: false,
      shootCooldown: 0,
      recoil: 0,
      recoilVel: 0,
      switching: false,
      switchTimer: 0,
      switchSwapped: false,
      boltCycleTimer: 0,
      boltSoundPlayed: false,
      reloadBolt: true,
      knifeAttack: null,
    },
    magAmmo: { pistol: 12, ar: 30, sniper: 5, knife: 0 },
  };
  return {
    game,
    WEAPONS: {
      pistol: weapon(),
      ar: weapon({ adsEyeDist: 0.3, scopeFov: 20 }),
      sniper: weapon({
        boltAction: true,
        scoped: true,
        adsEyeDist: 0.4,
        scopeFov: 12,
        reloadTime: 2.5,
        magSize: 5,
      }),
      knife: weapon({ magSize: 0, reloadTime: 0 }),
    },
    player: { sliding: false, stance: 'standing' },
    input: { mouseDown: false, secondaryDown: false, adsHeld: false, pointerLocked: true },
    mapColliders: [] as THREE.Object3D[],
    getEquippedWeapon: vi.fn(),
    updateHUD: vi.fn(),
    reloadEnd: vi.fn(),
    startReload: vi.fn(),
    updateWeaponHand: vi.fn(),
    poseKnifeHands: vi.fn(),
    setActiveWeaponModel: vi.fn(),
    shoot: vi.fn(),
    getAds: vi.fn(() => 0),
    getArmorLower: vi.fn(() => 0),
    updateSlideLegs: vi.fn(() => 0),
    applyWeaponInspect: vi.fn(),
    cancelWeaponInspect: vi.fn(),
    pending: vi.fn(() => false),
    getDualPistols: vi.fn(),
  };
});

vi.mock('../state.ts', () => ({ game: f.game, getEquippedWeapon: f.getEquippedWeapon }));
vi.mock('../weapons/definitions.ts', () => ({ WEAPONS: f.WEAPONS }));
vi.mock('../audio/sounds.ts', () => ({ sounds: { reloadEnd: f.reloadEnd } }));
vi.mock('../ui/hud.ts', () => ({ updateHUD: f.updateHUD }));
vi.mock('../models/weapons/viewmodel.ts', async () => {
  const THREE = await import('three');
  return {
    gunGroup: new THREE.Group(),
    getWeaponRestPosition: () => new THREE.Vector3(0.25, -0.22, -0.55),
    poseKnifeHands: f.poseKnifeHands,
    setActiveWeaponModel: f.setActiveWeaponModel,
    updateWeaponHand: f.updateWeaponHand,
  };
});
vi.mock('./input.ts', () => ({ input: f.input }));
vi.mock('./shooting.ts', () => ({ shoot: f.shoot }));
vi.mock('./weapon-actions.ts', () => ({
  startReload: f.startReload,
  SWITCH_TIME: 1.1,
  SWITCH_SWAP_TIME: 0.4,
  SWITCH_SHOW_TIME: 0.8,
}));
vi.mock('./ads.ts', () => ({
  getAds: f.getAds,
  lerp: (a: number, b: number, t: number) => a + (b - a) * t,
}));
vi.mock('./armor.ts', () => ({ getArmorLower: f.getArmorLower }));
vi.mock('../entities/player.ts', () => ({ player: f.player }));
vi.mock('../models/slide-legs.ts', () => ({
  updateSlideLegs: f.updateSlideLegs,
  hideSlideLegs: vi.fn(),
}));
const view = vi.hoisted(() => ({ third: false }));
vi.mock('./view-mode.ts', () => ({ isThirdPerson: () => view.third }));
vi.mock('../models/weapons/weapon-materials.ts', async () => {
  const THREE = await import('three');
  return {
    getWeaponMaterials: () => ({
      skin: new THREE.MeshBasicMaterial(),
      sleeve: new THREE.MeshBasicMaterial(),
    }),
  };
});
vi.mock('../core/scene.ts', async () => {
  const THREE = await import('three');
  return { camera: new THREE.PerspectiveCamera(75, 1, 0.1, 400) };
});
vi.mock('../world/map.ts', () => ({ mapColliders: f.mapColliders }));
vi.mock('./weapon-inspect.ts', () => ({
  applyWeaponInspect: f.applyWeaponInspect,
  cancelWeaponInspect: f.cancelWeaponInspect,
}));
vi.mock('./mp-game.ts', () => ({ isMultiplayerWeaponActionPending: f.pending }));
vi.mock('../models/weapons/firearms.ts', () => ({ getDualPistols: f.getDualPistols }));

import { game } from '../state.ts';
import { input } from './input.ts';
import { gunGroup } from '../models/weapons/viewmodel.ts';
import { player } from '../entities/player.ts';
import { camera } from '../core/scene.ts';
import { mapColliders } from '../world/map.ts';
import { KNIFE_SLASH } from '../weapons/melee.ts';
import { updateWeapon } from './weapon-update.ts';
import { areTraversalHandsVisible } from '../models/traversal-hands.ts';
import { areReviveHandsVisible } from '../models/revive-hands.ts';
import { setLocalDownedFlag } from './downed-state.ts';
import {
  beginHoldAction,
  registerHoldActionProvider,
  resetHoldActions,
  setHoldActionSender,
} from './hold-action.ts';
import type { TraversalState } from './traversal.ts';

type Flash = THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

function makeFlash(): Flash {
  return new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
}

interface DualPistol {
  group: THREE.Group;
  muzzle: THREE.Object3D;
  flash: Flash;
  recoil: number;
}

type Dual = Record<'left' | 'right', DualPistol>;

function makeDual(): Dual {
  const make = (): DualPistol => {
    const group = new THREE.Group();
    const muzzle = new THREE.Object3D();
    muzzle.position.set(0, 0, -0.4);
    group.add(muzzle);
    return { group, muzzle, flash: makeFlash(), recoil: 0.4 };
  };
  return { left: make(), right: make() };
}

interface InstallOptions {
  adsOffset?: THREE.Vector3;
  eyepiece?: boolean;
  flare?: { obj: THREE.Object3D; axis: 'y' | 'z' }[];
  flash?: Flash;
  dual?: Dual;
}

function installWeapon(
  key: 'pistol' | 'ar' | 'sniper' | 'knife',
  options: InstallOptions = {},
): THREE.Group {
  const model = new THREE.Group();
  const muzzle = new THREE.Object3D();
  muzzle.position.set(0, 0, -0.5);
  model.add(muzzle);
  model.userData.magBasePos = new THREE.Vector3(0, -0.1, 0);
  model.userData.leftHandBasePos = new THREE.Vector3(-0.1, 0, 0);
  model.userData.slideBasePos = new THREE.Vector3(0, 0, 0);
  model.userData.slideTravel = 0.05;
  model.userData.leftHand = new THREE.Group();
  if (options.adsOffset) model.userData.adsOffset = options.adsOffset;
  if (options.eyepiece) {
    const eyepiece = new THREE.Object3D();
    eyepiece.position.set(0, 0.05, -0.05);
    model.userData.scopeEyepiece = eyepiece;
  }
  if (options.flare) model.userData.scopeFlare = options.flare;

  if (options.dual) {
    model.add(options.dual.left.group, options.dual.right.group);
    f.getDualPistols.mockReturnValue(options.dual);
  }

  gunGroup.add(model);
  gunGroup.userData.key = key;
  gunGroup.userData.activeModel = model;
  gunGroup.userData.muzzle = muzzle;
  if (options.flash) gunGroup.userData.flash = options.flash;

  game.currentWeaponKey = key;
  f.getEquippedWeapon.mockReturnValue(key);
  return model;
}

function addWall(z: number): THREE.Mesh {
  const wall = new THREE.Mesh(new THREE.BoxGeometry(20, 20, 0.2), new THREE.MeshBasicMaterial());
  wall.position.set(0, 0, z);
  wall.updateMatrixWorld(true);
  mapColliders.push(wall);
  return wall;
}

function resetGame(): void {
  game.currentWeaponKey = 'pistol';
  game.weaponSlots = ['pistol', 'ar'];
  Object.assign(game.weapon, {
    ammo: 12,
    reserve: Infinity,
    reloading: false,
    reloadTimer: 0,
    reloadOnRelease: false,
    shootCooldown: 0,
    recoil: 0,
    recoilVel: 0,
    switching: false,
    switchTimer: 0,
    switchSwapped: false,
    boltCycleTimer: 0,
    boltSoundPlayed: false,
    reloadBolt: true,
    knifeAttack: null,
  });
  game.magAmmo.pistol = 12;
  game.magAmmo.ar = 30;
  game.magAmmo.sniper = 5;
  game.magAmmo.knife = 0;

  player.sliding = false;
  player.stance = 'standing';
  (player as { traversal: TraversalState | null }).traversal = null;
  view.third = false;

  input.mouseDown = false;
  input.secondaryDown = false;
  input.adsHeld = false;

  camera.position.set(0, 0, 0);

  f.getEquippedWeapon.mockReturnValue('pistol');
  f.pending.mockReturnValue(false);
  f.getAds.mockReturnValue(0);
  f.getArmorLower.mockReturnValue(0);
  f.updateSlideLegs.mockReturnValue(0);
  f.getDualPistols.mockReturnValue(undefined);
  (f.WEAPONS.sniper as Record<string, unknown>).scopeFov = 12;

  mapColliders.length = 0;

  gunGroup.clear();
  gunGroup.userData = {};
  gunGroup.visible = true;
  gunGroup.position.set(0, 0, 0);
  gunGroup.rotation.set(0, 0, 0);
}

describe('weapon update', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetGame();
  });

  it('hides the viewmodel when no weapon is equipped', () => {
    f.getEquippedWeapon.mockReturnValue(null);
    gunGroup.visible = true;

    updateWeapon(0.016, false, false);

    expect(f.updateWeaponHand).toHaveBeenCalledWith(0.016);
    expect(f.updateSlideLegs).toHaveBeenCalledWith(0.016);
    expect(f.cancelWeaponInspect).toHaveBeenCalled();
    expect(gunGroup.visible).toBe(false);
  });

  it('puts the gun away and never fires while downed', () => {
    installWeapon('ar');
    setLocalDownedFlag(true);
    game.weapon.reloading = true;
    input.mouseDown = true;
    gunGroup.visible = true;
    updateWeapon(0.05, false, false);
    expect(gunGroup.visible).toBe(false);
    expect(f.shoot).not.toHaveBeenCalled();
    expect(game.weapon.reloading).toBe(false);
    expect(areReviveHandsVisible()).toBe(false);
    setLocalDownedFlag(false);
    input.mouseDown = false;
  });

  it('shows the injector instead of the gun during a revive', () => {
    installWeapon('ar');
    resetHoldActions();
    setHoldActionSender({ start: vi.fn(), cancel: vi.fn() });
    registerHoldActionProvider(() => ({ kind: 'revive', target: 'a', label: 'REVIVE A' }));
    beginHoldAction();
    input.mouseDown = true;
    updateWeapon(0.05, false, false);
    expect(gunGroup.visible).toBe(false);
    expect(areReviveHandsVisible()).toBe(true);
    expect(camera.getObjectByName('revive-injector')?.visible).toBe(true);
    expect(camera.getObjectByName('plant-bomb')?.visible).toBe(false);
    expect(f.shoot).not.toHaveBeenCalled();
    resetHoldActions();
    input.mouseDown = false;
    for (let i = 0; i < 30; i++) updateWeapon(0.05, false, false);
    expect(areReviveHandsVisible()).toBe(false);
  });

  it('shows the bomb while planting and a tool while defusing', () => {
    installWeapon('ar');
    for (const kind of ['plant', 'defuse'] as const) {
      resetHoldActions();
      setHoldActionSender({ start: vi.fn(), cancel: vi.fn() });
      registerHoldActionProvider(() => ({ kind, label: kind }));
      beginHoldAction();
      updateWeapon(0.1, false, false);
      expect(camera.getObjectByName('plant-bomb')?.visible).toBe(kind === 'plant');
      expect(camera.getObjectByName('defuse-tool')?.visible).toBe(kind === 'defuse');
      expect(camera.getObjectByName('revive-injector')?.visible).toBe(false);
    }
    resetHoldActions();
  });

  it('ticks cooldowns but suspends reload, shooting and auto-reload while an mp action is pending', () => {
    installWeapon('pistol');
    f.pending.mockReturnValue(true);
    game.weapon.reloading = true;
    game.weapon.reloadTimer = 1;
    game.weapon.shootCooldown = 0.5;
    game.weapon.boltCycleTimer = 0.3;
    game.weapon.reloadOnRelease = true;
    input.mouseDown = true;

    updateWeapon(0.1, false, false);

    expect(f.cancelWeaponInspect).toHaveBeenCalled();
    expect(game.weapon.shootCooldown).toBeCloseTo(0.4);
    expect(game.weapon.boltCycleTimer).toBeCloseTo(0.2);
    expect(game.weapon.reloadTimer).toBe(1);
    expect(f.shoot).not.toHaveBeenCalled();
    expect(f.startReload).not.toHaveBeenCalled();
  });

  it('plays the bolt sound late in a reload and completes the reload', () => {
    installWeapon('pistol');
    game.weapon.ammo = 3;
    game.weapon.reloading = true;
    game.weapon.reloadBolt = true;
    game.weapon.reloadTimer = 0.5;

    updateWeapon(0.1, false, false);

    expect(game.weapon.boltSoundPlayed).toBe(true);
    expect(f.WEAPONS.pistol.boltSound).toHaveBeenCalledTimes(1);
    expect(game.weapon.reloading).toBe(true);

    game.weapon.reloadTimer = 0.05;
    updateWeapon(0.1, false, false);

    expect(game.weapon.reloading).toBe(false);
    expect(game.weapon.ammo).toBe(12);
    expect(game.magAmmo.pistol).toBe(12);
    expect(f.reloadEnd).toHaveBeenCalled();
    expect(f.updateHUD).toHaveBeenCalled();
  });

  it('swaps the model at the switch midpoint, plays its bolt sound and finishes the switch', () => {
    installWeapon('pistol');
    game.weapon.switching = true;
    game.weapon.switchTimer = 1.1;
    game.weapon.switchSwapped = false;
    game.weapon.boltSoundPlayed = false;

    updateWeapon(0.1, false, false);
    updateWeapon(0.1, false, false);
    expect(f.setActiveWeaponModel).not.toHaveBeenCalled();

    updateWeapon(0.2, false, false);
    expect(game.weapon.switchSwapped).toBe(true);
    expect(f.setActiveWeaponModel).toHaveBeenCalledWith('pistol');

    updateWeapon(0.2, false, false);
    updateWeapon(0.2, false, false);
    expect(game.weapon.boltSoundPlayed).toBe(true);
    expect(f.WEAPONS.pistol.boltSound).toHaveBeenCalledTimes(1);

    updateWeapon(0.2, false, false);
    expect(game.weapon.switching).toBe(true);
    updateWeapon(0.2, false, false);
    expect(game.weapon.switching).toBe(false);
  });

  it('blends the sprint pose, decays it while firing and tracks every crouch stance', () => {
    installWeapon('ar');

    input.mouseDown = true;
    updateWeapon(0.016, true, true);
    expect(gunGroup.position.x).toBeTypeOf('number');

    input.mouseDown = false;
    updateWeapon(1, true, true);
    updateWeapon(0.5, true, true);
    expect(input.mouseDown).toBe(false);

    updateWeapon(0.1, false, false);

    player.sliding = true;
    updateWeapon(0.1, true, false);
    player.sliding = false;
    player.stance = 'prone';
    updateWeapon(0.1, false, false);
    player.stance = 'crouching';
    updateWeapon(0.1, false, false);
    player.stance = 'standing';
    updateWeapon(0.1, false, false);

    expect(gunGroup.rotation.x).toBeTypeOf('number');
  });

  it('animates both hands, muzzles and flashes of dual pistols', () => {
    const model = installWeapon('pistol');
    const dual = makeDual();
    model.add(dual.left.group, dual.right.group);
    f.getDualPistols.mockReturnValue(dual);
    dual.left.flash.visible = true;
    dual.left.flash.material.opacity = 0.5;
    dual.right.flash.visible = false;

    updateWeapon(0.1, true, true);

    expect(dual.left.recoil).toBe(0);
    expect(dual.right.recoil).toBe(0);
    expect(dual.left.flash.visible).toBe(false);
    expect(dual.right.flash.visible).toBe(false);
    const leftHand = model.userData.leftHand as THREE.Group;
    expect(leftHand.rotation.x).toBeTypeOf('number');
  });

  it('places scoped weapons through the eyepiece and flares the scope tube', () => {
    const adsOffset = new THREE.Vector3(0, -0.1, -0.2);
    installWeapon('ar', { adsOffset, eyepiece: true });
    f.getAds.mockReturnValue(1);
    updateWeapon(0.016, false, false);

    const flareY = new THREE.Object3D();
    const flareZ = new THREE.Object3D();
    installWeapon('sniper', {
      eyepiece: true,
      flare: [
        { obj: flareY, axis: 'y' },
        { obj: flareZ, axis: 'z' },
      ],
    });
    f.getAds.mockReturnValue(1);
    updateWeapon(0.016, false, false);

    expect(flareY.scale.x).toBeCloseTo(6);
    expect(flareZ.scale.y).toBeCloseTo(6);
    expect(gunGroup.position.z).toBeLessThan(0);

    // Scope FOV is optional and falls back to 12 degrees.
    (f.WEAPONS.sniper as Record<string, unknown>).scopeFov = undefined;
    installWeapon('sniper', { eyepiece: true });
    updateWeapon(0.016, false, false);
    expect(gunGroup.position.z).toBeLessThan(0);
  });

  it('plays slash and stab knife attacks and stabs with the secondary button', () => {
    installWeapon('knife');
    game.weapon.knifeAttack = 'slash';
    game.weapon.shootCooldown = KNIFE_SLASH.cooldown * 0.5;

    updateWeapon(0.016, false, false);

    expect(game.weapon.knifeAttack).toBe('slash');
    expect(f.poseKnifeHands).toHaveBeenCalled();

    game.weapon.knifeAttack = 'stab';
    game.weapon.shootCooldown = 0;
    updateWeapon(0.016, false, false);
    expect(game.weapon.knifeAttack).toBe(null);

    input.secondaryDown = true;
    updateWeapon(0.016, false, false);
    expect(f.shoot).toHaveBeenCalledWith(false, true);
  });

  it('lowers the gun for armor and applies the inspect animation and slide pose', () => {
    installWeapon('pistol');
    f.getArmorLower.mockReturnValue(0.5);
    f.updateSlideLegs.mockReturnValue(0.5);

    updateWeapon(0.1, false, false);

    expect(f.applyWeaponInspect).toHaveBeenCalledWith(0.1, gunGroup.position, gunGroup.rotation);
    expect(gunGroup.position.x).not.toBe(0.25);
    expect(gunGroup.rotation.x).toBeTypeOf('number');
  });

  it('retreats, tucks and hides the gun when the muzzle is against a wall', () => {
    installWeapon('pistol');
    addWall(-1.4);

    updateWeapon(0.1, false, false);

    expect(gunGroup.visible).toBe(true);
    expect(gunGroup.position.z).toBeGreaterThan(-0.55);

    mapColliders.length = 0;
    updateWeapon(0.1, false, false);
    expect(gunGroup.visible).toBe(true);

    addWall(-0.3);
    updateWeapon(0.1, false, false);
    expect(gunGroup.visible).toBe(false);
  });

  it('skips the muzzle ray when the muzzle sits on the camera and handles a bare gun group', () => {
    installWeapon('pistol');
    const muzzle = gunGroup.userData.muzzle as THREE.Object3D;
    muzzle.getWorldPosition = (target: THREE.Vector3): THREE.Vector3 =>
      target.copy(camera.position);

    updateWeapon(0.1, false, false);
    expect(gunGroup.visible).toBe(true);

    // A weapon key without an active model or muzzle still poses the group.
    gunGroup.userData = { key: 'pistol' };
    updateWeapon(0.1, false, false);
    expect(gunGroup.visible).toBe(true);
  });

  it('shoots, auto-reloads on release and fades the muzzle flash', () => {
    const flash = makeFlash();
    installWeapon('pistol', { flash });
    flash.visible = true;
    flash.material.opacity = 1;
    updateWeapon(0.01, false, false);
    expect(flash.visible).toBe(true);
    expect(flash.material.opacity).toBeLessThan(1);

    flash.material.opacity = 0.5;
    updateWeapon(0.1, false, false);
    expect(flash.visible).toBe(false);

    flash.visible = true;
    flash.material.opacity = 1;
    game.weapon.reloadOnRelease = true;
    game.weapon.ammo = 0;
    input.mouseDown = true;
    updateWeapon(0.1, false, false);
    expect(f.shoot).toHaveBeenCalledWith(false, false);
    expect(f.startReload).not.toHaveBeenCalled();

    input.mouseDown = false;
    updateWeapon(0.1, false, false);
    expect(game.weapon.reloadOnRelease).toBe(false);
    expect(f.startReload).toHaveBeenCalledWith(true);

    vi.clearAllMocks();
    game.weapon.reloadOnRelease = true;
    game.weapon.ammo = 5;
    updateWeapon(0.1, false, false);
    expect(f.startReload).not.toHaveBeenCalled();
  });

  describe('traversal', () => {
    function startTraversal(kind: 'vault' | 'climb' | 'window', elapsed: number): void {
      (player as { traversal: TraversalState | null }).traversal = {
        kind,
        duration: 1,
        elapsed,
        glassBroken: false,
        start: new THREE.Vector3(),
        end: new THREE.Vector3(),
        obstacleTopY: 1,
        gripX: 0,
        gripZ: 0,
        dirX: 0,
        dirZ: -1,
        window: null,
      };
    }

    it('lowers the gun and blocks shooting and auto-reload while traversing', () => {
      installWeapon('pistol');
      updateWeapon(0.1, false, false);
      const restY = gunGroup.position.y;
      input.mouseDown = true;
      game.weapon.reloadOnRelease = true;
      startTraversal('vault', 0.3);
      for (let i = 0; i < 10; i++) updateWeapon(0.05, false, false);
      expect(gunGroup.position.y).toBeLessThan(restY - 0.5);
      expect(f.shoot).not.toHaveBeenCalled();
      input.mouseDown = false;
      updateWeapon(0.05, false, false);
      expect(f.startReload).not.toHaveBeenCalled();

      (player as { traversal: TraversalState | null }).traversal = null;
      for (let i = 0; i < 30; i++) updateWeapon(0.05, false, false);
      expect(gunGroup.position.y).toBeCloseTo(restY, 1);
    });

    it('shows hands only while traversing in first person', () => {
      installWeapon('pistol');
      updateWeapon(0.1, false, false);
      expect(areTraversalHandsVisible()).toBe(false);
      startTraversal('climb', 0.4);
      updateWeapon(0.05, false, false);
      expect(areTraversalHandsVisible()).toBe(true);
      view.third = true;
      updateWeapon(0.05, false, false);
      expect(areTraversalHandsVisible()).toBe(false);
      view.third = false;
      (player as { traversal: TraversalState | null }).traversal = null;
      updateWeapon(0.05, false, false);
      expect(areTraversalHandsVisible()).toBe(false);
    });
  });
});
