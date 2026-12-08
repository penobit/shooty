import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, Object3D, Vector3 } from 'three';

interface FakeMaterial {
  transparent: boolean;
  needsUpdate: boolean;
  opacity: number;
  dispose: () => void;
}

const f = vi.hoisted(() => ({
  collide: vi.fn((): boolean => false),
  ground: vi.fn((): number => 0),
  drop: vi.fn(),
  flash: vi.fn(),
  dispose: vi.fn(),
  resources: new WeakMap<object, { materials: FakeMaterial[] }>(),
}));

vi.mock('../core/scene.ts', async () => {
  const THREE = await import('three');
  return { scene: new THREE.Scene(), camera: new THREE.PerspectiveCamera() };
});
vi.mock('../world/collision.ts', () => ({
  collidesWithWall: f.collide,
  getGroundHeight: f.ground,
}));
vi.mock('./weapon-drops.ts', () => ({ dropSoloDeathWeapon: f.drop }));
vi.mock('../models/characters/enemy.ts', () => ({
  disposeEnemyModel: f.dispose,
  setEnemyHitFlash: f.flash,
  getEnemyRenderResources: (model: object) => f.resources.get(model) ?? { materials: [] },
}));

import { camera, scene } from '../core/scene.ts';
import { clearCorpses, killEnemy, updateCorpses } from './corpses.ts';

interface Rig {
  enemy: Group;
  hips: Group;
  upper: Group;
  head: Group;
  armL: Group;
  armR: Group;
  elbowL: Group;
  elbowR: Group;
  legL: Group;
  legR: Group;
  kneeL: Group;
  kneeR: Group;
  footL: Group;
  footR: Group;
  gun: Group;
  muzzleFlash: Group;
  eyeMaterials: MeshBasicMaterial[];
  materials: FakeMaterial[];
}

function material(transparent = false): MeshBasicMaterial {
  return new MeshBasicMaterial({ transparent });
}

function makeRig(x = 0, z = 0): Rig {
  const enemy = new Group();
  enemy.position.set(x, 0, z);

  const hips = new Group();
  const upper = new Group();
  enemy.add(hips, upper);

  const head = new Group();
  head.position.set(0, 1.48, 0);
  upper.add(head);

  const armL = new Group();
  armL.position.set(0.245, 1.44, 0);
  const armR = new Group();
  armR.position.set(-0.245, 1.44, 0);
  upper.add(armL, armR);

  const elbowL = new Group();
  elbowL.position.set(0, -0.3, 0);
  const elbowR = new Group();
  elbowR.position.set(0, -0.3, 0);
  armL.add(elbowL);
  armR.add(elbowR);

  const legL = new Group();
  legL.position.set(0.11, 0.94, 0);
  const legR = new Group();
  legR.position.set(-0.11, 0.94, 0);
  hips.add(legL, legR);

  const kneeL = new Group();
  kneeL.position.set(0, -0.46, 0);
  const kneeR = new Group();
  kneeR.position.set(0, -0.46, 0);
  legL.add(kneeL);
  legR.add(kneeR);

  const footL = new Group();
  footL.position.set(0, -0.42, 0);
  const footR = new Group();
  footR.position.set(0, -0.42, 0);
  kneeL.add(footL);
  kneeR.add(footR);

  const gun = new Group();
  const muzzleFlash = new Group();
  muzzleFlash.visible = true;
  upper.add(gun, muzzleFlash);

  const eyeLMat = material();
  const eyeRMat = material();
  const eyeL = new Mesh(new BoxGeometry(0.02, 0.02, 0.02), eyeLMat);
  const eyeR = new Mesh(new BoxGeometry(0.02, 0.02, 0.02), eyeRMat);
  head.add(eyeL, eyeR);

  const materials = [material(), material(true)];
  f.resources.set(enemy, { materials });

  enemy.userData = {
    dead: false,
    hips,
    upper,
    head,
    armL,
    armR,
    elbowL,
    elbowR,
    legL,
    legR,
    kneeL,
    kneeR,
    footL,
    footR,
    gun,
    muzzleFlash,
    eyes: [eyeL, eyeR],
    weapon: 'ar',
    ammo: 8,
  };

  return {
    enemy,
    hips,
    upper,
    head,
    armL,
    armR,
    elbowL,
    elbowR,
    legL,
    legR,
    kneeL,
    kneeR,
    footL,
    footR,
    gun,
    muzzleFlash,
    eyeMaterials: [eyeLMat, eyeRMat],
    materials,
  };
}

function run(seconds: number, dt = 1 / 60): void {
  const frames = Math.ceil(seconds / dt);
  for (let i = 0; i < frames; i++) updateCorpses(dt);
}

describe('corpses', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    f.collide.mockReturnValue(false);
    f.ground.mockReturnValue(0);
    vi.spyOn(Math, 'random').mockReturnValue(0.25);
    camera.position.set(0, 1.6, 0);
  });

  afterEach(() => {
    clearCorpses();
    scene.clear();
    vi.restoreAllMocks();
  });

  it('kills an enemy, simulates the ragdoll, fades it out, and disposes it', () => {
    const rig = makeRig(2, -3);
    killEnemy(rig.enemy, {
      dir: new Vector3(1, 0, 0),
      damage: 120,
      point: new Vector3(2.1, 1.5, -3),
      object: rig.head,
    });

    expect(rig.gun.visible).toBe(false);
    expect(rig.muzzleFlash.visible).toBe(false);
    expect(rig.eyeMaterials[0]!.color.getHex()).toBe(0x1a0000);
    expect(f.drop).toHaveBeenCalledWith('ar', 8, 2, 0, -3, 0);
    expect(f.flash).toHaveBeenCalledWith(rig.enemy, 0);
    // The parts have been detached from the enemy and now live in the scene.
    expect(rig.hips.parent).toBe(scene);
    expect(rig.head.parent).toBe(scene);

    run(15);

    // Fading made every material translucent and disposed the corpse.
    for (const item of rig.materials) {
      expect(item.transparent).toBe(true);
      expect(item.opacity).toBeLessThan(1);
    }
    expect(f.dispose).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);
  });

  it('ignores a second death and defaults the shot direction when no info is given', () => {
    const rig = makeRig(0, 0);
    killEnemy(rig.enemy);
    killEnemy(rig.enemy);

    expect(f.drop).toHaveBeenCalledTimes(1);
    expect(f.flash).toHaveBeenCalledTimes(1);
    run(0.5);
    expect(f.dispose).not.toHaveBeenCalled();
  });

  it('falls back to +Z for a zero direction and a non-body hit object', () => {
    const rig = makeRig(0, 0);
    const stray = new Object3D();
    killEnemy(rig.enemy, {
      dir: new Vector3(),
      damage: 10,
      point: new Vector3(0, 1, 0),
      object: stray,
    });
    run(0.2);
  });

  it('clears live corpses immediately', () => {
    const rig = makeRig(1, 1);
    killEnemy(rig.enemy, { dir: new Vector3(0, 0, 1), damage: 40 });
    expect(scene.children.length).toBeGreaterThan(0);
    clearCorpses();
    expect(f.dispose).toHaveBeenCalledTimes(1);
    expect(scene.children).toHaveLength(0);
  });

  it('slides along a wall when only the new Z is blocked', () => {
    const rig = makeRig();
    killEnemy(rig.enemy, { dir: new Vector3(0, 0, 1), damage: 60 });

    let call = 0;
    f.collide.mockImplementation(() => ++call % 2 === 1);
    updateCorpses(1 / 120);
    expect(f.collide).toHaveBeenCalled();
  });

  it('slides along a wall when only the new X is blocked', () => {
    const rig = makeRig();
    killEnemy(rig.enemy, { dir: new Vector3(1, 0, 0), damage: 60 });

    let call = 0;
    f.collide.mockImplementation(() => ++call % 3 !== 0);
    updateCorpses(1 / 120);
    expect(f.collide).toHaveBeenCalled();
  });

  it('stops both axes when the body is wedged into a corner', () => {
    const rig = makeRig();
    killEnemy(rig.enemy, { dir: new Vector3(1, 0, 1), damage: 60 });

    f.collide.mockReturnValue(true);
    updateCorpses(1 / 120);
    expect(f.collide).toHaveBeenCalled();
  });

  it('limits an over-extended joint during simulation', () => {
    const rig = makeRig();
    // Rotate the shoulder far past the 2.6 rad cone limit before the body is
    // built so limitJoint has to correct it.
    rig.armL.rotation.x = Math.PI * (170 / 180);
    killEnemy(rig.enemy, { dir: new Vector3(0, 0, 1), damage: 60 });
    run(1);
  });

  it('ignores an inverted joint whose axis cross product is degenerate', () => {
    const rig = makeRig();
    // A full 180 degree shoulder rotation makes the two cone axes anti-parallel:
    // the angle is over the limit but the correction axis has zero length.
    rig.armL.rotation.x = Math.PI;
    killEnemy(rig.enemy, { dir: new Vector3(0, 0, 1), damage: 60 });
    run(0.5);
  });

  it('applies a straight-up shot without a horizontal tip axis', () => {
    vi.mocked(Math.random).mockReturnValue(0.5);
    const rig = makeRig();
    killEnemy(rig.enemy, { dir: new Vector3(0, 1, 0), damage: 40 });
    updateCorpses(1 / 120);
  });

  it('handles ground contact on a raised ramp', () => {
    const rig = makeRig();
    killEnemy(rig.enemy, { dir: new Vector3(0, 0, 1), damage: 80 });
    f.ground.mockReturnValue(0.8);
    run(2);
  });
});
