import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
vi.mock('./grenade-effects.ts', () => ({ isSmokeBetween: () => false }));

const h = vi.hoisted(() => ({
  raySet: vi.fn(),
  intersect: vi.fn((): Array<{ distance: number }> => []),
  enemyStep: vi.fn(),
  damageSound: vi.fn(),
  hud: vi.fn(),
  showDir: vi.fn(),
  collides: vi.fn(() => false),
  ground: vi.fn(() => 0),
  mapHalf: vi.fn(() => 50),
  blocks: vi.fn(() => false),
  endGame: vi.fn(),
  killEnemy: vi.fn(),
  setHitFlash: vi.fn(),
  selectMuzzle: vi.fn(),
  dualHand: vi.fn(() => 'right'),
  spawn: vi.fn(),
  solveArm: vi.fn(),
  lookQuat: vi.fn((_f: THREE.Vector3, out: THREE.Quaternion) => out),
  weaponSound: vi.fn(),
  dmgFlash: { style: { opacity: '0' } },
  enemies: [] as THREE.Group[],
  mapColliders: [] as THREE.Object3D[],
}));

vi.mock('../core/scene.ts', async () => {
  const THREE = await import('three');
  return { camera: new THREE.PerspectiveCamera() };
});
vi.mock('../core/raycaster.ts', () => ({
  raycaster: { set: h.raySet, far: 0, intersectObjects: h.intersect },
}));
vi.mock('../entities/player.ts', async () => {
  const THREE = await import('three');
  return {
    player: {
      pos: new THREE.Vector3(),
      hp: 100,
      maxHp: 100,
      armor: 0,
      maxArmor: 100,
      yaw: 0,
      stance: 'standing',
      stanceHeight: 1.6,
      radius: 0.4,
    },
  };
});
vi.mock('../entities/enemies.ts', () => ({ enemies: h.enemies, spawnEnemies: h.spawn }));
vi.mock('../state.ts', () => ({ game: { score: 0 } }));
vi.mock('../audio/sounds.ts', () => ({
  sounds: { enemyStep: h.enemyStep, damage: h.damageSound },
}));
vi.mock('../ui/hud.ts', () => ({
  updateHUD: h.hud,
  dmgFlashEl: h.dmgFlash,
  showDamageDirection: h.showDir,
}));
vi.mock('../world/collision.ts', () => ({
  collidesWithWall: h.collides,
  getGroundHeight: h.ground,
}));
vi.mock('../world/map.ts', () => ({ getMapHalf: h.mapHalf, mapColliders: h.mapColliders }));
vi.mock('../world/character-collision.ts', () => ({ blocksCharacterMove: h.blocks }));
vi.mock('./game-flow.ts', () => ({ endGame: h.endGame }));
vi.mock('./corpses.ts', () => ({ killEnemy: h.killEnemy }));
vi.mock('./enemy-rig.ts', () => ({ solveArm: h.solveArm, lookQuat: h.lookQuat }));
vi.mock('../weapons/definitions.ts', () => ({
  WEAPONS: {
    ar: {
      magSize: 30,
      hipSpread: 0.1,
      damage: 20,
      pellets: 0,
      fireRate: 0.1,
      reloadTime: 2,
      sound: h.weaponSound,
    },
    elites: {
      magSize: 12,
      hipSpread: 0.05,
      damage: 25,
      pellets: 7,
      fireRate: 0.25,
      reloadTime: 2,
      sound: h.weaponSound,
    },
  },
}));
vi.mock('../weapons/catalog.ts', () => ({
  FIREARM_CATALOG: { ar: { category: 'Rifles' }, elites: { category: 'Pistols' } },
}));
vi.mock('../models/weapons/firearms.ts', () => ({ selectWorldPistolMuzzle: h.selectMuzzle }));
vi.mock('../weapons/inventory.ts', () => ({ getDualPistolHand: h.dualHand }));
vi.mock('../models/characters/enemy.ts', () => ({
  setEnemyHitFlash: h.setHitFlash,
  LEG: { hipX: 0.11, hipY: 0.94, thigh: 0.46, shin: 0.42, ankleY: 0.06 },
  ARM: { upper: 0.3, fore: 0.3 },
}));

import { player } from '../entities/player.ts';
import { enemies } from '../entities/enemies.ts';
import { game } from '../state.ts';
import {
  alertEnemiesNear,
  alertEnemy,
  animateWalk,
  enemyShoot,
  hasClearShot,
  poseUpper,
  triggerShotFx,
  updateEnemies,
} from './enemy-ai.ts';

const randomSpy = vi.spyOn(Math, 'random');

function makeEnemy(over: Record<string, unknown> = {}): THREE.Group {
  const part = (): THREE.Object3D => new THREE.Object3D();
  const group = (): THREE.Group => new THREE.Group();
  const eyeMat = new THREE.MeshBasicMaterial();
  const eye = new THREE.Mesh(new THREE.BufferGeometry(), eyeMat);
  const e = new THREE.Group();
  e.userData = {
    hp: 100,
    maxHp: 100,
    armor: 0,
    maxArmor: 50,
    speed: 2,
    shootTimer: 10,
    ammo: 10,
    weapon: 'ar',
    walkPhase: 0,
    walkW: 0,
    radius: 0.5,
    stepTimer: 0,
    baseY: 0,
    hitFlash: 0,
    alert: false,
    awareness: 0,
    canSee: false,
    losT: 99,
    lostT: 0,
    lastSeen: new THREE.Vector3(),
    idleT: 5,
    idleWalk: false,
    wanderYaw: 0,
    lookPhase: 0,
    aimBlend: 0,
    sinceShot: 99,
    recoilT: 0,
    flashT: 0,
    holdT: 0,
    engaged: false,
    headYaw: 0,
    headPitch: 0,
    hips: group(),
    upper: group(),
    head: group(),
    legL: group(),
    legR: group(),
    kneeL: group(),
    kneeR: group(),
    footL: group(),
    footR: group(),
    armL: group(),
    armR: group(),
    elbowL: group(),
    elbowR: group(),
    handL: part(),
    handR: part(),
    gun: group(),
    gripR: part(),
    gripL: part(),
    stockPoint: part(),
    muzzle: part(),
    muzzleFlash: group(),
    eyes: [eye],
    ...over,
  };
  return e;
}

function addEnemy(over: Record<string, unknown> = {}): THREE.Group {
  const e = makeEnemy(over);
  h.enemies.push(e);
  return e;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  h.enemies.length = 0;
  h.mapColliders.length = 0;
  h.intersect.mockReturnValue([]);
  h.collides.mockReturnValue(false);
  h.ground.mockReturnValue(0);
  h.mapHalf.mockReturnValue(50);
  h.blocks.mockReturnValue(false);
  h.dualHand.mockReturnValue('right');
  h.lookQuat.mockImplementation((_f, out) => out);
  h.dmgFlash.style.opacity = '0';
  player.pos.set(0, 1.6, 0);
  player.pos.set(0, 0, 0);
  player.hp = 100;
  player.armor = 0;
  player.yaw = 0;
  player.stance = 'standing';
  player.stanceHeight = 1.6;
  player.radius = 0.4;
  game.score = 0;
  randomSpy.mockReset();
  randomSpy.mockReturnValue(0.5);
});

afterEach(() => {
  vi.useRealTimers();
});

describe('animateWalk', () => {
  it('clamps an overextended stance leg and stays quiet while standing', () => {
    const e = makeEnemy({ aimBlend: 1, walkW: 0, walkPhase: 0, stepIdx: 0 });
    animateWalk(e, 0.016, 0, 5);
    expect(e.userData.hips.position.y).toBeCloseTo(0, 5);
    expect(e.userData.stepIdx).toBe(0);
    expect(h.enemyStep).not.toHaveBeenCalled();
  });

  it('emits a footstep when crossing a half walk cycle near the player', () => {
    const e = makeEnemy({
      aimBlend: 0,
      walkW: 1,
      walkPhase: Math.PI - 0.01,
      stepIdx: 0,
    });
    animateWalk(e, 0.016, 3, 5);
    expect(e.userData.stepIdx).toBe(1);
    expect(h.enemyStep).toHaveBeenCalledOnce();
  });

  it('hears a walker well beyond the old range', () => {
    const e = makeEnemy({
      aimBlend: 0,
      walkW: 1,
      walkPhase: Math.PI - 0.01,
      stepIdx: 0,
    });
    animateWalk(e, 0.016, 3, 40);
    expect(e.userData.stepIdx).toBe(1);
    expect(h.enemyStep).toHaveBeenCalledOnce();
  });

  it('silences footsteps for a walker outside hearing range but still advances the cycle', () => {
    const e = makeEnemy({
      aimBlend: 0,
      walkW: 1,
      walkPhase: Math.PI - 0.01,
      stepIdx: 0,
    });
    animateWalk(e, 0.016, 3, 80);
    expect(e.userData.stepIdx).toBe(1);
    expect(h.enemyStep).not.toHaveBeenCalled();
  });
});

describe('poseUpper', () => {
  it('poses the torso, head, rifle and both arms', () => {
    const e = makeEnemy({ aimBlend: 1, walkW: 1, walkPhase: 1.2, recoilT: 0.06 });
    e.userData.stockPoint.position.set(0, 0, 0.4);
    poseUpper(e, 0.016, new THREE.Vector3(0, 1.6, 5));
    expect(h.solveArm).toHaveBeenCalledTimes(2);
    expect(h.solveArm.mock.calls[0]).toHaveLength(8);
  });

  it('applies the knife reach grip offsets', () => {
    const e = makeEnemy({ aimBlend: 0.4, walkW: 0.5, walkPhase: 0.4 });
    poseUpper(e, 0.016, new THREE.Vector3(1, 1.6, 4), 0.5);
    expect(h.solveArm).toHaveBeenCalledTimes(2);
  });

  it('leans the torso about the waist instead of the ground when given a pivot', () => {
    const e = makeEnemy({ aimBlend: 0, walkW: 0, walkPhase: 0 });
    const upper = e.userData.upper as THREE.Group;
    const waist = (): THREE.Vector3 => new THREE.Vector3(0, 0.92, 0).applyMatrix4(upper.matrix);

    poseUpper(e, 0.016, new THREE.Vector3(0, 1.6, 5), undefined, { torsoPitch: 0.4 });
    expect(waist().z).toBeGreaterThan(0.3); // pivoting at the feet slides the waist forward

    poseUpper(e, 0.016, new THREE.Vector3(0, 1.6, 5), undefined, {
      torsoPitch: 0.4,
      torsoRoll: 0.1,
      torsoPivotY: 0.92,
      torsoBaseY: -0.05,
    });
    const w = waist();
    expect(w.x).toBeCloseTo(0, 5);
    expect(w.y).toBeCloseTo(0.87, 5);
    expect(w.z).toBeCloseTo(0, 5);
  });
});

describe('hasClearShot', () => {
  it('reports clear, blocked and out-of-range wall hits', () => {
    const e = makeEnemy();
    player.pos.set(0, 1.6, 10);
    h.intersect.mockReturnValue([]);
    expect(hasClearShot(e)).toBe(true);
    h.intersect.mockReturnValue([{ distance: 1 }]);
    expect(hasClearShot(e)).toBe(false);
    h.intersect.mockReturnValue([{ distance: 20 }]);
    expect(hasClearShot(e)).toBe(true);
  });
});

describe('triggerShotFx', () => {
  it('starts recoil, flash and records the shot time', () => {
    const e = makeEnemy();
    triggerShotFx(e);
    expect(e.userData.sinceShot).toBe(0);
    expect(e.userData.recoilT).toBeCloseTo(0.12);
    expect(e.userData.flashT).toBeCloseTo(0.06);
    expect(e.userData.lastShotAt).toBeTypeOf('number');
  });
});

describe('enemyShoot', () => {
  it('reloads an empty magazine, hits the player and starts the damage flash', () => {
    const e = makeEnemy({ ammo: 0 });
    player.pos.set(0, 1.2, 10);
    h.intersect.mockReturnValue([]);
    player.hp = 100;
    enemyShoot(e);
    expect(e.userData.ammo).toBe(29);
    expect(h.weaponSound).toHaveBeenCalledOnce();
    expect(h.damageSound).toHaveBeenCalledOnce();
    expect(h.showDir).toHaveBeenCalledOnce();
    expect(h.hud).toHaveBeenCalledOnce();
    expect(player.hp).toBeLessThan(100);
    expect(h.dmgFlash.style.opacity).toBe('1');
    vi.advanceTimersByTime(120);
    expect(h.dmgFlash.style.opacity).toBe('0');
  });

  it('ends the game when the shot kills the player', () => {
    const e = makeEnemy({ ammo: 2 });
    player.pos.set(0, 1.2, 10);
    h.intersect.mockReturnValue([]);
    player.hp = 1;
    enemyShoot(e);
    expect(player.hp).toBe(0);
    expect(h.endGame).toHaveBeenCalledOnce();
  });

  it('switches the dual pistol muzzle hand for elite bots', () => {
    const e = makeEnemy({ ammo: 5, weapon: 'elites' });
    player.pos.set(0, 1.2, 10);
    h.intersect.mockReturnValue([]);
    h.dualHand.mockReturnValue('left');
    enemyShoot(e);
    expect(h.selectMuzzle).toHaveBeenCalledWith(e.userData.gun, 'left');
    expect(e.userData.ammo).toBe(4);
  });

  it('stops the shot at a wall', () => {
    const e = makeEnemy({ ammo: 3 });
    player.pos.set(0, 1.2, 10);
    h.intersect.mockReturnValue([{ distance: 1 }]);
    player.hp = 100;
    enemyShoot(e);
    expect(h.weaponSound).toHaveBeenCalledOnce();
    expect(player.hp).toBe(100);
    expect(h.damageSound).not.toHaveBeenCalled();
  });

  it('misses when the spread pushes the line away from the player', () => {
    const e = makeEnemy({ ammo: 3 });
    player.pos.set(0, 1.2, 10);
    h.intersect.mockReturnValue([]);
    randomSpy.mockReturnValue(0);
    player.hp = 100;
    enemyShoot(e);
    expect(player.hp).toBe(100);
    expect(h.damageSound).not.toHaveBeenCalled();
  });
});

describe('alerting', () => {
  it('alerts a living enemy with a reaction delay and records the player position', () => {
    const e = makeEnemy({ shootTimer: 0 });
    player.pos.set(1, 1.6, 2);
    alertEnemy(e);
    expect(e.userData.alert).toBe(true);
    expect(e.userData.awareness).toBe(1);
    expect(e.userData.canSee).toBe(true);
    expect(e.userData.shootTimer).toBeCloseTo(0.75, 5);
    expect(e.userData.lastSeen.toArray()).toEqual([1, 1.6, 2]);
  });

  it('ignores dead enemies and keeps the timer of an already alert enemy', () => {
    const dead = makeEnemy({ dead: true });
    alertEnemy(dead);
    expect(dead.userData.alert).toBe(false);

    const e = makeEnemy({ alert: true, shootTimer: 5 });
    alertEnemy(e);
    expect(e.userData.shootTimer).toBe(5);
  });

  it('alerts only enemies within the noise radius', () => {
    const inside = makeEnemy();
    inside.position.set(0, 0, 3);
    const outside = makeEnemy();
    outside.position.set(0, 0, 30);
    h.enemies.push(inside, outside);
    alertEnemiesNear(new THREE.Vector3(0, 0, 0), 10);
    expect(inside.userData.alert).toBe(true);
    expect(outside.userData.alert).toBe(false);
  });
});

describe('updateEnemies perception', () => {
  it('fills awareness and alerts when the player is in view', () => {
    const e = addEnemy({ losT: 0 });
    player.pos.set(0, 1.6, 4);
    h.intersect.mockReturnValue([]);
    updateEnemies(0.5);
    expect(e.userData.canSee).toBe(true);
    expect(e.userData.awareness).toBe(1);
    expect(e.userData.alert).toBe(true);
    expect(e.userData.lastSeen.toArray()).toEqual([0, 1.6, 4]);
  });

  it('keeps tracking the player while alerted and visible', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99, lostT: 3 });
    player.pos.set(0, 1.6, 8);
    updateEnemies(0.1);
    expect(e.userData.lastSeen.toArray()).toEqual([0, 1.6, 8]);
    expect(e.userData.lostT).toBe(0);
  });

  it('gives up searching after losing sight for long enough', () => {
    const e = addEnemy({ alert: true, canSee: false, losT: 99, lostT: 0, awareness: 0.4 });
    player.pos.set(0, 1.6, 8);
    updateEnemies(13);
    expect(e.userData.alert).toBe(false);
    expect(e.userData.awareness).toBe(0);
    expect(e.userData.idleWalk).toBe(true);
  });

  it('decays partial awareness when the player is out of range', () => {
    const e = addEnemy({ losT: 0, awareness: 0.5 });
    player.pos.set(0, 1.6, 30);
    updateEnemies(0.5);
    expect(e.userData.canSee).toBe(false);
    expect(e.userData.awareness).toBeCloseTo(0.3, 5);
  });

  it('does not notice a player outside the view cone', () => {
    const e = addEnemy({ losT: 0 });
    e.rotation.y = 0;
    player.pos.set(0, 1.6, -10);
    updateEnemies(0.5);
    expect(e.userData.canSee).toBe(false);
    expect(e.userData.awareness).toBe(0);
  });

  it('fails line of sight through a wall', () => {
    const e = addEnemy({ losT: 0 });
    player.pos.set(0, 1.6, 10);
    h.intersect.mockReturnValue([{ distance: 0.5 }]);
    updateEnemies(0.5);
    expect(e.userData.canSee).toBe(false);
  });

  it('builds awareness slowly without spotting the player yet', () => {
    const e = addEnemy({ losT: 0, awareness: 0.1 });
    player.pos.set(0, 1.6, 20);
    h.intersect.mockReturnValue([]);
    updateEnemies(0.1);
    expect(e.userData.canSee).toBe(true);
    expect(e.userData.alert).toBe(false);
    expect(e.userData.awareness).toBeLessThan(1);
  });
});

describe('updateEnemies combat steering', () => {
  it('wraps a positive turn difference larger than a half turn', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99 });
    e.rotation.y = -3;
    player.pos.set(Math.sin(3) * 10, 1.6, Math.cos(3) * 10);
    updateEnemies(0.01);
    expect(e.rotation.y).not.toBe(-3);
  });

  it('wraps a negative turn difference smaller than a half turn', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99 });
    e.rotation.y = 3;
    player.pos.set(Math.sin(-3) * 10, 1.6, Math.cos(-3) * 10);
    updateEnemies(0.01);
    expect(e.rotation.y).not.toBe(3);
  });

  it('resets an old hold and advances on a distant visible player', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99, engaged: true, holdT: 0 });
    player.pos.set(0, 1.6, 15);
    updateEnemies(0.1);
    expect(e.userData.engaged).toBe(false);
    expect(e.position.z).toBeGreaterThan(0);
  });

  it('stops to hold and shoot inside hold range', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99, engaged: false, holdT: 0 });
    player.pos.set(0, 1.6, 5);
    updateEnemies(0.1);
    expect(e.userData.engaged).toBe(true);
    expect(e.userData.holdT).toBeCloseTo(0.8, 5);
    expect(e.position.z).toBe(0);
  });

  it('searches toward the last seen position when sight is lost', () => {
    const e = addEnemy({
      alert: true,
      canSee: false,
      losT: 99,
      lostT: 0,
      engaged: true,
      holdT: 2,
      lastSeen: new THREE.Vector3(0, 0, 10),
    });
    player.pos.set(0, 1.6, 5);
    updateEnemies(0.1);
    expect(e.userData.engaged).toBe(false);
    expect(e.userData.holdT).toBe(0);
    expect(e.position.z).toBeGreaterThan(0);
  });

  it('holds position when already at the last seen spot', () => {
    const e = addEnemy({
      alert: true,
      canSee: false,
      losT: 99,
      trackT: 99,
      lastSeen: new THREE.Vector3(0, 0, 0.5),
    });
    player.pos.set(0, 1.6, 5);
    updateEnemies(0.1);
    expect(e.position.x).toBe(0);
    expect(e.position.z).toBe(0);
  });

  it('slides along an obstacle and considers prone players and other bots', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99, engaged: true, holdT: 0 });
    const other = makeEnemy({ losT: 99, idleT: 5 });
    other.position.set(5, 0, 5);
    const dead = makeEnemy({ losT: 99, idleT: 5, dead: true });
    dead.position.set(-5, 0, -5);
    h.enemies.push(other, dead);
    player.pos.set(0, 1.6, 15);
    player.stance = 'prone';
    player.stanceHeight = 0.6;
    let call = 0;
    h.collides.mockImplementation(() => {
      call += 1;
      return call === 1;
    });
    updateEnemies(0.1);
    expect(e.position.x).toBe(0);
    expect(e.position.z).toBeGreaterThan(0);
  });
});

describe('updateEnemies idle behaviour', () => {
  it('wanders slowly when the path is clear', () => {
    const e = addEnemy({ losT: 99, idleT: 0, idleWalk: false });
    player.pos.set(0, 1.6, -10);
    updateEnemies(0.5);
    expect(e.position.z).toBeGreaterThan(0);
  });

  it('turns away and stops when the idle walk is blocked', () => {
    const e = addEnemy({ losT: 99, idleT: 0, idleWalk: false });
    e.rotation.y = 0.1;
    player.pos.set(0, 1.6, -10);
    h.blocks.mockReturnValue(true);
    updateEnemies(0.5);
    expect(e.userData.idleWalk).toBe(false);
    expect(e.userData.idleT).toBeCloseTo(0.7, 5);
  });
});

describe('updateEnemies gravity', () => {
  it('falls and snaps onto the ground', () => {
    const e = addEnemy({ losT: 99, idleT: 5 });
    e.position.y = 0.1;
    updateEnemies(0.1);
    expect(e.position.y).toBe(0);
    expect(e.userData.velY).toBe(0);
  });

  it('keeps falling while still above the ground', () => {
    const e = addEnemy({ losT: 99, idleT: 5 });
    e.position.y = 2;
    updateEnemies(0.1);
    expect(e.position.y).toBeCloseTo(1.8, 5);
    expect(e.userData.velY).toBeCloseTo(-2, 5);
  });

  it('handles a zero-length frame', () => {
    const e = addEnemy({ losT: 99, idleT: 5 });
    updateEnemies(0);
    expect(e.position.x).toBe(0);
    expect(e.position.z).toBe(0);
  });
});

describe('updateEnemies shooting and contact', () => {
  it('fires while engaged, flashes the muzzle and resets the eye glow', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99, shootTimer: 0, ammo: 5 });
    player.pos.set(0, 1.6, 8);
    h.intersect.mockReturnValue([]);
    updateEnemies(0.1);
    expect(h.weaponSound).toHaveBeenCalledOnce();
    // Full-auto rifle: mid-burst, the next round follows at the cyclic rate.
    expect(e.userData.burstLeft).toBeGreaterThanOrEqual(2);
    expect(e.userData.shootTimer).toBeCloseTo(0.11, 5);
    expect(e.userData.muzzleFlash.visible).toBe(true);
    expect(e.userData.muzzleFlash.scale.x).toBeGreaterThanOrEqual(0.8);
    const eye = e.userData.eyes[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(eye.material.color.getHex()).toBe(0xff8800);
    vi.advanceTimersByTime(150);
    expect(eye.material.color.getHex()).toBe(0xff2020);
  });

  it('fires semi-auto weapons one shot per pull', () => {
    const e = addEnemy({
      alert: true,
      canSee: true,
      losT: 99,
      shootTimer: 0,
      ammo: 5,
      weapon: 'elites',
    });
    player.pos.set(0, 1.6, 8);
    h.intersect.mockReturnValue([]);
    updateEnemies(0.1);
    expect(h.weaponSound).toHaveBeenCalledOnce();
    expect(e.userData.burstLeft ?? 0).toBe(0);
    expect(e.userData.shootTimer).toBeGreaterThanOrEqual(0.2);
  });

  it('sprints toward a distant target and does not fire while sprinting', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99, shootTimer: 0 });
    player.pos.set(0, 1.6, 17);
    h.intersect.mockReturnValue([]);
    updateEnemies(0.1);
    expect(e.userData.sprinting).toBe(true);
    expect(h.weaponSound).not.toHaveBeenCalled();
    expect(e.position.z).toBeGreaterThan(0);
  });

  it('jumps when stuck behind an obstacle', () => {
    h.collides.mockReturnValue(true);
    const e = addEnemy({ alert: true, canSee: true, losT: 99, stuckT: 1, jumpCd: 0 });
    player.pos.set(0, 1.6, 17);
    updateEnemies(0.1);
    expect(e.userData.steerT).toBeGreaterThan(0);
    expect(e.position.y).toBeGreaterThan(0);
  });

  it('damages the player on contact and can end the game', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99 });
    player.pos.set(0, 1.6, 1);
    player.hp = 5;
    updateEnemies(0.1);
    expect(player.hp).toBe(0);
    expect(h.showDir).toHaveBeenCalledWith(e.position);
    expect(h.endGame).toHaveBeenCalledOnce();
    expect(h.dmgFlash.style.opacity).toBe('0.7');
    vi.advanceTimersByTime(80);
    expect(h.dmgFlash.style.opacity).toBe('0');
  });

  it('damages but does not end the game on a non-lethal contact', () => {
    addEnemy({ alert: true, canSee: true, losT: 99 });
    player.pos.set(0, 1.6, 1);
    player.hp = 100;
    updateEnemies(0.1);
    expect(player.hp).toBeCloseTo(94, 5);
    expect(h.endGame).not.toHaveBeenCalled();
  });

  it('lets the player armor soak contact damage before hp', () => {
    addEnemy({ alert: true, canSee: true, losT: 99 });
    player.pos.set(0, 1.6, 1);
    player.hp = 100;
    player.armor = 50;
    updateEnemies(0.1);
    expect(player.armor).toBeCloseTo(44, 5);
    expect(player.hp).toBe(100);
  });

  it('leaves the eye glow alone when the enemy dies before it resets', () => {
    const e = addEnemy({ alert: true, canSee: true, losT: 99, shootTimer: 0, ammo: 5 });
    player.pos.set(0, 1.6, 8);
    h.intersect.mockReturnValue([]);
    updateEnemies(0.1);
    const eye = e.userData.eyes[0] as THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
    expect(eye.material.color.getHex()).toBe(0xff8800);
    e.userData.dead = true;
    vi.advanceTimersByTime(150);
    expect(eye.material.color.getHex()).toBe(0xff8800);
  });
});

describe('updateEnemies damage and death', () => {
  it('fades the enemy hit flash over time', () => {
    const e = addEnemy({ losT: 99, idleT: 5, hitFlash: 0.05 });
    updateEnemies(0.1);
    expect(h.setHitFlash).toHaveBeenCalledWith(e, 0);
    expect(e.userData.hitFlash).toBeCloseTo(-0.05, 5);
  });

  it('kills an enemy, scores and respawns when the last one dies', () => {
    const e = addEnemy({ losT: 99, idleT: 5, hp: 0 });
    updateEnemies(0.1);
    expect(h.killEnemy).toHaveBeenCalledWith(e);
    expect(enemies).toHaveLength(0);
    expect(game.score).toBe(25);
    expect(h.hud).toHaveBeenCalled();
    vi.advanceTimersByTime(600);
    expect(h.spawn).toHaveBeenCalledOnce();
  });

  it('handles an enemy that a killer already removed from the list', () => {
    h.killEnemy.mockImplementationOnce((en: THREE.Group) => {
      const idx = h.enemies.indexOf(en);
      if (idx !== -1) h.enemies.splice(idx, 1);
    });
    addEnemy({ losT: 99, idleT: 5, hp: 0 });
    updateEnemies(0.1);
    expect(enemies).toHaveLength(0);
    expect(game.score).toBe(25);
    vi.advanceTimersByTime(600);
    expect(h.spawn).toHaveBeenCalledOnce();
  });

  it('does not schedule a respawn while other enemies remain', () => {
    const dying = addEnemy({ losT: 99, idleT: 5, hp: 0 });
    const alive = addEnemy({ losT: 99, idleT: 5 });
    updateEnemies(0.1);
    expect(dying.userData.hp).toBe(0);
    expect(enemies).toHaveLength(1);
    expect(enemies[0]).toBe(alive);
    expect(game.score).toBe(25);
    vi.advanceTimersByTime(600);
    expect(h.spawn).not.toHaveBeenCalled();
  });
});
